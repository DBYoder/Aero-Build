// The rider's activities in a month or a week, by what they were. On both calendars.
import React, { useMemo } from "react";
import { Activity, Bike, Dumbbell, Footprints, Snowflake, Waves } from "lucide-react";
import { sameRide } from "./outside.mjs";
import { KINDS, totals } from "./totals.mjs";

/** Lucide has nobody who runs. */
const Runner = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="15.5" cy="4" r="1.8" />
    <path d="M7 10l3.2-2.6 4 1.4-2.6 5.4 3.6 2.6-.7 4.7M14.2 8.8l2 2.7h3.3M10.6 14.8L8.8 18H4.5" />
  </svg>
);
const ICONS = { indoor: Bike, outdoor: Bike, run: Runner, swim: Waves, walk: Footprints, strength: Dumbbell, ski: Snowflake };

/** Nothing until Aero knows all activities since `from`. `since` is the first day it knows. */
export function ActivityTotals({ logs, activities, since, from, to }) {
  const known = !!since && since <= from;
  const rows = useMemo(
    () => (known ? totals({ logs, activities, same: sameRide, from, to }) : []),
    [known, logs, activities, from, to],
  );
  if (!rows.length) return null;
  const all = rows.reduce((sum, [, count]) => sum + count, 0);
  return (
    <ul className="activity-totals" aria-label="Activities">
      <li>
        <b>{all}</b> {all === 1 ? "activity" : "activities"}
      </li>
      {rows.map(([kind, count]) => {
        const Icon = ICONS[kind] ?? Activity;
        return (
          <li key={kind}>
            <Icon size={17} />
            {KINDS[kind]} <b>{count}</b>
          </li>
        );
      })}
    </ul>
  );
}
