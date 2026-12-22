import test from "node:test";
import assert from "node:assert/strict";
import { workout, computeAerobicDecoupling } from "../training.mjs";
import { BUILTIN } from "../builtin.mjs";
import {
  DISCIPLINES,
  createRampTestWorkout,
  calculateRampTestResult,
  computeLocalLoadState,
  evaluateReadiness,
  generateTrainingPlan,
  mergeSchedule,
  evaluatePostRideAdaptation,
} from "../planner.mjs";

const library = BUILTIN.map(workout);

test("Ramp Test calculates peak 1-minute MAP and 75% FTP accurately", () => {
  const ramp = createRampTestWorkout(200);
  assert.equal(ramp.isRampTest, true);
  // 5-min warmup @ 92W + 6 steps climbing to 320W peak minute
  const samples = [
    ...Array.from({ length: 300 }, (_, i) => [i * 1000, 92, 115, 88]),
    ...Array.from({ length: 120 }, (_, i) => [300000 + i * 1000, 240, 155, 90]),
    ...Array.from({ length: 60 }, (_, i) => [420000 + i * 1000, 320, 182, 92]),
  ];
  const res = calculateRampTestResult(samples, 0.75);
  assert.equal(res.mapWatts, 320);
  assert.equal(res.calculatedFtp, 240);
  assert.equal(res.peakHr, 182);
  assert.equal(res.sufficientData, true);
});

test("Plan Builder honors startDate, firstWorkoutDay, longRideDays, restDays and 0 consecutive key days", () => {
  const plan = generateTrainingPlan(
    {
      startDate: "2026-12-21", // Monday
      firstWorkoutDay: 2, // Tuesday
      longRideDays: [6], // Saturday
      restDays: [1, 5], // Mon & Fri rest
      weeklyHours: 6,
      totalWeeks: 12,
      disciplineId: "gran_fondo",
      baseStyle: "general",
      experience: "intermediate",
      mastersMode: false,
      includeRampTest: true,
      ftp: 240,
      weightKg: 75,
    },
    library,
  );
  assert.equal(plan.weeks.length, 12);
  assert.ok(plan.phases.base > 0 && plan.phases.build > 0);
  const allDays = plan.weeks.flatMap((w) => w.days);
  assert.equal(allDays[0].date, "2026-12-21");
  // Rest days (Mon=1, Fri=5) have zero workouts
  for (const d of allDays) {
    if (d.dow === 1 || d.dow === 5) assert.equal(d.workout, null);
  }
  // Day 1 Ramp Test placed on first open riding day (Tue 2026-12-22)
  assert.equal(plan.planMap["2026-12-22"], "aero-ramp-test");
  // Zero consecutive key-stress rides across entire 12-week plan
  for (let i = 1; i < allDays.length; i++) {
    if (
      allDays[i - 1].workout?.isKeyStress &&
      allDays[i].workout?.isKeyStress
    ) {
      assert.fail(
        `Consecutive key rides on ${allDays[i - 1].date} and ${allDays[i].date}`,
      );
    }
  }
  // Week 4 is a Deload week with lower TSS than Week 3
  assert.equal(plan.weeks[3].weekRole, "Deload");
  assert.ok(plan.weeks[3].totalTss < plan.weeks[2].totalTss);
});

test("All 15 Training Plans.docx disciplines generate valid plans", () => {
  for (const disc of DISCIPLINES) {
    const plan = generateTrainingPlan(
      {
        startDate: "2027-01-04",
        firstWorkoutDay: 1,
        longRideDays: [6, 0],
        weeklyHours: 6,
        totalWeeks: 12,
        disciplineId: disc.id,
        ftp: 220,
        weightKg: 72,
      },
      library,
    );
    assert.ok(Object.keys(plan.planMap).length >= 30, disc.id);
  }
});

