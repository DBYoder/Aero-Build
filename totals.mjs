// How often the rider did what in some days: Aero's rides and the activities on Intervals.icu.
import { outsideId } from "./outside.mjs";
import { addDaysStr } from "./planner.mjs";

/** In this order on the screen. Whatever isn't here is "Other". */
export const KINDS = {
  indoor: "Indoor ride",
  outdoor: "Outdoor ride",
  run: "Run",
  swim: "Swim",
  walk: "Walk",
  strength: "Strength",
  row: "Row",
  ski: "Ski",
  strava: "Strava",
  other: "Other",
};
const TYPES = [
  ["outdoor", /Ride$|^(Cyclocross|Handcycle|Velomobile)$/],
  ["run", /Run$/],
  ["swim", /Swim$/],
  ["walk", /^(Walk|Hike|Snowshoe)$/],
  ["strength", /^(WeightTraining|Crossfit)$/],
  ["row", /^(Rowing|VirtualRow)$/],
  ["ski", /Ski$|^Snowboard$/],
];
export function kindOf({ type, trainer, source }) {
  // Strava lets Intervals.icu share the day, but not what it was.
  if (!type) return source === "STRAVA" ? "strava" : "other";
  const kind = TYPES.find(([, types]) => types.test(type))?.[0] ?? "other";
  return kind === "outdoor" && (trainer || type === "VirtualRide") ? "indoor" : kind;
}

/** What to ask Intervals.icu for, to know everything from a day on. `since` is the first
 * day that is known, or empty. */
export const missing = (from, since) => (since && from < since ? { from, day: addDaysStr(since, -1) } : null);

/** [kind, count] for what there is from one day to another. `logs` are Aero's rides, and
 * `activities` everything on Intervals.icu. A ride that both have counts once. */
export function totals({ logs, activities, same, from, to }) {
  const inside = (day) => day >= from && day <= to;
  const count = {};
  const add = (kind) => (count[kind] = (count[kind] ?? 0) + 1);
  for (const log of logs) {
    if (!inside(log.dateLabel)) continue;
    // A ride outside that is the planned one of its day.
    const there = log.outside && activities.find((a) => outsideId(a) === log.id);
    add(there ? kindOf(there) : log.outside ? "outdoor" : "indoor");
  }
  for (const activity of activities)
    if (inside(activity.day) && !logs.some((log) => same(log, activity))) add(kindOf(activity));
  return Object.keys(KINDS)
    .filter((kind) => count[kind])
    .map((kind) => [kind, count[kind]]);
}
