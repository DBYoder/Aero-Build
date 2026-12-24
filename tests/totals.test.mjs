import assert from "node:assert/strict";
import { test } from "node:test";
import { sameRide } from "../outside.mjs";
import { kindOf, missing, totals } from "../totals.mjs";

const at = (day, time = "08:00") => day + `T${time}:00Z`;
const activity = (id, day, type, more) => ({ id, day, start: at(day), seconds: 3600, type, ...more });
const ride = (id, day, more) => ({ id, dateLabel: day, start: Date.parse(at(day)), seconds: 3600, ...more });
const december = (logs, activities) =>
  totals({ logs, activities, same: sameRide, from: "2026-12-01", to: "2026-12-31" });

test("every type of Intervals.icu has a name", () => {
  const kinds = {
    Ride: "outdoor", GravelRide: "outdoor", MountainBikeRide: "outdoor", EBikeRide: "outdoor", VirtualRide: "indoor",
    Run: "run", TrailRun: "run", VirtualRun: "run", Swim: "swim", OpenWaterSwim: "swim", Walk: "walk", Hike: "walk",
    WeightTraining: "strength", NordicSki: "ski", Rowing: "row", Yoga: "other", Workout: "other",
  };
  for (const [type, kind] of Object.entries(kinds)) assert.equal(kindOf({ type }), kind, type);
  assert.equal(kindOf({ type: "Ride", trainer: true }), "indoor");
  assert.equal(kindOf({ type: "Run", trainer: true }), "run");
  assert.equal(kindOf({ type: null, source: "STRAVA" }), "strava");
  assert.equal(kindOf({ type: "Run", source: "STRAVA" }), "run");
  assert.equal(kindOf({}), "other");
});

test("a month counts Aero's rides and everything else once", () => {
  const logs = [
    ride("a", "2026-12-02"),
    ride("b", "2026-12-04"),
    ride("before", "2026-11-30"),
    // The planned ride of its day, but outside
    ride("icu-i5", "2026-12-06", { outside: "Along the river" }),
    ride("icu-gone", "2026-12-07", { outside: "No longer there" }),
  ];
  const activities = [
    activity("i1", "2026-12-02", "VirtualRide"), // The upload of "a"
    activity("i2", "2026-12-02", "Run", { start: at("2026-12-02", "17:00") }),
    activity("i3", "2026-12-03", "Swim"),
    activity("i4", "2026-12-31", "TrailRun"),
    activity("i5", "2026-12-06", "GravelRide"),
    activity("i6", "2027-01-01", "Run"),
  ];
  assert.deepEqual(december(logs, activities), [["indoor", 2], ["outdoor", 2], ["run", 2], ["swim", 1]]);
  assert.deepEqual(december([], []), []);
});

test("the calendar asks only for the days that aren't there yet", () => {
  assert.equal(missing("2026-11-01", ""), null, "nothing is loaded yet");
  assert.equal(missing("2026-11-01", "2026-09-26"), null);
  assert.equal(missing("2026-09-26", "2026-09-26"), null);
  assert.deepEqual(missing("2026-09-01", "2026-09-26"), { from: "2026-09-01", day: "2026-09-25" });
  assert.deepEqual(missing("2026-02-01", "2026-03-01"), { from: "2026-02-01", day: "2026-02-28" });
});
