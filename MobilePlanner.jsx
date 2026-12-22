// The Plan screen of the Android app. Planner.jsx is the desktop's.
import React, { useState } from "react";
import { Choice, DateRow, Days, Field, Group, Row, Segments, Slide, Switch } from "./Menu.jsx";
import { ZONES } from "./IntervalProfileChart";
import { DAY_NAMES, DISCIPLINES } from "./planner.mjs";
import { usePlan } from "./usePlan.js";

const LB = 2.20462262185;
const phases = [
  ["Base", "base", "#3B82F6"],
  ["Build", "build", "#F59E0B"],
  ["Specialty", "specialty", "#EF4444"],
  ["Taper", "taper", "#10B981"],
];
const goals = {};
for (const { id, group, name } of DISCIPLINES)
  (goals[group.replace(" (Bike Split)", "")] ??= []).push([id, name.replace(" (XCO)", "")]);
const bases = [
  ["general", "Mixed"],
  ["traditional", "Steady"],
  ["polarized", "Polarized"],
];
const baseNotes = {
  general: "Endurance and sweet spot",
  traditional: "Long and easy",
  polarized: "Mostly easy, a little very hard",
};
const day = (date) =>
  new Date(date + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });

export default function MobilePlanner(props) {
  const { profile, pullingIcu, importedFtp, syncMessage, intervalsApiKey } = props;
  const plan = usePlan(props);
  const { preview, ftp } = plan;
  const [open, setOpen] = useState(0);
  const weight = profile.imperial ? LB : 1;
  const longest = Math.max(
    1,
    ...preview.weeks.flatMap((w) => w.days.map((d) => d.workout?.durationMin || 0)),
  );

  return (
    <div className="menus menus-wide">
      <div className="menus">
        <Group title="Goal">
          <Choice label="Event" value={plan.disciplineId} options={goals} onChange={plan.setDisciplineId} />
          <Choice
            label="Base training"
            note={baseNotes[plan.baseStyle]}
            value={plan.baseStyle}
            options={bases}
            onChange={plan.setBaseStyle}
          />
          <Choice
            label="Experience"
            value={plan.experience}
            options={[
              ["beginner", "Beginner"],
              ["intermediate", "Intermediate"],
              ["experienced", "Experienced"],
            ]}
            onChange={plan.setExperience}
          />
          <Switch
            label="Extra recovery"
            note="At most 2 hard days a week"
            checked={plan.mastersMode}
            onChange={plan.setMastersMode}
          />
        </Group>

        <Group title="Schedule">
          <Slide
            label="Time per week"
            text={plan.weeklyHours + " h"}
            value={plan.weeklyHours}
            min={2}
            max={16}
            step={0.5}
            onChange={plan.setWeeklyHours}
          />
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
          <Choice
            label="First ride"
            value={plan.firstWorkoutDay}
            options={DAY_NAMES.map((name, i) => [i, name])}
            onChange={(i) => plan.setFirstWorkoutDay(+i)}
          />
          <Days
            label="Long rides"
            names={DAY_NAMES}
            value={plan.longRideDays}
            onToggle={(i) =>
              plan.toggleDay(plan.longRideDays, plan.setLongRideDays, i, plan.restDays, plan.setRestDays)
            }
          />
          <Days
            label="Rest days"
            names={DAY_NAMES}
            value={plan.restDays}
            onToggle={(i) =>
              plan.toggleDay(plan.restDays, plan.setRestDays, i, plan.longRideDays, plan.setLongRideDays)
            }
          />
        </Group>

        <Group title="Fitness">
          <Field
            label="FTP"
            note={ftp !== profile.ftp && "Now " + profile.ftp + " W"}
            unit="W"
            min={50}
            max={600}
            value={ftp}
            onChange={plan.setFtp}
          />
          <Field
            label="Weight"
            unit={profile.imperial ? "lb" : "kg"}
            min={Math.ceil(35 * weight)}
            max={Math.floor(200 * weight)}
            step={0.1}
            value={+(plan.weightKg * weight).toFixed(1)}
            onChange={(value) => plan.setWeightKg(value / weight)}
          />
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
          {importedFtp && importedFtp !== ftp && (
            <Row
              label={"Use " + importedFtp + " W"}
              note="From Intervals.icu"
              onClick={() => plan.setFtp(importedFtp)}
            />
          )}
          <Switch
            label="Start with a ramp test"
            checked={plan.powerSource === "ramp"}
            onChange={(on) => plan.setPowerSource(on ? "ramp" : "manual")}
          />
        </Group>
      </div>
      <div className="menus">
        <Group title="Your plan">
          <div className="menu-row menu-tall">
            <div className="phase-bar" aria-hidden="true">
              {phases.map(([name, key, color]) => (
                <span key={key} style={{ flexGrow: preview.phases[key], background: color }} title={name} />
              ))}
            </div>
            <div className="phase-names">
              {phases
                .filter(([, key]) => preview.phases[key])
                .map(([name, key, color]) => (
                  <span key={key}>
                    <i style={{ background: color }} />
                    {name} {preview.phases[key]} wk
                  </span>
                ))}
            </div>
          </div>
          {preview.weeks.map((week) => (
            <React.Fragment key={week.week}>
              <button
                type="button"
                className="menu-row"
                aria-expanded={open === week.week}
                onClick={() => setOpen(open === week.week ? 0 : week.week)}
              >
                <span className="menu-text">
                  <span className="menu-label">Week {week.week}</span>
                  <span className="menu-note">
                    {week.weekRole === "Deload" ? "Easy week" : week.phase} •{" "}
                    {(week.totalMin / 60).toFixed(1)} h
                  </span>
                </span>
                <span className="week-bars" aria-hidden="true">
                  {week.days.map((d) => (
                    <i
                      key={d.date}
                      style={
                        d.workout && {
                          height: Math.max(20, (d.workout.durationMin / longest) * 100) + "%",
                          background: ZONES[d.workout.zone]?.color,
                        }
                      }
                    />
                  ))}
                </span>
              </button>
              {open === week.week && (
                <ul className="week-days">
                  {week.days
                    .filter((d) => d.workout)
                    .map((d) => (
                      <li key={d.date}>
                        <span className="menu-note">
                          {d.dayName} {day(d.date)}
                        </span>
                        <span>
                          <i style={{ background: ZONES[d.workout.zone]?.color }} />
                          {d.workout.name}
                        </span>
                        <span className="menu-note">{d.workout.durationMin} min</span>
                      </li>
                    ))}
                </ul>
              )}
            </React.Fragment>
          ))}
        </Group>

        <Group>
          <Switch
            label="Replace planned workouts"
            note="On the same days"
            checked={plan.replaceFuture}
            onChange={plan.setReplaceFuture}
          />
        </Group>
      </div>
      <div className="menu-foot">
        {plan.error && <p role="alert">{plan.error}</p>}
        <button
          type="button"
          disabled={!plan.validFtp || !!plan.error || pullingIcu}
          onClick={plan.handleApply}
        >
          Add to calendar
        </button>
      </div>
    </div>
  );
}
