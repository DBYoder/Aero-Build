// The Plan Builder of the desktop app. MobilePlanner.jsx is the phone's.
import React from "react";
import { ZONES } from "./IntervalProfileChart";
import { Group } from "./Menu.jsx";
import { AddPlan, HowBuilt, PlanOptions, ReplaceField, span, weekLabel } from "./PlanFields.jsx";
import PlanSetup from "./PlanSetup.jsx";
import { usePlan } from "./usePlan.js";

export default function Planner(props) {
  const plan = usePlan(props);
  const { preview } = plan;
  if (plan.guided)
    return (
      <PlanSetup plan={plan} profile={props.profile} importedFtp={props.importedFtp} busy={props.pullingIcu} />
    );
  return (
    <div className="plan-screen">
      <PlanOptions plan={plan} {...props} />
      <div className="menus-column">
        <Group title="How it’s built">
          <HowBuilt preview={preview} />
        </Group>
        <section className="menu">
          <div className="menu-title">
            <h2>Every week</h2>
          </div>
          <div className="space-y-2.5">
            {preview.weeks.map((week) => (
              <div key={week.week} className="rounded-2xl bg-white/5 p-3 space-y-2">
                <div className="flex flex-wrap justify-between text-xs tabular">
                  <span className="font-extrabold">
                    Week {week.week} <span className="text-emerald-300">{weekLabel(week)}</span>
                  </span>
                  <span className="text-slate-400">
                    {(week.totalMin / 60).toFixed(1)} h • {week.totalTss} TSS
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5 text-[11px]">
                  {week.days.map((d) => (
                    <div key={d.date} className="rounded-xl bg-white/[0.03] border border-white/10 p-2 min-w-0">
                      <div className="text-[10px] font-bold text-slate-400">
                        {d.dayName} {d.date.slice(5)}
                      </div>
                      {d.workout ? (
                        <>
                          <div
                            className="font-extrabold line-clamp-2"
                            style={{ color: ZONES[d.workout.zone]?.color || "#fff" }}
                            title={d.workout.name}
                          >
                            {d.workout.name}
                          </div>
                          <div className="text-[10px] text-slate-400 tabular">{span(d.workout.durationMin)}</div>
                        </>
                      ) : (
                        <div className="text-slate-500">Rest</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
        {plan.conflicts > 0 && (
          <Group>
            <ReplaceField plan={plan} />
          </Group>
        )}
        <AddPlan plan={plan} busy={props.pullingIcu} />
      </div>
    </div>
  );
}
