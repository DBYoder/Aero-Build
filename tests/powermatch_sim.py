"""Closed-loop PowerMatch simulation. Not a unit test and not hardware evidence.

Models a trainer that regulates its own reading in ERG, a separate crank meter,
drivetrain loss and calibration error, 1 Hz Bluetooth reports with jitter, and
the 1 Hz workout heartbeat that calls PowerMatch.correct() from Trainer.control().
Reports how far the meter's reading stays from the workout target.

    python tests/powermatch_sim.py              # plain ERG vs this checkout
    python tests/powermatch_sim.py --ref main   # also compare a git revision
    python tests/powermatch_sim.py --seeds 20

Columns, in watts averaged over seeds:
  hold   mean |meter - target| per step, after 15 s, for steps of 30 s or more
  main   the same for the main set (no warmup or cooldown), after 6 s, every step
  chg/m  command changes per minute that were not workout target changes
"""

import argparse
import ast
import math
import random
import subprocess
import sys
from multiprocessing import Pool
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parents[1]
DT = 0.05
FTP = 250

# eta: drivetrain efficiency from crank to trainer. loss: fixed loss in watts.
# ts/to: trainer scale and offset. ms: meter scale.
BIASES = {
    "none": dict(eta=1.0, loss=0, ts=1.0, to=0, ms=1.0),
    "proportional": dict(eta=0.975, loss=0, ts=1.0, to=0, ms=1.01),
    "additive": dict(eta=1.0, loss=0, ts=1.0, to=10, ms=1.0),
    "mixed": dict(eta=0.97, loss=4, ts=1.0, to=0, ms=0.99),
    "beyond-limit": dict(eta=1.0, loss=0, ts=1.0, to=0, ms=1.12),
}

CHECK_15 = [
    (60, 45), (60, 52), (60, 60), (60, 68), (120, 75), (60, 52),
    (30, 105), (30, 55), (30, 105), (30, 55), (30, 105), (30, 55),
    (120, 82), (60, 55), (60, 50), (60, 40),
]  # workouts/TEST-ERG-0015.zwo, percent of FTP

WORKOUTS = {
    "steady": [(300, 150), (1500, 200), (300, 130)],
    "5x5": [(600, 160), *[(300, 260), (180, 150)] * 5, (300, 130)],
    "30/30": [(600, 160), *[(30, 300), (30, 150)] * 10, (300, 130)],
    "ramp": [(600, 160), *[(15, 150 + 10 * i) for i in range(21)], (300, 130)],
    "trainer-check-15": [(s, round(FTP * p / 100)) for s, p in CHECK_15],
}
# Seconds where the rider stops pedaling for a drink while the target stays.
COASTS = {"steady": range(1200, 1204)}


def class_source(text):
    tree = ast.parse(text)
    node = next(
        n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == "PowerMatch"
    )
    return ast.get_source_segment(text, node)


class PlainErg:
    phase = "off"

    def correct(self, target, *args, **kwargs):
        return target


def build(source):
    if source is None:
        return PlainErg
    scope = {"median": median}
    exec(source, scope)
    return scope["PowerMatch"]


class Stream:
    """A sensor reporting a windowed average at a jittered, slightly drifting rate."""

    def __init__(self, rng, period, window):
        self.rng = rng
        self.period = period * (1 + rng.uniform(-0.003, 0.003))
        self.next = rng.uniform(0, period)
        self.window = window
        self.history = []
        self.inbox = []
        self.value = self.stamp = None

    def tick(self, t, value):
        self.history.append((t, value))
        while t - self.history[0][0] > max(self.window, DT):
            self.history.pop(0)
        if t >= self.next:
            reading = mean(v for _, v in self.history)
            self.inbox.append((t + self.rng.uniform(0.03, 0.12), reading))
            self.next += self.period + self.rng.gauss(0, 0.03)
        while self.inbox and self.inbox[0][0] <= t:
            self.stamp, self.value = self.inbox.pop(0)


def noise(rng, value, tau, sigma):
    decay = math.exp(-DT / tau)
    return value * decay + sigma * math.sqrt(1 - decay * decay) * rng.gauss(0, 1)


