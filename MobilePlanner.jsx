// The Plan screen of the Android app. DeskPlan.jsx is the desktop's.
import React, { useState } from "react";
import { ZONES } from "./IntervalProfileChart";
import { Group } from "./Menu.jsx";
import { AddPlan, HowBuilt, PlanOptions, ReplaceField, WeekDays, weekLabel } from "./PlanFields.jsx";
import PlanSetup from "./PlanSetup.jsx";
import { usePlan } from "./usePlan.js";

export default function MobilePlanner(props) {
  const plan = usePlan(props);
  const { preview } = plan;
  const [open, setOpen] = useState(0);
  if (plan.guided)
    return (
      <PlanSetup
        plan={plan}
        profile={props.profile}
        importedFtp={props.importedFtp}
        busy={props.pullingIcu}
        onLeave={props.onLeave}
      />
    );
  const longest = Math.max(
    1,
    ...preview.weeks.flatMap((w) => w.days.map((d) => d.workout?.durationMin || 0)),
  );

  return (
    <div className="menus menus-wide">
      <PlanOptions plan={plan} {...props} />
      <div className="menus">
        <Group title="How it’s built">
          <HowBuilt preview={preview} />
        </Group>
        <Group title="Every week">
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
                    {weekLabel(week)} • {(week.totalMin / 60).toFixed(1)} h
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
              {open === week.week && <WeekDays week={week} />}
            </React.Fragment>
          ))}
        </Group>
        {plan.conflicts > 0 && (
          <Group>
            <ReplaceField plan={plan} />
          </Group>
        )}
      </div>
      <AddPlan plan={plan} busy={props.pullingIcu} />
    </div>
  );
}
