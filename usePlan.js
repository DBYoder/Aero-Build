import { useMemo, useState } from "react";
import {
  addDaysStr,
  createRampTestWorkout,
  defaultDayMinutes,
  defaultProgressionLevels,
  generateTrainingPlan,
  mergeSchedule,
} from "./planner.mjs";
import { dayKey } from "./training.mjs";

const rampMinutes = createRampTestWorkout().durationMin;

/** What the rider chose for a plan, and the plan it makes. */
export function usePlan({
  profile,
  setProfile,
  library,
  intervalsApiKey,
  onPullIntervals,
  onApplyPlan,
  activePlanMeta,
  plans,
  showToast,
}) {
  // A rider without a plan starts with the setup.
  const [guided, setGuided] = useState(!activePlanMeta);
  const [powerSource, setPowerSource] = useState("manual");
  const [ftp, setFtp] = useState(profile.ftp || 200);
  const [weightKg, setWeightKg] = useState(profile.weightKg || 75);
  const [lthr, setLthr] = useState(
    profile.lthr || Math.round((profile.maxHr || 184) * 0.9),
  );
  const [experience, setExperience] = useState(
    profile.experience || "intermediate",
  );
  const [mastersMode, setMastersMode] = useState(Boolean(profile.mastersMode));

  const [disciplineId, setDisciplineId] = useState(
    activePlanMeta?.config?.disciplineId || "gran_fondo",
  );
  const [baseStyle, setBaseStyle] = useState(
    activePlanMeta?.config?.baseStyle || "general",
  );
  const [lengthMode, setLengthMode] = useState(
    activePlanMeta?.config?.eventDate ? "event" : "weeks",
  );
  const [totalWeeks, setTotalWeeks] = useState(
    activePlanMeta?.config?.totalWeeks || 12,
  );
  const [eventDate, setEventDate] = useState(
    activePlanMeta?.config?.eventDate || "",
  );

  const [startDate, setStartDate] = useState(dayKey());
  // A day that is off keeps its limit for when it is on again.
  const [first] = useState(
    () => activePlanMeta?.config?.dayMinutes || defaultDayMinutes(activePlanMeta?.config),
  );
  const [days, setDays] = useState(() => Object.keys(first).map(Number));
  const [limits, setLimits] = useState({ 0: 90, 1: 60, 2: 60, 3: 60, 4: 60, 5: 60, 6: 90, ...first });
  const dayMinutes = useMemo(
    () => Object.fromEntries(days.map((day) => [day, limits[day]])),
    [days, limits],
  );
  const toggleDay = (day) =>
    setDays((old) => (old.includes(day) ? old.filter((d) => d !== day) : [...old, day]));
  const setLimit = (day, minutes) => setLimits((old) => ({ ...old, [day]: minutes }));
  const [replaceFuture, setReplaceFuture] = useState(false);

  const preview = useMemo(() => {
    const levels =
      profile.progressionLevels ||
      defaultProgressionLevels(ftp, weightKg, experience);
    return generateTrainingPlan(
      {
        startDate: startDate || dayKey(),
        dayMinutes,
        totalWeeks,
        eventDate: lengthMode === "event" ? eventDate : "",
        disciplineId,
        baseStyle,
        experience,
        mastersMode,
        includeRampTest: powerSource === "ramp",
        ftp,
        weightKg,
      },
      library,
      levels,
    );
  }, [
    startDate,
    dayMinutes,
    totalWeeks,
    lengthMode,
    eventDate,
    disciplineId,
    baseStyle,
    experience,
    mastersMode,
    powerSource,
    ftp,
    weightKg,
    library,
    profile.progressionLevels,
  ]);

  async function handleIntervalsPull() {
    if (!intervalsApiKey) {
      showToast(
        "Add your Intervals.icu API key in Settings or Today's Coach first",
      );
      return;
    }
    const pulled = await onPullIntervals();

    if (pulled?.weightKg) setWeightKg(pulled.weightKg);
    if (pulled?.lthr) setLthr(pulled.lthr);
  }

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
      weightKg: Math.max(
        30,
        Math.min(300, Number(weightKg) || profile.weightKg),
      ),
      lthr: Number(lthr) || profile.lthr,
      experience,
      mastersMode,
      progressionLevels:
        profile.progressionLevels ||
        defaultProgressionLevels(ftp, weightKg, experience),
      saved: true,
    });
  }

  return {
    powerSource,
    ftp,
    weightKg,
    lthr,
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
    replaceFuture,
    guided,
    setPowerSource,
    setFtp,
    setWeightKg,
    setLthr,
    setExperience,
    setMastersMode,
    setDisciplineId,
    setBaseStyle,
    setLengthMode,
    setTotalWeeks,
    setEventDate,
    setStartDate,
    setReplaceFuture,
    setGuided,
    toggleDay,
    setLimit,
    hasPlan: !!activePlanMeta,
    rampFits: days.some((day) => limits[day] >= rampMinutes),
    conflicts,
    dateError,
    preview,
    handleIntervalsPull,
    validFtp,
    minEvent,
    maxEvent,
    error,
    handleApply,
  };
}
