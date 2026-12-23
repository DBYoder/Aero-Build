// The settings of a training plan and how it is built, for the setup and for
// the Plan screens of both builds. Keep the wording short.
import React from "react";
import { title } from "./Desk.jsx";
import { ZONES } from "./IntervalProfileChart";
import {
  Choice,
  DateRow,
  Days,
  ExperienceField,
  Field,
  Group,
  Row,
  Segments,
  Slide,
  Switch,
  WeightField,
} from "./Menu.jsx";
import { DAY_NAMES, DISCIPLINES } from "./planner.mjs";
import { android } from "./platform.mjs";

export const PHASES = [
  ["Base", "base", "#3B82F6", "Endurance"],
  ["Build", "build", "#F59E0B", "Harder intervals"],
  ["Specialty", "specialty", "#EF4444", "Like your event"],
  ["Taper", "taper", "#10B981", "Fresh legs for the event"],
];
const goals = {};
for (const { id, group, name } of DISCIPLINES)
  (goals[group.replace(" (Bike Split)", "")] ??= []).push([id, name.replace(/ \((XCO|XCC)\)/, "")]);
export const bases = [
  ["general", "Mixed"],
  ["traditional", "Steady"],
  ["polarized", "Polarized"],
];
const baseNotes = {
  general: "Endurance and sweet spot",
  traditional: "Long and easy",
  polarized: "Mostly easy, a little very hard",
};
const fromMonday = (days) => [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

export const shortDate = (date) =>
  new Date(date + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
export const span = (minutes) =>
  minutes < 60
    ? minutes + " min"
    : Math.floor(minutes / 60) + " h" + (minutes % 60 ? " " + String(minutes % 60).padStart(2, "0") : "");
export const dayNames = (days) => fromMonday(days).map((day) => DAY_NAMES[day]).join(", ");
export const weekLabel = (week) => (week.weekRole === "Deload" ? "Easy week" : week.phase);

export function GoalFields({ plan }) {
  return (
    <>
      <Choice label="Goal" value={plan.disciplineId} options={goals} onChange={plan.setDisciplineId} />
      <Segments
        label="Plan for"
        value={plan.lengthMode}
        options={[
          ["weeks", "Weeks"],
          ["event", "Event date"],
        ]}
        onChange={plan.setLengthMode}
      />
      {plan.lengthMode === "weeks" ? (
        <Slide
          label="Length"
          text={plan.totalWeeks + " weeks"}
          value={plan.totalWeeks}
          min={4}
          max={28}
          step={1}
          onChange={plan.setTotalWeeks}
        />
      ) : (
        <DateRow
          label="Event date"
          value={plan.eventDate}
          min={plan.minEvent}
          max={plan.maxEvent}
          onChange={plan.setEventDate}
        />
      )}
      <DateRow label="Start" value={plan.startDate} onChange={plan.setStartDate} />
    </>
  );
}

/** The days to ride, with a length for each or the time of a week. */
export function DayFields({ plan }) {
  const byWeek = plan.timeMode === "week";
  return (
    <>
      <Segments
        label="Set time per"
        value={plan.timeMode}
        options={[
          ["days", "Day"],
          ["week", "Week"],
        ]}
        onChange={plan.setTimeMode}
      />
      <Days label="Ride on" names={DAY_NAMES} value={plan.days} onToggle={plan.toggleDay} />
      {byWeek && plan.days.length > 0 && (
        <>
          <Slide
            label="Time per week"
            text={span(plan.weeklyHours * 60)}
            value={plan.weeklyHours}
            min={plan.minHours}
            max={plan.maxHours}
            step={0.5}
            onChange={plan.setWeeklyHours}
          />
          <Days label="Long rides on" names={DAY_NAMES} value={plan.longDays} only={plan.days} onToggle={plan.toggleLong} />
        </>
      )}
      {!byWeek && fromMonday(plan.days).map((day) => (
        <Slide
          key={day}
          label={DAY_NAMES[day]}
          text={span(plan.limits[day])}
          value={plan.limits[day]}
          min={30}
          max={300}
          step={15}
          onChange={(minutes) => plan.setLimit(day, minutes)}
        />
      ))}
    </>
  );
}

export function FitnessFields({ plan, profile, importedFtp }) {
  return (
    <>
      <Field
        label="FTP"
        note={plan.ftp !== profile.ftp && "Now " + profile.ftp + " W"}
        unit="W"
        min={50}
        max={600}
        value={plan.ftp}
        onChange={plan.setFtp}
      />
      {importedFtp && importedFtp !== plan.ftp && (
        <Row label={"Use " + importedFtp + " W"} note="From Intervals.icu" onClick={() => plan.setFtp(importedFtp)} />
      )}
      <Switch
        label="Start with a ramp test"
        note={plan.rampFits ? "Finds your FTP" : "Needs a day with 45 min"}
        checked={plan.rampFits && plan.powerSource === "ramp"}
        disabled={!plan.rampFits}
        onChange={(on) => plan.setPowerSource(on ? "ramp" : "manual")}
      />
      {plan.rampFits && (
        <Switch
          label="Ramp test in easy weeks"
          note="Keeps your FTP right"
          checked={plan.retest}
          onChange={plan.setRetest}
        />
      )}
      <ExperienceField value={plan.experience} onChange={plan.setExperience} />
      {plan.experience !== "beginner" && (
        <Switch
          label="Extra recovery"
          note="Easy week every 3 weeks"
          checked={plan.mastersMode}
          onChange={plan.setMastersMode}
        />
      )}
    </>
  );
}

/** How the weeks are divided. `notes` says what each part is for. */
export function Phases({ phases, notes }) {
  const used = PHASES.filter(([, key]) => phases[key]);
  return (
    <div className="menu-row menu-tall">
      <div className="phase-bar" aria-hidden="true">
        {used.map(([name, key, color]) => (
          <span key={key} style={{ flexGrow: phases[key], background: color }} />
        ))}
      </div>
      <div className={"phase-names" + (notes ? " phase-notes" : "")}>
        {used.map(([name, key, color, note]) => (
          <span key={key}>
            <i style={{ background: color }} />
            {name} {phases[key]} wk
            {notes && <small>{note}</small>}
          </span>
        ))}
      </div>
    </div>
  );
}

/** "Every 4 weeks", or "Every 3–4 weeks" when the blocks have different lengths. */
export const everyWeeks = (weeks) => {
  const gaps = weeks.map((week, i) => week - (weeks[i - 1] ?? 0));
  const [least, most] = [Math.min(...gaps), Math.max(...gaps)];
  return weeks.length ? `Every ${least === most ? most : least + "–" + most} weeks` : "None";
};
export function HowBuilt({ preview }) {
  const { long, hard, easyWeeks, byWeek } = preview.shape;
  return (
    <>
      <Phases phases={preview.phases} />
      {long.length > 0 && <Row label={long.length > 1 ? "Long rides" : "Long ride"} value={dayNames(long)} />}
      {hard.length > 0 && <Row label={hard.length > 1 ? "Harder rides" : "Harder ride"} value={dayNames(hard)} />}
      <Row label="Easy week" value={everyWeeks(easyWeeks)} />
      <Row label={byWeek ? "Same time every week" : "Same ride length"} note="Intervals get longer and harder" />
    </>
  );
}

export function WeekDays({ week }) {
  return (
    <ul className="week-days">
      {week.days
        .filter((d) => d.workout)
        .map((d) => (
          <li key={d.date}>
            <span className="menu-note">
              {d.dayName} {shortDate(d.date)}
            </span>
            <span>
              <i style={{ background: ZONES[d.workout.zone]?.color }} />
              {android ? d.workout.name : title(d.workout)}
            </span>
            <span className="menu-note">{span(d.workout.durationMin)}</span>
          </li>
        ))}
    </ul>
  );
}

/** Only for a rider who has planned something else on these days. */
export function ReplaceField({ plan }) {
  return plan.conflicts ? (
    <Switch
      label="Replace your own workouts"
      note={plan.conflicts + (plan.conflicts === 1 ? " day" : " days") + " already planned"}
      checked={plan.replaceFuture}
      onChange={plan.setReplaceFuture}
    />
  ) : null;
}

/** Every setting, for the Plan screens. */
export function PlanOptions({ plan, profile, importedFtp, intervalsApiKey, pullingIcu, syncMessage, timeOff, onTimeOff }) {
  return (
    <div className="menus">
      <Group>
        {plan.hasPlan && (
          <Row
            label="Time off"
            note={timeOff ? `${shortDate(timeOff.from)} to ${shortDate(timeOff.to)}` : "Holiday or illness"}
            onClick={onTimeOff}
          />
        )}
        <Row label="Step by step" note="Make a plan in 4 steps" onClick={() => plan.setGuided(true)} />
      </Group>
      <Group title="Goal">
        <GoalFields plan={plan} />
        <Choice
          label="Base training"
          note={baseNotes[plan.baseStyle]}
          value={plan.baseStyle}
          options={bases}
          onChange={plan.setBaseStyle}
        />
      </Group>
      <Group title="Days">
        <DayFields plan={plan} />
      </Group>
      <Group title="Fitness">
        <FitnessFields plan={plan} profile={profile} importedFtp={importedFtp} />
        <WeightField imperial={profile.imperial} min={35} max={200} value={plan.weightKg} onChange={plan.setWeightKg} />
        <Field
          label="Threshold heart rate"
          unit="bpm"
          min={100}
          max={220}
          value={plan.lthr}
          onChange={plan.setLthr}
        />
        {intervalsApiKey && (
          <Row
            label="Import from Intervals.icu"
            note={pullingIcu ? "Importing…" : syncMessage}
            disabled={pullingIcu}
            onClick={plan.handleIntervalsPull}
          />
        )}
      </Group>
    </div>
  );
}

/** Adds the plan, with what stands in the way. */
export function AddPlan({ plan, busy }) {
  return (
    <div className="menu-foot">
      {plan.error && <p role="alert">{plan.error}</p>}
      <button type="button" disabled={!plan.validFtp || !!plan.error || busy} onClick={plan.handleApply}>
        {plan.hasPlan ? "Replace your plan" : "Add to calendar"}
      </button>
    </div>
  );
}
