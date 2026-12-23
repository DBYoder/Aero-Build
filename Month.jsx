import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ZONES, formatTime } from "./IntervalProfileChart";
import { findWorkout, workoutKcal } from "./training.mjs";

const dateKey = (d) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
export default function Month({
  today,
  ftp,
  plans,
  planMeta,
  logs,
  activities,
  library,
  launch,
  setPlans,
  add,
  openPlanner,
  exportRide,
  sending,
  onUploadUnsynced,
}) {
  const [selection, select] = useState(today);
  const date = new Date(selection + "T12:00:00");
  const year = date.getFullYear(),
    month = date.getMonth();
  const first = new Date(year, month, 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  // A plan stretches some workouts to the ride length, so their ids aren't in the library.
  const planned = useMemo(
    () => new Map(Object.entries(plans).map(([key, id]) => [key, findWorkout(library, id)])),
    [library, plans],
  );
  const days = Array.from({ length: count }, (_, n) => {
    const key = dateKey(new Date(year, month, n + 1, 12));
    return {
      key,
      plan: planned.get(key),
      meta: planMeta?.dayMeta?.[key] || null,
      rides: logs.filter((l) => l.dateLabel === key),
      external: activities.filter((l) => l.day === key),
    };
  });
  const current = days[date.getDate() - 1];
  const load = days.reduce((n, d) => n + (d.plan?.tss || 0), 0);
  const actual = days.reduce(
    (n, d) => n + d.rides.reduce((s, r) => s + r.tss, 0),
    0,
  );
  function move(delta) {
    select(dateKey(new Date(year, month + delta, 1, 12)));
  }
  return (
    <section className="glass-1 rounded-3xl p-5 space-y-4">
      <div className="flex justify-between flex-wrap items-center gap-3">
        <div>
          <h2 className="font-bold text-lg">
            {date.toLocaleDateString(undefined, {
              month: "long",
              year: "numeric",
            })}
          </h2>
          <p className="text-xs text-slate-400">
            {load} TSS planned •{" "}
            <span className="text-emerald-300">
              {actual} TSS recorded in Aero
            </span>
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {onUploadUnsynced && logs.some((l) => !l.uploaded) && (
            <button
              className="action text-cyan-300"
              disabled={!!sending}
              onClick={onUploadUnsynced}
            >
              Upload previous rides ({logs.filter((l) => !l.uploaded).length})
            </button>
          )}
          {openPlanner && (
            <button className="action text-emerald-300" onClick={openPlanner}>
              Plan Builder
            </button>
          )}
          <button
            aria-label="Previous month"
            className="action"
            onClick={() => move(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button className="action" onClick={() => select(today)}>
            Today
          </button>
          <button
            className="action"
            aria-label="Next month"
            onClick={() => move(1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1.5 text-xs">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <b key={d} className="text-slate-400 px-2 pb-1">
            {d}
          </b>
        ))}
        {days.map(({ key, plan, meta, rides, external }, i) => (
          <button
            key={key}
            className={
              "rounded-xl border bg-white/[.03] p-2 min-h-[82px] text-left flex flex-col gap-1 " +
              (selection === key
                ? "border-emerald-400 !bg-emerald-400/10"
                : "border-white/10 hover:bg-white/10")
            }
            onClick={() => select(key)}
            style={i ? {} : { gridColumnStart: offset + 1 }}
            aria-label={key}
            aria-pressed={key === selection}
          >
            <b className={key === today ? "text-amber-300" : ""}>{i + 1}</b>
            {meta && (
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 truncate w-full">
                {meta.phase} W{meta.week}
              </span>
            )}
            {plan && (
              <span
                className="truncate w-full"
                title={plan.name}
                style={{ color: ZONES[plan.zone]?.color || "#34d399" }}
              >
                {plan.name}
              </span>
            )}
            {!!rides.length && (
              <span className="text-emerald-300 truncate w-full">
                ✓ {rides.reduce((total, r) => total + r.tss, 0)} TSS
              </span>
            )}
            {!!external.length && (
              <span className="text-cyan-300 truncate w-full">
                ICU • {external.length}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="bg-black/25 rounded-2xl p-4 space-y-3 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <b className="text-sm mr-auto">
            {date.toLocaleDateString(undefined, {
              weekday: "long",
              month: "short",
              day: "numeric",
            })}
          </b>
          {selection >= today && (
            <button className="action" onClick={() => add(selection)}>
              {current.plan ? "Change plan" : "Plan a workout"}
            </button>
          )}
        </div>
        {current.plan && (
          <div className="flex flex-wrap gap-3 items-center">
            <b className="text-slate-300 mr-auto">
              {current.meta ? `${current.meta.phase} W${current.meta.week} (${current.meta.slot}) • ` : "Planned • "}
              {current.plan.name} • {current.plan.durationMin} min •{" "}
              {current.plan.tss} TSS • {workoutKcal(current.plan, ftp)} kcal
            </b>
            <button
              className="action text-emerald-300"
              onClick={() => launch({ workout: current.plan, scale: 100 })}
            >
              Start workout
            </button>
            <button
              className="action"
              onClick={() =>
                setPlans((prev) => ({ ...prev, [selection]: null }))
              }
            >
              Unplan
            </button>
          </div>
        )}
        {current.rides.map((r) => (
          <div
            key={r.id}
            className="flex flex-wrap items-center gap-2 text-emerald-300"
          >
            <span className="mr-auto">
              Aero • {r.name} • {formatTime(r.seconds)} • {r.tss ?? "—"} TSS • RPE{" "}
              {r.rpe}
            </span>
            {exportRide && (
              <>
                <button
                  className="action text-slate-200"
                  disabled={!!sending}
                  onClick={() => exportRide(r, false, "fit")}
                >
                  Save FIT
                </button>
                {!onUploadUnsynced ? null : r.uploaded ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                    ✓ Intervals.icu
                  </span>
                ) : (
                  <button
                    className="action text-cyan-300"
                    disabled={!!sending}
                    onClick={() => exportRide(r, true)}
                  >
                    {r.queued ? "Retry Intervals.icu" : "Upload to Intervals.icu"}
                  </button>
                )}
              </>
            )}
          </div>
        ))}
        {current.external.map((r) => (
          <div key={r.id} className="text-cyan-300">
            Intervals.icu • {r.name}
            {r.seconds ? " • " + formatTime(r.seconds) : ""}
            {r.tss != null ? " • Load " + r.tss : ""}
          </div>
        ))}
        {!current.plan && !current.rides.length && !current.external.length && (
          <p className="text-slate-400">No rides planned or recorded.</p>
        )}
      </div>
      {!!activities.length && (
        <p className="text-xs text-slate-400">
          Intervals.icu activities are listed separately. The totals above use
          Aero plans and recordings to avoid counting uploads twice.
        </p>
      )}
    </section>
  );
}
