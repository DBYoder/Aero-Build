// The Android service's ports must reproduce the Python service exactly.
// Vectors come from tests/test_vectors.py.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PowerMatch } from "../mobile/powermatch.ts";
import {
  Revolutions,
  bikeData,
  control,
  ftmsFeatures,
  heartRate,
} from "../mobile/protocol.ts";
import { pyRound, pyRound1 } from "../mobile/pymath.ts";

const vectors = (name) =>
  JSON.parse(readFileSync(new URL(`./vectors/${name}`, import.meta.url)));
const bytes = (hex) => Uint8Array.from(Buffer.from(hex, "hex"));

test("Python rounding", () => {
  assert.deepEqual(
    [0.5, 1.5, 2.5, -0.5, -1.5, -2.5, 2.4, -2.6].map(pyRound),
    [0, 2, 2, 0, -2, -2, 2, -3],
  );
  assert.deepEqual([0.25, 0.75, 0.15, 2.675, 31.05].map(pyRound1), [
    0.2, 0.8, 0.1, 2.7, 31.1,
  ]);
});

test("PowerMatch replays the Python class", () => {
  const { rides } = vectors("powermatch.json");
  for (const [r, ride] of rides.entries()) {
    const match = new PowerMatch();
    for (const [i, step] of ride.entries()) {
      if (step === "pause") {
        match.pause();
        continue;
      }
      const [target, trainer, meter, now, stamps, cadence, out, phase] = step;
      const got = match.correct(target, trainer, meter, now, stamps, cadence);
      assert.deepEqual([got, match.phase], [out, phase], `ride ${r} step ${i}`);
    }
  }
});

test("FTMS Indoor Bike Data", () => {
  for (const [hex, expected] of vectors("protocol.json").bike) {
    let got;
    try {
      got = bikeData(bytes(hex));
    } catch {
      got = null;
    }
    assert.deepEqual(got, expected, hex);
  }
});

test("Cycling Power and CSC revolutions", () => {
  for (const [r, run] of vectors("protocol.json").revolutions.entries()) {
    const counter = new Revolutions();
    for (const [hex, now, expected] of run.packets) {
      let got;
      try {
        got = counter.parse(bytes(hex), run.power, run.wheel, now);
      } catch {
        got = null;
      }
      assert.deepEqual(got, expected, `run ${r} ${hex}`);
    }
  }
});

test("Heart Rate Measurement", () => {
  assert.equal(heartRate(Uint8Array.of(0, 132)), 132);
  assert.equal(heartRate(Uint8Array.of(1, 0x2c, 0x01)), 300);
  assert.equal(heartRate(Uint8Array.of(1, 90)), undefined);
  // Stored readings (range filter included) are checked in mobile-trainer.
});

test("FTMS features and control frames", () => {
  assert.deepEqual(ftmsFeatures(Uint8Array.of(0, 0, 0, 0, 8, 0, 0, 0)), {
    erg: true,
    grade: false,
    resistance: false,
  });
  assert.deepEqual(ftmsFeatures(Uint8Array.of(0, 0, 0, 0, 12, 32, 0, 0)), {
    erg: true,
    grade: true,
    resistance: true,
  });
  assert.equal(ftmsFeatures(Uint8Array.of(0, 0, 0, 0)), null);
  // Frames match tests/test_integration.py.
  assert.deepEqual([...control.power(200)], [5, 200, 0]);
  assert.deepEqual([...control.power(252)], [5, 252, 0]);
  assert.deepEqual([...control.resistance(12.5)], [4, 125, 0]);
  assert.deepEqual(
    [...control.grade(-1.5)],
    [17, ...Buffer.from(Int16Array.of(0, -150).buffer), 40, 51],
  );
  assert.deepEqual([...control.stop()], [8, 1]);
});
