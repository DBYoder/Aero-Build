// The desktop's Plan: the whole plan in one chart, and one week at a time.
import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Bars, Head, onDay, Popover, span, title } from "./Desk.jsx";
import { Choice, Field, Row, WeightField } from "./Menu.jsx";
import { bases, everyWeeks, PHASES, ReplaceField, shortDate, weekLabel } from "./PlanFields.jsx";
import PlanSetup, { leaveSetup } from "./PlanSetup.jsx";
import { DISCIPLINES } from "./planner.mjs";
import { findWorkout, workoutKcal } from "./training.mjs";
import { COLORS } from "./space/colors.js";
import { usePlan } from "./usePlan.js";

const isEasy = (week) => week.weekRole === "Deload";
const colorOf = (week) => (isEasy(week) ? COLORS.easy : PHASES.find(([name]) => name === week.phase)?.[2] || COLORS.easy);
const daysFrom = (start, day) => Math.round((Date.parse(day) - Date.parse(start)) / 86400000);
const HEIGHT = 128; // Of the highest bar

function Overview({ weeks, current, ftp, openDay }) {
  const [week, setWeek] = useState(Math.min(weeks.length, Math.max(1, current || 1)));
  const top = Math.max(1, ...weeks.map((w) => w.totalTss));
  const shown = weeks[week - 1];
  const kinds = [
    ...PHASES.filter(([name]) => weeks.some((w) => w.phase === name && !isEasy(w))),
    ...(weeks.some(isEasy) ? [["Easy week", "easy", COLORS.easy]] : []),
  ];
  return (
    <>
      <section>
        <h2>Training load by week (TSS)</h2>
        <div className="load">
          {weeks.map((w) => (
            <button
              key={w.week}
              type="button"
              aria-pressed={w.week === week}
              aria-current={w.week === current ? "date" : undefined}
              aria-label={`Week ${w.week}, ${weekLabel(w)}, ${w.totalTss} TSS`}
              onClick={() => setWeek(w.week)}
            >
              <span>{w.totalTss}</span>
              <i style={{ height: Math.max(2, (w.totalTss / top) * HEIGHT), background: colorOf(w) }} />
              <span>{w.week}</span>
            </button>
          ))}
        </div>
        <p className="keys">
          {kinds.map(([name, , color]) => (
            <small key={name}>
              <i style={{ background: color }} />
              {name}
            </small>
          ))}
        </p>
      </section>
      <section>
        <div className="line">
          <h2 className="grow">
            Week {shown.week}{" "}
            <small>
              {weekLabel(shown)}
              {shown.totalMin > 0 && " · " + span(shown.totalMin)}
            </small>
          </h2>
          <button type="button" className="btn" aria-label="Previous week" disabled={week === 1} onClick={() => setWeek(week - 1)}>
            <ChevronLeft size={17} />
          </button>
          <button
            type="button"
            className="btn"
            aria-label="Next week"
            disabled={week === weeks.length}
            onClick={() => setWeek(week + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <ul className="list">
          {shown.days
            .filter((d) => d.workout)
            .map(({ date, workout: w }) => {
              const row = (
                <>
                  <span className="sub when">{onDay(date, { weekday: "short", month: "short", day: "numeric" })}</span>
                  <span className="mini">
                    <Bars intervals={w.intervals} />
                  </span>
                  <span className="grow">{title(w)}</span>
                  <span className="sub">{span(w.durationMin)}</span>
                  <span className="sub amount">{workoutKcal(w, ftp)} kcal</span>
                </>
              );
              return (
                <li key={date}>
                  {openDay ? (
                    <button type="button" onClick={() => openDay(date)}>
                      {row}
                    </button>
                  ) : (
                    row
                  )}
                </li>
              );
            })}
        </ul>
      </section>
    </>
  );
}

/** The weeks of the plan on the calendar, with what the rider changed. */
function weeksOf({ config, dayMeta }, plans, library) {
  const weeks = Array.from({ length: config.totalWeeks }, (_, i) => ({
    week: i + 1,
    phase: "No rides", // Until there is one
    weekRole: "",
    totalMin: 0,
    totalTss: 0,
    days: [],
  }));
  for (const [date, meta] of Object.entries(dayMeta).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const week = weeks[meta.week - 1];
    if (date < config.startDate || !week) continue;
    week.phase = meta.phase;
    // The week of a ramp test is a normal week.
    if (meta.weekRole !== "Assessment") week.weekRole = meta.weekRole;
    const workout = findWorkout(library, plans[date]);
    week.days.push({ date, workout });
    week.totalMin += workout?.durationMin || 0;
    week.totalTss += workout?.tss || 0;
  }
  return weeks;
}

function Current({ meta, plans, library, ftp, today, timeOff, onTimeOff, onEdit, onNew, openDay }) {
  const { config } = meta;
  const weeks = useMemo(() => weeksOf(meta, plans, library), [meta, plans, library]);
  const passed = daysFrom(config.startDate, today);
  const current = passed < 0 ? 0 : Math.floor(passed / 7) + 1;
  const normal = weeks.find((w) => w.totalMin && !isEasy(w));
  const easy = weeks.filter(isEasy).map((w) => w.week);
  return (
    <>
      <Head title={config.disciplineName || "Plan"}>
        <button type="button" className="text-btn" onClick={onNew}>
          New plan
        </button>
        <button type="button" className="btn" onClick={onTimeOff}>
          Time off
        </button>
        <button type="button" className="btn" onClick={onEdit}>
          Edit plan
        </button>
      </Head>
      <p className="sub under-head">
        {[
          !current
            ? "Starts " + onDay(config.startDate, { month: "long", day: "numeric" })
            : current > config.totalWeeks
              ? "Finished"
              : `Week ${current} of ${config.totalWeeks}`,
          normal && span(normal.totalMin) + " a week",
          easy.length > 0 && "Easy week " + everyWeeks(easy).toLowerCase(),
          timeOff && `Time off ${shortDate(timeOff.from)} to ${shortDate(timeOff.to)}`,
          config.eventDate && "Event on " + onDay(config.eventDate, { month: "long", day: "numeric" }),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <Overview weeks={weeks} current={current} ftp={ftp} openDay={openDay} />
    </>
  );
}

/** The steps, and then every week of the plan that they make. */
function Editor({ onLeave, ...props }) {
  const plan = usePlan(props);
  const { preview } = plan;
  const { easyWeeks, weeklyHours } = preview.shape;
  const name = DISCIPLINES.find((d) => d.id === plan.disciplineId)?.name;
  const cancel = (run) =>
    run && (
      <button type="button" className="text-btn" onClick={run}>
        Cancel
      </button>
    );
  if (plan.guided)
    return (
      <>
        <Head title={!onLeave ? "Make a plan" : props.fresh ? "New plan" : "Edit plan"}>
          {cancel(leaveSetup(plan, onLeave))}
        </Head>
        <PlanSetup
          plan={plan}
          profile={props.profile}
          importedFtp={props.importedFtp}
          busy={props.pullingIcu}
          onLeave={onLeave}
          inPage
        />
      </>
    );
  return (
    <>
      <Head title={name || "New plan"}>
        {cancel(onLeave)}
        <Popover label="More settings">
          <div className="fields">
            <Choice label="Base training" value={plan.baseStyle} options={bases} onChange={plan.setBaseStyle} />
            <WeightField
              imperial={props.profile.imperial}
              min={35}
              max={200}
              value={plan.weightKg}
              onChange={plan.setWeightKg}
            />
            <Field label="Threshold heart rate" unit="bpm" min={100} max={220} value={plan.lthr} onChange={plan.setLthr} />
            {props.intervalsApiKey && (
              <Row
                label="Import from Intervals.icu"
                note={props.pullingIcu ? "Importing…" : props.syncMessage}
                disabled={props.pullingIcu}
                onClick={plan.handleIntervalsPull}
              />
            )}
          </div>
        </Popover>
        <button type="button" className="btn" onClick={() => plan.setGuided(true)}>
          {plan.hasPlan ? "Change" : "Step by step"}
        </button>
        <button
          type="button"
          className="btn go"
          disabled={!plan.validFtp || !!plan.error || props.pullingIcu}
          onClick={plan.handleApply}
        >
          Add to calendar
        </button>
      </Head>
      <p className="sub under-head">
        {plan.error ||
          [
            `${preview.config.totalWeeks} weeks`,
            span(weeklyHours * 60) + " a week",
            easyWeeks.length > 0 && "Easy week " + everyWeeks(easyWeeks).toLowerCase(),
            plan.hasPlan && "Replaces the current plan",
          ]
            .filter(Boolean)
            .join(" · ")}
      </p>
      {plan.conflicts > 0 && (
        <div className="menu-rows">
          <ReplaceField plan={plan} />
        </div>
      )}
      <Overview weeks={preview.weeks} />
    </>
  );
}

export default function DeskPlan({ today, openDay, ...props }) {
  const meta = props.activePlanMeta;
  const [editing, setEditing] = useState(""); // "edit" or "new"
  if (meta?.config?.startDate && meta.dayMeta && !editing)
    return (
      <Current
        meta={meta}
        plans={props.plans}
        library={props.library}
        ftp={props.profile.ftp}
        today={today}
        timeOff={props.timeOff}
        onTimeOff={props.onTimeOff}
        onEdit={() => setEditing("edit")}
        onNew={() => setEditing("new")}
        openDay={openDay}
      />
    );
  return <Editor {...props} today={today} guide fresh={editing === "new"} onLeave={meta ? () => setEditing("") : undefined} />;
}
