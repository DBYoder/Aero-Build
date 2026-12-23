// The setup of a training plan, one question at a time. The Plan screen behind it
// has the same settings, and shows every week.
import React, { useState } from "react";
import { useBack } from "./back.mjs";
import { Group } from "./Menu.jsx";
import {
  DayFields,
  dayNames,
  FitnessFields,
  GoalFields,
  HowBuilt,
  Phases,
  ReplaceField,
  shortDate,
  span,
  WeekDays,
} from "./PlanFields.jsx";
import Setup from "./Setup.jsx";

/** What the chosen days make of a week. */
function weekText({ days, preview }) {
  if (!days.length) return "Choose at least one day.";
  const { long, hard, weeklyHours } = preview.shape;
  const parts = [
    `${span(weeklyHours * 60)} a week`,
    long.length > 0 && (long.length > 1 ? "Long rides " : "Long ride ") + dayNames(long),
    hard.length > 0 && (hard.length > 1 ? "Harder rides " : "Harder ride ") + dayNames(hard),
    days.length === 7 && "Keep a day free to recover",
  ];
  return parts.filter(Boolean).join(" • ");
}

/** `onLeave` goes back from the first step to the plan that the rider has. */
export default function PlanSetup({ plan, profile, importedFtp, busy, onLeave }) {
  const [step, setStep] = useState(0);
  const { preview } = plan;
  const close = () => plan.setGuided(false);
  const back = () => (step ? setStep(step - 1) : onLeave ? onLeave() : close());
  useBack(true, back);
  const next = (disabled) => ({ label: "Continue", run: () => setStep(step + 1), disabled });
  const view = [
    {
      title: "What’s your goal?",
      body: (
        <>
          <Group>
            <GoalFields plan={plan} />
          </Group>
          {!plan.dateError && (
            <Group title="How it builds">
              <Phases phases={preview.phases} notes />
            </Group>
          )}
        </>
      ),
      status: plan.dateError,
      main: next(!!plan.dateError),
    },
    {
      title: "When can you ride?",
      body: (
        <Group>
          <DayFields plan={plan} />
        </Group>
      ),
      status: weekText(plan),
      main: next(!plan.days.length),
    },
    {
      title: "How fit are you?",
      body: (
        <Group>
          <FitnessFields plan={plan} profile={profile} importedFtp={importedFtp} />
        </Group>
      ),
      status: "FTP sets how hard each ride is.",
      main: next(!plan.validFtp),
    },
    {
      title: "Your plan",
      body: (
        <>
          <Group>
            <HowBuilt preview={preview} />
          </Group>
          <Group title="Week 1">
            <WeekDays week={preview.weeks[0]} />
          </Group>
          {plan.conflicts > 0 && (
            <Group>
              <ReplaceField plan={plan} />
            </Group>
          )}
        </>
      ),
      status: plan.hasPlan && `Replaces your plan from ${shortDate(preview.config.startDate)}.`,
      main: { label: "Add to calendar", run: plan.handleApply, disabled: !!plan.error || !plan.validFtp || busy },
      other: { label: "See every week", run: close },
    },
  ][step];
  return <Setup name="Make a plan" head={`Step ${step + 1} of 4`} page={step} view={view} onBack={back} />;
}
