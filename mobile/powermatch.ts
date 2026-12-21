// PowerMatch, ported line for line from sensors.py. tests/vectors/powermatch.json
// holds outputs of the Python class that this port must reproduce exactly.
import { median, pyRound } from "./pymath.ts";

type Pair = [number, number];

export class PowerMatch {
  ratio = 0;
  plan: number | null = null;
  offset = 0;
  window: [number, number, number][] = [];
  previous: Pair | null = null;
  cadence: number | null = null;
  settle = 0;
  review = 0;
  phase = "settling";

  /** Forget the current segment and keep the learned ratio. */
  pause() {
    this.plan = null;
    this.offset = 0;
    this.window = [];
    this.previous = null;
    this.cadence = null;
    this.settle = this.review = 0;
    this.phase = "settling";
  }

  static limit(target: number) {
    return Math.min(20, pyRound(target * 0.08));
  }

  carried(target: number) {
    const limit = PowerMatch.limit(target);
    return Math.max(
      -limit,
      Math.min(limit, 2000 - target, pyRound(this.ratio * target)),
    );
  }

  correct(
    target: number,
    trainer: number,
    meter: number,
    now: number,
    stamps: Pair | null = null,
    cadence: number | null = null,
  ): number {
    if (target !== this.plan) {
      this.pause();
      this.plan = target;
      this.offset = this.carried(target);
      this.settle = now + 7;
      return target + this.offset;
    }
    if (Math.min(trainer, meter) < 30) {
      // Coasting or a dropout: stop sampling, keep the learned correction.
      this.window = [];
      this.previous = null;
      this.settle = Math.max(this.settle, now + 7);
      this.phase = "settling";
      return target + this.offset;
    }

    const times: Pair = stamps ?? [now, now];
    const previous = this.previous;
    if (
      now - Math.min(...times) > 1.8 ||
      Math.abs(times[0] - times[1]) > 1.2 ||
      (previous && times.some((t, k) => t <= previous[k]))
    ) {
      if (now >= this.settle) this.phase = "holding";
      return target + this.offset;
    }

    this.previous = times;
    const jump =
      cadence !== null &&
      this.cadence !== null &&
      Math.abs(cadence - this.cadence) > 8;
    this.cadence = cadence;
    if (jump || (cadence !== null && cadence < 40)) {
      this.settle = Math.max(this.settle, now + 5);
      this.window = [];
    }
    if (now < this.settle) {
      this.phase = "settling";
      return target + this.offset;
    }

    this.window = this.window.filter((p) => now - p[0] <= 15);
    this.window.push([now, trainer - meter, trainer]);
    this.phase = "sampling";
    if (
      now < this.review ||
      this.window.length < 10 ||
      now - this.window[0][0] < 9
    )
      return target + this.offset;

    this.review = now + 8;
    const errors = this.window.map((p) => p[1]);
    const bias = median(errors);
    const spread = median(errors.map((v) => Math.abs(v - bias)));
    const tracker = median(this.window.map((p) => p[2]));
    // A burst of high or low strokes can skew a whole review. Require
    // sustained error in both halves before moving the ERG setpoint.
    const middle = errors.length >> 1;
    const deadband = Math.max(2, target * 0.015);
    const direction = bias > this.offset ? 1 : -1;
    const agrees = [errors.slice(0, middle), errors.slice(middle)].every(
      (half) => (median(half) - this.offset) * direction > deadband,
    );
    // Reject unsettled ERG, implausible discrepancies and erratic pairs.
    if (
      spread > Math.max(9, target * 0.065) ||
      Math.abs(bias) > Math.max(40, target * 0.22) ||
      Math.abs(tracker - target - this.offset) > Math.max(12, target * 0.08)
    ) {
      this.phase = "holding";
    } else if (Math.abs(bias - this.offset) <= deadband) {
      this.phase = "steady";
    } else if (!agrees) {
      this.phase = "holding";
    } else {
      const limit = PowerMatch.limit(target);
      const step = Math.max(
        -2,
        Math.min(2, pyRound((bias - this.offset) * 0.4)),
      );
      this.offset = Math.max(
        -limit,
        Math.min(limit, 2000 - target, this.offset + step),
      );
      this.ratio = this.offset / target;
      this.phase = "adjusting";
    }
    return target + this.offset;
  }
}
