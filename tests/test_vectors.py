"""Shared test vectors for ports of the hardware service (mobile/*.ts).

The JSON files hold outputs of the Python code for deterministic inputs. The
TypeScript tests replay them. This test fails when the Python behaviour and the
stored vectors disagree. Regenerate after an intended change:

    python tests/test_vectors.py
"""

import json
import random
import struct
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sensors import PowerMatch, Revolutions  # noqa: E402
from trainer import Trainer, bike_data  # noqa: E402

VECTORS = Path(__file__).resolve().parent / "vectors"


def powermatch_vectors():
    rng = random.Random(20261221)
    rides = []
    for ride in range(5):
        match = PowerMatch()
        steps = []
        now = 100.0
        scale = rng.uniform(-0.06, 0.06)
        fixed = rng.uniform(-9, 9)
        command = None
        stamps_before = None
        for _ in range(rng.randint(6, 9)):
            target = rng.randint(100, 380) if ride < 4 or rng.random() < 0.7 else 1995
            duration = rng.choice([5, 15, 30, 60, 90, 150])
            for _ in range(duration):
                now = round(now + rng.uniform(0.9, 1.1), 3)
                event = rng.random()
                trainer = round((command or target) + rng.gauss(0, 4))
                meter = round(trainer - (fixed + scale * trainer) + rng.gauss(0, 5))
                cadence = round(88 + rng.gauss(0, 2))
                stamps = [
                    round(now - rng.uniform(0.05, 0.9), 3),
                    round(now - rng.uniform(0.05, 0.9), 3),
                ]
                if event < 0.03:
                    meter, cadence = rng.randint(0, 25), rng.randint(0, 30)
                elif event < 0.06 and stamps_before:
                    stamps = list(stamps_before)
                elif event < 0.08:
                    stamps = [round(now - 0.1, 3), round(now - 1.6, 3)]
                elif event < 0.09:
                    stamps = [round(now - 2.5, 3), round(now - 2.4, 3)]
                elif event < 0.11:
                    cadence += 15
                elif event < 0.13:
                    cadence = None
                elif event < 0.14:
                    stamps = None
                elif event < 0.16:
                    meter += 90
                out = match.correct(
                    target,
                    trainer,
                    meter,
                    now,
                    stamps=tuple(stamps) if stamps else None,
                    cadence=cadence,
                )
                steps.append(
                    [target, trainer, meter, now, stamps, cadence, out, match.phase]
                )
                stamps_before = stamps or stamps_before
                command = out
            if rng.random() < 0.2:
                match.pause()
                steps.append("pause")
        rides.append(steps)
    return rides


def bike_vectors():
    rng = random.Random(7)
    rows = []
    for _ in range(300):
        flags = rng.getrandbits(10)
        body = bytes(rng.getrandbits(8) for _ in range(rng.randint(0, 22)))
        data = struct.pack("<H", flags) + body
        if rng.random() < 0.1:
            data = data[: rng.randint(0, len(data))]
        try:
            values = bike_data(data)
            if not data[0] & 1:
                values["kph"] = struct.unpack_from("<H", data, 2)[0] / 100
        except (ValueError, IndexError, struct.error):
            values = None
        rows.append([data.hex(), values])
    return rows


def revolution_vectors():
    rng = random.Random(11)
    runs = []
    for run in range(24):
        power = run % 3 != 0
        wheel = rng.choice([2.096, 2.105, 2.136])
        counter = Revolutions()
        crank = rng.getrandbits(16)
        crank_event = rng.getrandbits(16)
        turns = rng.getrandbits(32 if run % 4 == 0 else 20)
        wheel_event = rng.getrandbits(16)
        now = 50.0
        packets = []
        for _ in range(40):
            now = round(now + rng.choice([0.25, 0.5, 1.0, 1.0, 2.0, 3.5]), 3)
            if rng.random() < 0.85:
                crank = (crank + rng.randint(0, 3)) & 0xFFFF
                crank_event = (crank_event + rng.randint(0, 1400)) & 0xFFFF
            if rng.random() < 0.85:
                turns = (turns + rng.randint(0, 6)) & 0xFFFFFFFF
                wheel_event = (wheel_event + rng.randint(0, 2800)) & 0xFFFF
            if power:
                raw = rng.choice([0x30, 0x20, 0x10, 0x31, 0x34, 0x35, 0x00])
                data = struct.pack("<Hh", raw, rng.randint(-20, 900))
                data += bytes(int(bool(raw & 1))) + bytes(2 * int(bool(raw & 4)))
                if raw & 0x10:
                    data += struct.pack("<IH", turns, wheel_event)
                if raw & 0x20:
                    data += struct.pack("<HH", crank, crank_event)
            else:
                raw = rng.choice([1, 2, 3, 3])
                data = bytes([raw])
                if raw & 1:
                    data += struct.pack("<IH", turns, wheel_event)
                if raw & 2:
                    data += struct.pack("<HH", crank, crank_event)
            if rng.random() < 0.05:
                data = data[: rng.randint(0, len(data) - 1)]
            with patch("sensors.time.monotonic", return_value=now):
                try:
                    result = counter.parse(data, power, wheel)
                except (IndexError, struct.error):
                    result = None
            packets.append([data.hex(), now, result])
        runs.append({"power": power, "wheel": wheel, "packets": packets})
    return runs


def heart_vectors():
    rng = random.Random(3)
    rows = []
    for _ in range(40):
        data = bytes(rng.getrandbits(8) for _ in range(rng.randint(1, 4)))
        t = Trainer()
        t.pulse(None, data)
        rows.append([data.hex(), t.samples.get("belt", (None,))[0]])
    return rows


def build():
    return {
        "powermatch.json": {"rides": powermatch_vectors()},
        "protocol.json": {
            "bike": bike_vectors(),
            "revolutions": revolution_vectors(),
            "heart": heart_vectors(),
        },
    }


def dump(value):
    return json.dumps(value, separators=(",", ":")) + "\n"


class Vectors(unittest.TestCase):
    def test_stored_vectors_match_python(self):
        for name, value in build().items():
            stored = (VECTORS / name).read_text()
            self.assertEqual(
                stored, dump(value), f"{name} is stale: run python tests/test_vectors.py"
            )

    def test_vectors_cover_every_powermatch_phase(self):
        rides = json.loads((VECTORS / "powermatch.json").read_text())["rides"]
        phases = {s[7] for ride in rides for s in ride if s != "pause"}
        self.assertEqual(
            phases, {"settling", "holding", "sampling", "steady", "adjusting"}
        )


if __name__ == "__main__":
    VECTORS.mkdir(exist_ok=True)
    for name, value in build().items():
        (VECTORS / name).write_text(dump(value))
        print("wrote", VECTORS / name)