def ride(job):
    source, bias, workout, seed, pause = job
    PowerMatch = build(source)
    rng = random.Random(seed)
    b = BIASES[bias]
    plan = WORKOUTS[workout]
    targets = [watts for seconds, watts in plan for _ in range(seconds)]
    match = PowerMatch()
    trainer = Stream(rng, 1.0, 3.0)  # FTMS at 1 Hz with 3 s ERG smoothing
    meter = Stream(rng, 1.0, 0.7)  # Cycling Power at 1 Hz, about one revolution
    rider = cadence = wheel = 0.0
    command, pending, commands = None, [], []
    meter_sum = [0.0] * len(targets)
    meter_n = [0] * len(targets)
    pause_at = 1200 if pause else None
    next_beat = rng.uniform(0, 1)
    t, second = 0.0, 0
    while second < len(targets):
        t += DT
        coasting = second in COASTS.get(workout, ())
        # The trainer's ERG loop holds its own reading at the command.
        goal = 0.0 if coasting or not command else max(0.0, (command - b["to"]) / b["ts"])
        wheel += (goal - wheel) * (1 - math.exp(-DT / 1.2))
        rider = noise(rng, rider, 3, 0.025)
        actual = max(0.0, wheel * (1 + rider)) if goal else wheel * 0.2
        crank = (actual + (b["loss"] if actual > 5 else 0)) / b["eta"]
        trainer.tick(t, actual * b["ts"] + (b["to"] if actual > 5 else 0) + rng.gauss(0, 2))
        meter.tick(t, crank * b["ms"] * (1 + rng.gauss(0, 0.02)))
        cadence = noise(rng, cadence, 5, 1.5)
        meter_sum[second] += crank * b["ms"]
        meter_n[second] += 1
        while pending and pending[0][0] <= t:
            command = pending.pop(0)[1]
        if t < next_beat:
            continue
        next_beat += 1 + rng.gauss(0, 0.02)
        if pause_at == second:
            # Pause for Quick settings: Trainer.stop(), then Play.
            if hasattr(match, "pause"):
                match.pause()
            else:
                match = PowerMatch()
            pause_at = None
        target = targets[second]
        out = target
        if trainer.value is not None and meter.value is not None:
            out = match.correct(
                target,
                round(trainer.value),
                round(meter.value),
                t,
                stamps=(trainer.stamp, meter.stamp),
                cadence=round(0 if coasting else 88 + cadence),
            )
        pending.append((t + 0.1, out))
        commands.append((target, out))
        second += 1

    measured = [meter_sum[i] / meter_n[i] for i in range(len(targets))]
    skip = {i + j for i in COASTS.get(workout, ()) for j in range(16)}
    hold, main = [], []
    start = 0
    for k, (seconds, watts) in enumerate(plan):
        segment = [
            measured[i] for i in range(start, start + seconds) if i not in skip
        ]
        start += seconds
        if seconds >= 30:
            errors = [m - watts for m in segment[15:]]
            hold.append((abs(mean(errors)), len(errors)))
        if workout == "trainer-check-15" or 0 < k < len(plan) - 1:
            errors = [m - watts for m in segment[6:]]
            main.append((abs(mean(errors)), len(errors)))
    changes = sum(
        1 for (t0, c0), (t1, c1) in zip(commands, commands[1:]) if t0 == t1 and c0 != c1
    )
    weighted = lambda rows: sum(e * n for e, n in rows) / sum(n for _, n in rows)
    return weighted(hold), weighted(main), changes * 60 / len(targets)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--ref", help="also simulate PowerMatch from this git revision")
    parser.add_argument("--seeds", type=int, default=8)
    args = parser.parse_args()
    variants = {"ERG": None}
    if args.ref:
        text = subprocess.run(
            ["git", "show", f"{args.ref}:sensors.py"],
            cwd=ROOT, check=True, capture_output=True, text=True,
        ).stdout
        variants[args.ref[:12]] = class_source(text)
    variants["checkout"] = class_source((ROOT / "sensors.py").read_text())

    cases = [
        (bias, workout, pause)
        for bias in BIASES
        for workout in WORKOUTS
        for pause in ((False, True) if workout == "5x5" else (False,))
    ]
    jobs = [
        (source, bias, workout, seed, pause)
        for source in variants.values()
        for bias, workout, pause in cases
        for seed in range(args.seeds)
    ]
    with Pool() as pool:
        results = iter(pool.map(ride, jobs, chunksize=1))
    table = {
        name: {case: [next(results) for _ in range(args.seeds)] for case in cases}
        for name in variants
    }
    print(f"{'bias':<14}{'workout':<19}" + "".join(f"{n:>26}" for n in variants))
    print(" " * 33 + f"{'hold':>8}{'main':>8}{'chg/m':>10}" * len(variants))
    for case in cases:
        bias, workout, pause = case
        row = f"{bias:<14}{workout + (' +pause' if pause else ''):<19}"
        for name in variants:
            runs = table[name][case]
            row += "".join(
                f"{mean(r[i] for r in runs):{w}.{p}f}"
                for i, w, p in ((0, 8, 1), (1, 8, 1), (2, 10, 2))
            )
        print(row)


if __name__ == "__main__":
    sys.exit(main())
