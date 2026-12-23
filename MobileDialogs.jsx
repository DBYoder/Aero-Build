// The Android app's schedule and ride-complete sheets, and the card for an
// interrupted ride.
import React, { useState } from "react";
import { Sheet } from "./AndroidShell";
import { ZONES, formatTime } from "./IntervalProfileChart";
import { DateRow, Row, Switch } from "./Menu.jsx";
import { addDaysStr, shortfall } from "./planner.mjs";
import { findWorkout, rideKcal } from "./training.mjs";

export const shortDay = (key) =>
  new Date(key + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

export function ScheduleSheet({ workout, today, plans, library, onAdd, onClose }) {
  const [day, setDay] = useState(today);
  const planned = findWorkout(library, plans[day]);
  return (
    <Sheet
      label={workout.name}
      onClose={onClose}
      footer={
        <button disabled={!day || day < today} onClick={() => onAdd(day)}>
          {planned && planned.id !== workout.id ? "Replace" : "Schedule"}
        </button>
      }
    >
      <div className="menu-rows">
        <div className="week-picks" role="group" aria-label="Day">
          {Array.from({ length: 7 }, (_, i) => addDaysStr(today, i)).map((key) => {
            const other = findWorkout(library, plans[key]);
            return (
              <button
                key={key}
                type="button"
                aria-label={shortDay(key) + (other ? ", " + other.name : "")}
                aria-pressed={day === key}
                onClick={() => setDay(key)}
              >
                {new Date(key + "T12:00:00").toLocaleDateString(undefined, { weekday: "narrow" })}
                <b>{+key.slice(8)}</b>
                <i style={{ background: other && ZONES[other.zone].color }} />
              </button>
            );
          })}
        </div>
        <DateRow label="Date" value={day} min={today} onChange={setDay} />
        {planned && planned.id !== workout.id && <Row label={planned.name} note="Planned that day" />}
      </div>
    </Sheet>
  );
}

export const efforts = [
  [2, "Easy"],
  [4, "Moderate"],
  [6, "Hard"],
  [8, "Very hard"],
  [10, "All out"],
];
export const causes = [
  ["too_hard", "Too hard"],
  ["time", "Short on time"],
  ["hardware", "Equipment"],
  ["nutrition", "Fueling"],
  ["sleep", "Sleep"],
  ["illness", "Illness"],
];
const questions = { early: "Why did it end early?", eased: "Why did you turn it down?", paused: "Why did you pause?" };
/** What the end of a ride asks. "Too hard" is a choice only if the ride did not go as planned. */
export function causeQuestion(ride) {
  const short = ride.workout.isTrainerTest
    ? ""
    : shortfall({ ...ride, seconds: ride.elapsedSec }, ride.workout);
  return {
    label: questions[short] || "Anything wrong?",
    options: short ? causes : causes.filter(([id]) => id !== "too_hard"),
    note: short === "early" || short === "eased" ? "Only “Too hard” can lower your levels or FTP." : "",
  };
}
/** For the ride history. Empty when the rider gave no reason. */
export const causeText = (log) =>
  log.failureCauseCode === "too_hard"
    ? "Too hard"
    : causes.find(([id]) => id === log.failureCauseCode)?.[1] || "";

export function RideCompleteSheet({
  ride,
  ramp,
  applyFtp,
  setApplyFtp,
  effort,
  setEffort,
  cause,
  setCause,
  saving,
  uploads,
  onSave,
  onDiscard,
}) {
  const test = ride.workout.isRampTest;
  const question = causeQuestion(ride);
  return (
    <Sheet
      label="Ride complete"
      footer={
        <button disabled={saving} onClick={onSave}>
          {uploads ? "Save and upload" : "Save"}
        </button>
      }
    >
      <p className="menu-note">{ride.workout.name}</p>
      <dl className="ride-facts">
        <div>
          <dt>Time</dt>
          <dd>{formatTime(ride.elapsedSec)}</dd>
        </div>
        <div>
          <dt>Power</dt>
          <dd>{ride.avgWatts ?? "—"} W</dd>
        </div>
        <div>
          <dt>TSS</dt>
          <dd>{ride.earnedTss ?? "—"}</dd>
        </div>
        <div>
          <dt>Calories</dt>
          <dd>{rideKcal(ride.avgWatts, ride.elapsedSec) ?? "—"}</dd>
        </div>
      </dl>
      <div className="menu-rows">
        <div className="picks" role="group" aria-label="Effort">
          <span className="menu-label">Effort</span>
          {efforts.map(([value, name]) => (
            <button key={value} type="button" className="chip" aria-pressed={effort === value} onClick={() => setEffort(value)}>
              {name}
            </button>
          ))}
        </div>
        {!test && (
          <div className="picks" role="group" aria-label={question.label}>
            <span className="menu-label">{question.label}</span>
            {question.options.map(([value, name]) => (
              <button
                key={value}
                type="button"
                className="chip"
                aria-pressed={cause === value}
                onClick={() => setCause(cause === value ? "" : value)}
              >
                {name}
              </button>
            ))}
            {question.note && <p className="menu-note">{question.note}</p>}
          </div>
        )}
        {test && !ramp?.sufficientData && <Row label="Test not finished" note="Your FTP stays the same" />}
        {test && ramp?.sufficientData && (
          <Switch
            label={`Use ${ramp.calculatedFtp} W as my FTP`}
            note={`${Math.round(ramp.ratio * 100)}% of ${ramp.mapWatts} W, your best minute`}
            checked={applyFtp}
            onChange={setApplyFtp}
          />
        )}
        <Row label="Discard ride" tone="danger" disabled={saving} onClick={onDiscard} />
      </div>
    </Sheet>
  );
}

export function InterruptedRide({ ride, unfinished, onResume, onSave, onDiscard }) {
  return (
    <section className="menu-rows interrupted" aria-label="Unfinished ride">
      <Row label="Unfinished ride" note={`${ride.workout.name} • ${formatTime(ride.samples.length)}`} />
      <div className="picks">
        {unfinished && (
          <button type="button" className="chip chip-main" onClick={onResume}>
            Resume
          </button>
        )}
        <button type="button" className="chip" onClick={onSave}>
          Save
        </button>
        <button type="button" className="chip" onClick={onDiscard}>
          Discard
        </button>
      </div>
    </section>
  );
}
