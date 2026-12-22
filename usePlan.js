import { useMemo, useState } from "react";
import {
  addDaysStr,
  defaultProgressionLevels,
  generateTrainingPlan,
} from "./planner.mjs";
import { dayKey } from "./training.mjs";

/** What the rider chose on the Plan screen, and the plan it makes. */
export function usePlan({
  profile,
  setProfile,
  library,
  intervalsApiKey,
  onPullIntervals,
  onApplyPlan,
  activePlanMeta,
  showToast,
}) {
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
  const [weeklyHours, setWeeklyHours] = useState(
    activePlanMeta?.config?.weeklyHours || 6,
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

  // Calendar placement controls (Start Date, First Workout of Week, Long Ride Days)
  const [startDate, setStartDate] = useState(dayKey());
  const [firstWorkoutDay, setFirstWorkoutDay] = useState(
    activePlanMeta?.config?.firstWorkoutDay ?? 2,
  );
  const [longRideDays, setLongRideDays] = useState(
    activePlanMeta?.config?.longRideDays || [6, 0],
  );
  const [restDays, setRestDays] = useState(
    activePlanMeta?.config?.restDays || [1],
  );
  const [replaceFuture, setReplaceFuture] = useState(false);

  function toggleDay(list, setter, dayIdx, otherList, otherSetter) {
    if (list.includes(dayIdx)) {
      setter(list.filter((d) => d !== dayIdx));
    } else {
      setter([...list, dayIdx]);
      if (otherList.includes(dayIdx)) {
        otherSetter(otherList.filter((d) => d !== dayIdx));
      }
    }
  }

  const preview = useMemo(() => {
    const levels =
      profile.progressionLevels ||
      defaultProgressionLevels(ftp, weightKg, experience);
    return generateTrainingPlan(
      {
        startDate: startDate || dayKey(),
        firstWorkoutDay,
        longRideDays,
        restDays,
        weeklyHours,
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
    firstWorkoutDay,
    longRideDays,
    restDays,
    weeklyHours,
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
  const error = !startDate
    ? "Choose a starting date."
    : lengthMode === "event" &&
        !(eventDate >= minEvent && eventDate <= maxEvent)
      ? "Choose an event 4 to 28 weeks after the starting date."
      : !Object.keys(preview.planMap).length
        ? "Choose at least one available training day."
        : "";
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
    weeklyHours,
    lengthMode,
    totalWeeks,
    eventDate,
    startDate,
    firstWorkoutDay,
    longRideDays,
    restDays,
    replaceFuture,
    setPowerSource,
    setFtp,
    setWeightKg,
    setLthr,
    setExperience,
    setMastersMode,
    setDisciplineId,
    setBaseStyle,
    setWeeklyHours,
    setLengthMode,
    setTotalWeeks,
    setEventDate,
    setStartDate,
    setFirstWorkoutDay,
    setLongRideDays,
    setRestDays,
    setReplaceFuture,
    toggleDay,
    preview,
    handleIntervalsPull,
    validFtp,
    minEvent,
    maxEvent,
    error,
    handleApply,
  };
}
