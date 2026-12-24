// The Calendar screen of the Android app: the next seven days, or a month.
import React, { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Sheet } from "./AndroidShell";
import { ZONES } from "./IntervalProfileChart";
import { PowerChart } from "./PowerChart.jsx";
import { Group, Row } from "./Menu.jsx";
import { aboutOf, isDone, nameOf } from "./outside.mjs";
import { addDaysStr } from "./planner.mjs";
import { findWorkout, workoutKcal } from "./training.mjs";

const at = (key) => new Date(key + "T12:00:00");
const format = (key, options) => at(key).toLocaleDateString(undefined, options);
const weekdays = ["M", "T", "W", "T", "F", "S", "S"];

export default function MobileCalendar({
  today,
  monthly,
  setMonthly,
  plans,
  setPlans,
  hasPlan,
  onPlan,
  logs,
  activities,
  outside,
  library,
  ftp,
  launch,
  onAdd,
  uploads,
  waiting,
  uploading,
  onUpload,
  exportRide,
}) {
  const [selected, select] = useState(today);
  const [open, setOpen] = useState("");
  const find = (id) => findWorkout(library, id);
  const day = (key) => ({
    key,
    plan: find(plans[key]),
    rides: logs.filter((l) => l.dateLabel === key),
    other: activities.filter((a) => a.day === key),
  });
  const week = Array.from({ length: 7 }, (_, i) => day(addDaysStr(today, i)));
  const planned = week.map((d) => d.plan).filter(Boolean);

  const first = selected.slice(0, 8) + "01";
  const count = new Date(at(first).getFullYear(), at(first).getMonth() + 1, 0).getDate();
  const month = monthly ? Array.from({ length: count }, (_, i) => day(addDaysStr(first, i))) : [];
  const move = (by) => {
    const next = at(first);
    next.setMonth(next.getMonth() + by);
    select(addDaysStr(first, Math.round((next - at(first)) / 86400e3)));
  };

  const openDay = open && day(open);
  const planRow = ({ key, plan }) =>
    plan && (
      <button key={key} type="button" className="menu-row" onClick={() => setOpen(key)}>
        <i className="zone-dot" style={{ background: ZONES[plan.zone].color }} />
        <span className="menu-text">
          <span className="menu-label">{plan.name}</span>
          <span className="menu-note">
            {plan.durationMin} min • {plan.tss} TSS
          </span>
        </span>
        <ChevronRight size={18} className="menu-more" />
      </button>
    );
  const details = (d) => (
    <>
      {d.rides.map((ride) => (
        <Row key={ride.id} icon={Check} label={ride.name} note={[ride.outside, `${Math.round(ride.seconds / 60)} min`, `${ride.tss ?? "—"} TSS`].filter(Boolean).join(" • ")}>
          {uploads && !ride.uploaded && (
            <button type="button" className="menu-action" disabled={uploading} onClick={() => exportRide(ride, true)}>
              Upload
            </button>
          )}
        </Row>
      ))}
      {d.other.map((ride) => (
        <Row
          key={ride.id}
          icon={Check}
          label={nameOf(ride)}
          note={aboutOf(ride).join(" • ")}
        >
          {ride.seconds > 0 && d.key <= today && d.plan && !isDone(d.plan, d.key, d.rides) && (
            <button type="button" className="menu-action" disabled={outside.busy} aria-label={"Count as " + d.plan.name} onClick={() => outside.count(ride, d.plan)}>
              Count
            </button>
          )}
        </Row>
      ))}
      {planRow(d)}
      {!d.plan && d.key >= today && <Row icon={Plus} label="Add a workout" onClick={() => onAdd(d.key)} />}
      {!d.plan && d.key < today && !d.rides.length && !d.other.length && <Row label="No rides" />}
    </>
  );

  return (
    <div className="menus menus-wide">
      <div className="menus">
        <div className="calendar-head">
          <span className="segments" role="group" aria-label="View">
            {[
              [false, "Week"],
              [true, "Month"],
            ].map(([value, name]) => (
              <button key={name} type="button" aria-pressed={monthly === value} onClick={() => setMonthly(value)}>
                {name}
              </button>
            ))}
          </span>
          <button type="button" className="menu-action" onClick={onPlan}>
            {hasPlan ? "Edit plan" : "Make a plan"}
          </button>
        </div>
        {waiting > 0 && (
          <div className="menu-rows">
            <Row
              label={waiting === 1 ? "1 ride to upload" : waiting + " rides to upload"}
              note={uploading ? "Uploading…" : "To Intervals.icu"}
              disabled={uploading}
              onClick={onUpload}
            />
          </div>
        )}
        {monthly ? (
          <div className="menu-rows month">
            <div className="month-head">
              <button type="button" className="icon-button" aria-label="Previous month" onClick={() => move(-1)}>
                <ChevronLeft size={22} />
              </button>
              <button type="button" onClick={() => select(today)}>
                {format(first, { month: "long", year: "numeric" })}
              </button>
              <button type="button" className="icon-button" aria-label="Next month" onClick={() => move(1)}>
                <ChevronRight size={22} />
              </button>
            </div>
            <div className="month-days">
              {weekdays.map((name, i) => (
                <span key={i}>{name}</span>
              ))}
              {month.map((d, i) => (
                <button
                  key={d.key}
                  type="button"
                  aria-label={format(d.key, { weekday: "long", month: "long", day: "numeric" }) + (d.plan ? ", " + d.plan.name : "")}
                  aria-pressed={d.key === selected}
                  aria-current={d.key === today ? "date" : undefined}
                  style={i ? undefined : { gridColumnStart: ((at(first).getDay() + 6) % 7) + 1 }}
                  onClick={() => select(d.key)}
                >
                  {i + 1}
                  <i>
                    {d.plan && <b style={{ background: ZONES[d.plan.zone].color }} />}
                    {(d.rides.length > 0 || d.other.length > 0) && <Check size={12} strokeWidth={4} />}
                  </i>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="menu-status">
            {planned.length
              ? `${(planned.reduce((n, w) => n + w.durationMin, 0) / 60).toFixed(1)} h • ` +
                `${planned.reduce((n, w) => n + w.tss, 0)} TSS planned`
              : "Nothing planned in the next 7 days"}
          </p>
        )}
      </div>

      <div className="menus">
        {monthly ? (
          <Group title={format(selected, { weekday: "long", month: "short", day: "numeric" })}>
            {details(day(selected))}
          </Group>
        ) : (
          <div className="menu-rows">
            {week.map((d) => (
              <div key={d.key} className="agenda">
                <span className={d.key === today ? "on" : ""}>
                  {format(d.key, { weekday: "short" })}
                  <b>{+d.key.slice(8)}</b>
                </span>
                <div>{details(d)}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {openDay?.plan && (
        <Sheet
          label={openDay.plan.name}
          onClose={() => setOpen("")}
          footer={
            <button onClick={() => launch({ workout: openDay.plan, scale: 100, layout: "single" })}>Start</button>
          }
        >
          <p className="menu-note">
            {format(open, { weekday: "long", month: "short", day: "numeric" })} • {openDay.plan.durationMin} min •{" "}
            {openDay.plan.tss} TSS • {workoutKcal(openDay.plan, ftp)} kcal
          </p>
          <PowerChart intervals={openDay.plan.intervals} ftp={ftp} height={160} />
          <div className="menu-rows">
            <Row label="Change" onClick={() => onAdd(open)} />
            <Row
              label="Remove"
              tone="danger"
              onClick={() => {
                setPlans((old) => ({ ...old, [open]: null }));
                setOpen("");
              }}
            />
          </div>
        </Sheet>
      )}
    </div>
  );
}
