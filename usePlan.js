import { useMemo, useState } from "react";
import {
  addDaysStr,
  defaultDayMinutes,
  generateTrainingPlan,
  mergeSchedule,
  riderLevels,
} from "./planner.mjs";
import { runningSince } from "./timeoff.mjs";
import { dayKey, findWorkout } from "./training.mjs";

/** What the rider chose for a plan, and the plan it makes. */
export function usePlan({
  profile,
  setProfile,
  library,
  onApplyPlan,
  activePlanMeta,
  plans,
  today,
  rode, // Something today, so a plan starts tomorrow
  lost = 0, // Levels that a break has cost (levelsLost)
  fresh, // Starts without the choices of the plan before.
}) {
  const [saved] = useState(fresh ? undefined : activePlanMeta?.config);
  const [soon] = useState(() => dayKey(rode ? 1 : 0));
  // A plan that runs goes on: its weeks stay what they are.
  const [began] = useState(() => (fresh ? null : runningSince(activePlanMeta, soon)));
  const [powerSource, setPowerSource] = useState(profile.saved ? "manual" : "ramp");
  const [retest, setRetest] = useState(saved?.retest ?? true); // A ramp test in easy weeks
  const [ftp, setFtp] = useState(profile.ftp || 200);
  const weightKg = profile.weightKg || 75;
  const [experience, setExperience] = useState(
    profile.experience || "intermediate",
  );
  const [mastersMode, setMastersMode] = useState(Boolean(profile.mastersMode));

  const [disciplineId, setDisciplineId] = useState(
    saved?.disciplineId || "gran_fondo",
  );
  const [baseStyle, setBaseStyle] = useState(
    saved?.baseStyle || "general",
  );
  const event = saved?.eventDate > soon ? saved.eventDate : ""; // Not one that is over
  const [lengthMode, setLengthMode] = useState(event ? "event" : "weeks");
  const [totalWeeks, setTotalWeeks] = useState(
    began?.totalWeeks ?? Math.min(28, saved?.totalWeeks || 12), // Time off can have made it longer.
  );
  const [eventDate, setEventDate] = useState(event);

  const [startDate, setStartDate] = useState(began?.startDate ?? soon);
  // A day that is off keeps its limit for when it is on again.
  const [first] = useState(() => saved?.dayMinutes || defaultDayMinutes(saved));
  const [days, setDays] = useState(() => saved?.rideDays || Object.keys(first).map(Number));
  const [limits, setLimits] = useState({ 0: 90, 1: 60, 2: 60, 3: 60, 4: 60, 5: 60, 6: 90, ...first });
  const dayMinutes = useMemo(
    () => Object.fromEntries(days.map((day) => [day, limits[day]])),
    [days, limits],
  );
  const toggleDay = (day) =>
    setDays((old) => (old.includes(day) ? old.filter((d) => d !== day) : [...old, day]));
  const setLimit = (day, minutes) => setLimits((old) => ({ ...old, [day]: minutes }));
  // Or the time of a week, and the planner divides it. Plans from before had only that.
  const [timeMode, setTimeMode] = useState(saved && !saved.dayMinutes ? "week" : "days");
  const [hours, setWeeklyHours] = useState(saved?.weeklyHours);
  const [longDays, setLongDays] = useState(saved?.longRideDays || [6, 0]);
  const toggleLong = (day) =>
    setLongDays((old) => (old.includes(day) ? old.filter((d) => d !== day) : [...old, day]));
  const minHours = Math.max(1, days.length / 2);
  const maxHours = Math.min(25, Math.max(1, days.length * 5));
  // The time of the chosen days, until the rider sets another one.
  const wanted = hours ?? Math.round(days.reduce((n, day) => n + limits[day], 0) / 30) / 2;
  const weeklyHours = Math.max(minHours, Math.min(maxHours, wanted));
  const [replaceFuture, setReplaceFuture] = useState(false);

  const before = addDaysStr(soon, -1);
  const hardBefore = !!(activePlanMeta?.dayMeta?.[before]?.isRampTest || findWorkout(library, plans[before] ?? "")?.isKeyStress);
  const preview = useMemo(() => {
    const levels = riderLevels(profile, { ftp, weightKg, experience, lost });
    return generateTrainingPlan(
      {
        startDate: startDate || dayKey(),
        ...(timeMode === "week"
          ? { rideDays: days, weeklyHours, longRideDays: longDays }
          : { dayMinutes }),
        totalWeeks,
        eventDate: lengthMode === "event" ? eventDate : "",
        disciplineId,
        baseStyle,
        experience,
        mastersMode,
        includeRampTest: powerSource === "ramp",
        retest,
        ftp,
        weightKg,
      },
      library,
      levels,
      { from: soon, hardBefore },
    );
  }, [
    soon,
    hardBefore,
    startDate,
    timeMode,
    dayMinutes,
    days,
    weeklyHours,
    longDays,
    totalWeeks,
    lengthMode,
    eventDate,
    disciplineId,
    baseStyle,
    experience,
    mastersMode,
    powerSource,
    retest,
    ftp,
    weightKg,
    library,
    profile,
    lost,
  ]);

  const validFtp = Number.isInteger(ftp) && ftp >= 50 && ftp <= 600;
  const minEvent = startDate && addDaysStr(startDate, 28);
  const maxEvent = startDate && addDaysStr(startDate, 196);
  const dateError = !startDate
    ? "Choose a start date."
    : lengthMode === "event" &&
        !(eventDate >= minEvent && eventDate <= maxEvent)
      ? "Choose an event 4 to 28 weeks after the start."
      : "";
  const error = dateError || (days.length ? "" : "Choose at least one day.");
  const choices = JSON.stringify([
    ftp, powerSource, retest, experience, mastersMode, disciplineId, baseStyle, lengthMode, totalWeeks,
    eventDate, startDate, days, limits, timeMode, hours, longDays,
  ]);
  const [unchanged] = useState(choices);
  const changed = choices !== unchanged;
  /** Days where the rider has planned something else. */
  const conflicts = useMemo(
    () => mergeSchedule(plans, preview, false, activePlanMeta).kept,
    [plans, preview, activePlanMeta],
  );
  function handleApply() {
    if (!validFtp || error || !onApplyPlan(preview, replaceFuture)) return;
    setProfile({
      ...profile,
      ftp: Math.max(50, Math.min(600, Number(ftp) || profile.ftp)),
      experience,
      mastersMode,
      progressionLevels: riderLevels(profile, { ftp, weightKg, experience, lost }),
      levelsFtp: ftp,
      ...(lost > 0 && { levelsDay: today }),
      // With a ramp test, an estimated FTP stays an estimate until then.
      saved: profile.saved || powerSource !== "ramp" || ftp !== profile.ftp,
    });
  }

  return {
    powerSource,
    ftp,
    experience,
    mastersMode,
    disciplineId,
    baseStyle,
    lengthMode,
    totalWeeks,
    eventDate,
    startDate,
    days,
    limits,
    timeMode,
    weeklyHours,
    minHours,
    maxHours,
    longDays: longDays.filter((day) => days.includes(day)),
    replaceFuture,
    changed,
    setPowerSource,
    retest,
    setRetest,
    setFtp,
    setExperience,
    setMastersMode,
    setDisciplineId,
    setBaseStyle,
    setLengthMode,
    setTotalWeeks,
    setEventDate,
    setStartDate,
    setReplaceFuture,
    toggleDay,
    setLimit,
    setTimeMode,
    setWeeklyHours,
    toggleLong,
    hasPlan: !!activePlanMeta,
    rampFits: preview.shape.testFits,
    conflicts,
    dateError,
    preview,
    validFtp,
    minEvent,
    maxEvent,
    error,
    handleApply,
  };
}