test("Offline normalized ATL/CTL ratio triggers YELLOW/RED on a hard-week spike", () => {
  const today = "2026-12-19";
  const logs = [];
  const d0 = new Date(today + "T12:00:00");
  // 50 days steady moderate training (45 TSS every other day)
  for (let off = -55; off <= -6; off += 2) {
    const d = new Date(d0);
    d.setDate(d.getDate() + off);
    const dk = [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
    logs.push({
      dateLabel: dk,
      start: d.getTime(),
      tss: 45,
      rpe: 5,
      ifVal: 0.72,
    });
  }
  const steady = computeLocalLoadState(logs, [], today, null);
  assert.equal(evaluateReadiness(steady, [], false).state, "GREEN");

  // Inject 5 consecutive hard 95-TSS days
  for (let off = -4; off <= 0; off++) {
    const d = new Date(d0);
    d.setDate(d.getDate() + off);
    const dk = [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
    logs.push({
      dateLabel: dk,
      start: d.getTime(),
      tss: 95,
      rpe: 8,
      ifVal: 0.92,
    });
  }
  const spiked = computeLocalLoadState(logs, [], today, null);
  assert.ok(spiked.loadRatio > 1.4, `Expected >1.4, got ${spiked.loadRatio}`);
  const ready = evaluateReadiness(spiked, logs.slice(-2), false);
  assert.ok(ready.state === "YELLOW" || ready.state === "RED");
});

test("Adaptive-Lite triggers -4% FTP rescue after 3 of 5 uncorroborated hard rides, freezes on illness", () => {
  const w = library.find((x) => x.id === "w-ss-3x12");
  const profile = {
    ftp: 250,
    weightKg: 75,
    experience: "intermediate",
    ftpToMapRatio: 0.75,
  };

  // External cause (illness) freezes level and does NOT count toward FTP overestimate
  const ill = evaluatePostRideAdaptation(
    { seconds: 1200, rpe: 9, failureCauseCode: "illness", ergBailoutCount: 1 },
    w,
    profile,
    [],
  );
  assert.equal(ill.levelDelta, 0);
  assert.equal(ill.uncorroboratedHard, false);

  // A tired rider who takes it easier keeps the level, and it says nothing about FTP.
  for (const ride of [{ minIntensityPct: 90 }, { seconds: 600 }, { rpe: 9 }]) {
    const easier = evaluatePostRideAdaptation(
      { seconds: w.durationSec, rpe: 5, feeling: "tired", ...ride },
      w,
      profile,
      [],
    );
    assert.equal(easier.levelDelta, 0);
    assert.equal(easier.uncorroboratedHard, false);
  }

  // 3 of last 5 uncorroborated RPE 8+ rides trigger -4% FTP rescue (240W)
  const prior = [{ uncorroboratedHard: true }, { uncorroboratedHard: true }];
  const rescue = evaluatePostRideAdaptation(
    { seconds: w.durationSec, rpe: 9, failureCauseCode: null },
    w,
    profile,
    prior,
  );
  assert.equal(rescue.ftpRescueSuggested, true);
  assert.equal(rescue.suggestedFtp, 240);
  assert.equal(rescue.suggestedMapRatio, 0.72);
});

test("Aerobic decoupling computes positive Pa:Hr drift when HR rises at constant power", () => {
  const samples = [
    ...Array.from({ length: 400 }, (_, i) => [i * 1000, 180, 135, 88]),
    ...Array.from({ length: 400 }, (_, i) => [400000 + i * 1000, 180, 148, 88]),
  ];
  const drift = computeAerobicDecoupling(samples);
  assert.ok(drift > 8 && drift < 10, `Unexpected drift: ${drift}`);
});

test("Weekly budgets, first available day, hard-day spacing and Masters cap across disciplines", () => {
  for (let i = 0; i < 120; i++) {
    const config = {
      startDate: "2027-01-04",
      weeklyHours: [2, 3, 4, 6, 9, 12, 8, 5][i % 8],
      totalWeeks: 4 + (i % 24),
      firstWorkoutDay: i % 7,
      disciplineId: DISCIPLINES[i % DISCIPLINES.length].id,
      mastersMode: !!(i % 3),
      restDays: [5],
      longRideDays: [6],
      includeRampTest: !!(i % 2),
    };
    const plan = generateTrainingPlan(config, library);
    const first = plan.weeks[0].days.find((d) => d.workout);
    assert.equal(first.dow, i % 7 === 5 ? 6 : i % 7);
    assert.equal(!!first.workout.isRampTest, config.includeRampTest);
    let hard = false;
    for (const week of plan.weeks) {
      assert.equal(week.days.length, 7);
      assert.ok(week.totalMin <= config.weeklyHours * 60);
      const keys = week.days.filter((d) => d.workout?.isKeyStress);
      assert.ok(
        keys.length <= (config.mastersMode || config.weeklyHours <= 4 ? 2 : 3),
      );
      for (const day of week.days) {
        assert.ok(!(hard && day.workout?.isKeyStress));
        hard = !!day.workout?.isKeyStress;
        if (day.dow === 5) assert.equal(day.workout, null);
      }
    }
  }
});

test("Event day and unrelated calendar entries stay untouched when applying a plan", () => {
  const eventDate = "2027-02-03";
  const plan = generateTrainingPlan(
    { startDate: "2027-01-04", eventDate },
    library,
  );
  const days = Object.keys(plan.planMap);
  assert.ok(days.length && days.every((day) => day < eventDate));
  const old = {
    [days[0]]: "custom",
    [eventDate]: "event",
    "2028-01-01": "future",
  };
  const keep = mergeSchedule(old, plan);
  assert.equal(keep.next[days[0]], "custom");
  assert.equal(keep.dayMeta[days[0]], undefined);
  const replace = mergeSchedule(old, plan, true);
  assert.equal(replace.next[days[0]], plan.planMap[days[0]]);
  for (const { next } of [keep, replace]) {
    assert.equal(next[eventDate], "event");
    assert.equal(next["2028-01-01"], "future");
  }
});

test("Missing power and warmup spikes cannot supply a ramp FTP", () => {
  const samples = Array.from({ length: 420 }, (_, i) => [
    i * 1000,
    i < 300 ? 500 : null,
  ]);
  assert.equal(calculateRampTestResult(samples).sufficientData, false);
  for (const sample of samples.slice(-60)) sample[1] = 280;
  assert.equal(calculateRampTestResult(samples).calculatedFtp, 210);
});
