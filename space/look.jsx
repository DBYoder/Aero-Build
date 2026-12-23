// The black, blue and red look of this branch: its icons, and what the ride screen sets
// in code. The rest is in look.css and colors.js. Only the phone has it so far.
import React from "react";
import { android } from "../platform.mjs";

/** How well the power fits the target: on it, near it, or off it. */
export const LOCK = android
  ? { none: "#959599", on: "#ffffff", near: "#ffb224", off: "#ff6b62" }
  : { none: "#94a3b8", on: "#22C55E", near: "#F59E0B", off: "#EF4444" };

const icon = (paths) =>
  function Icon({ size = 22, strokeWidth = 2 }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    );
  };
export const TodayIcon = icon([
  "M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
  "M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
]);
export const LibraryIcon = icon(["M4 4v16M9 4v16M14 4v16M18 5l3 15"]);
export const CalendarIcon = icon(["M3 5h18v16H3zM3 10h18M8 2v5M16 2v5"]);
export const PlanIcon = icon(["M3 20h4v-5h5v-5h5V5h4"]);
export const ShipIcon = icon([
  "M12 2c4 4 5 8 5 13H7c0-5 1-9 5-13z",
  "M7 12l-4 5v3l4-2M17 12l4 5v3l-4-2M10 19v3M14 19v3",
]);

/** "Step 3 of 4", also as a row of bars. */
export function Steps({ head }) {
  const [, step, all] = /(\d+) of (\d+)/.exec(head) ?? [];
  if (!android || !step) return null;
  return (
    <div className="steps" aria-hidden="true">
      {Array.from({ length: all }, (_, i) => (
        <i key={i} className={i + 1 < step ? "done" : i + 1 == step ? "now" : ""} />
      ))}
    </div>
  );
}
