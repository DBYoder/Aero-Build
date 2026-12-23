import test from "node:test";
import assert from "node:assert/strict";
import {
  workout,
  stats,
  preferences,
  recommend,
  tcx,
  stepAt,
  targetPower,
  rideSummary,
  dayKey,
  rideKcal,
  workoutKcal,
} from "../training.mjs";
import { BUILTIN } from "../builtin.mjs";
import { createRampTestWorkout } from "../planner.mjs";
const library = BUILTIN.map(workout);
test("Recovered rides keep the recorded FTP, start date, active time and modified intervals", () => {
  const start = new Date(2026, 2, 10, 23, 59, 59).getTime();
  const samples = [
    [start + 1000, 200],
    [start + 120000, 100],
  ];
  const workout = library[0];
  const intervals = [{ durationSec: 60, pctFtp: 75 }];
  const result = rideSummary({ samples, ftp: 200, workout, intervals });
  assert.equal(result.ftp, 200);
  assert.equal(result.start, start);
  assert.equal(dayKey(0, result.start), "2026-03-10");
  assert.equal(result.elapsedSec, 2);
  assert.equal(result.ifVal, 0.75);
  assert.equal(result.avgWatts, 150);
  assert.deepEqual(result.workout.intervals, intervals);
  assert.throws(() => rideSummary({ samples: [] }));
});
test("The target changes at each interval boundary, including one-second steps", () => {
  const steps = [
    { durationSec: 2, pctFtp: 50 },
    { durationSec: 1, pctFtp: 115 },
    { durationSec: 3, pctFtp: 80 },
  ];
  const series = Array.from({ length: 7 }, (_, s) => stepAt(steps, s));
  assert.deepEqual(
    series.map((s) => s.blockRemaining),
    [2, 1, 1, 3, 2, 1, 0],
  );
  assert.deepEqual(
    series.map((s) => targetPower(s.currentBlock, 200, 100)),
    [100, 100, 230, 160, 160, 160, 160],
  );
  assert.equal(targetPower(series[3].currentBlock, 200, 105), 168);
});
test("Training load for an hour at threshold and half-power", () => {
  assert.deepEqual(stats([[3600, 220]], 220), {
    durationMin: 60,
    avgWatts: 220,
    ifVal: 1,
    tss: 100,
  });
  assert.equal(stats([[3600, 110]], 220).tss, 25);
});
test("Block and sample calculations agree across all starter rides", () => {
  for (const ride of library) {
    const steps = ride.intervals.flatMap((b) =>
      Array(b.durationSec).fill([1, b.pctFtp]),
    );
    assert.equal(stats(steps, 100).tss, ride.tss);
    assert.equal(stats(steps, 100).ifVal, ride.ifVal);
  }
});
test("Sleep hours do not add to available time", () => {
  assert.deepEqual(
    preferences("Slept 5 hours, only 40 minutes for Z2", "60m", "vo2"),
    { minutes: 40, zone: 2, tired: true },
  );
  assert.equal(preferences("1h30m tempo", "45m", "vo2").minutes, 90);
  assert.equal(
    preferences("30 min easy", "60m", "vo2", { minutes: 90, zone: 5 }).zone,
    1,
  );
});
test("Recovery always overrides intensity, no longer workout substituted", () => {
  for (const [tired, load, logs] of [
    [true, {}, []],
    [false, { shortSleep: true }, []],
    [false, { lowHrv: true }, []],
    [false, { highRhr: true }, []],
    [false, { tsb: -20 }, []],
    [false, {}, [{ start: Date.now(), rpe: 9 }]],
  ]) {
    const rec = recommend(library, { minutes: 45, zone: 5, tired }, load, logs);
    assert.equal(rec.primaryId, "w-z1-rec-30");
  }
  assert.equal(
    recommend(library, { minutes: 10, zone: 2 }, {}, []).primaryId,
    undefined,
  );
});
test("Brief bursts do not qualify a ride as VO2 or easy", () => {
  const ride = workout({
    blocks: [
      ["steady", 3500, 65],
      ["burst", 40, 115],
    ],
  });
  for (const zone of [2, 5])
    assert.equal(
      recommend([ride], { minutes: 60, zone }, {}, []).matches.length,
      0,
    );
});
test("TCX omits missing sensors and preserves measured zero power", () => {
  const xml = tcx({
    start: 0,
    samples: [
      [1000, 0, null, null],
      [2000, 200, 142, 90],
    ],
    rpe: 6,
  });
  assert.match(xml, /<Watts>0<\/Watts>/);
  assert.equal(xml.match(/<HeartRateBpm>/g).length, 1);
  assert.match(xml, /<TotalTimeSeconds>2</);
});

test("calories are about one for each kJ at the pedals", () => {
  const hour = workout({ id: "k", name: "K", blocks: [["Easy", 1800, 50], ["Hard", 1800, 100]] });
  // 1800 s at 100 W and 1800 s at 200 W are 540 kJ.
  assert.equal(workoutKcal(hour, 200), 540);
  assert.equal(workoutKcal(hour, 300), 810);
  assert.equal(workoutKcal(hour, 200, 90), 490);
  assert.equal(rideKcal(150, 3600), 540);
  assert.equal(rideKcal(0, 60), 0);
  assert.equal(rideKcal(null, 3600), null);
  // Riders stop the ramp test long before its last step.
  const ramp = createRampTestWorkout(200);
  assert.ok(workoutKcal(ramp, 200) < workoutKcal({ ...ramp, isRampTest: false }, 200) / 2);
});
