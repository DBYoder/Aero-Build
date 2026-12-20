import React, { useMemo, useState } from "react";
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  Flame,
  Play,
  RefreshCw,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  BASE_STYLES,
  DAY_NAMES,
  DISCIPLINES,
  createRampTestWorkout,
  defaultProgressionLevels,
  generateTrainingPlan,
} from "./planner.mjs";
import { ZONES } from "./IntervalProfileChart";
import { addDaysStr } from "./planner.mjs";
import { dayKey } from "./training.mjs";

const GROUPS = [
  "General Fitness",
  "Road Racing",
  "Off-Road",
  "Triathlon (Bike Split)",
];

export default function Planner({
  profile,
  setProfile,
  library,
  intervalsApiKey,
  onPullIntervals,
  importedFtp,
  syncMessage,
  pullingIcu,
  onLaunchRampTest,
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

  const wkg = (ftp / Math.max(35, weightKg)).toFixed(2);
  const selectedDisc = DISCIPLINES.find((d) => d.id === disciplineId);

  return (
    <div className="space-y-5">
      {/* 1. POWER & ATHLETE SETTINGS */}
      <section className="glass-1 rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-emerald-300">
              1. Power Setting &amp; Rider Profile
            </h2>
          </div>
          <span className="text-xs font-bold text-slate-300 tabular">
            {ftp} W • {wkg} W/kg
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {[
            ["manual", "Manual FTP Input", "Use your known FTP & HR"],
            ["intervals", "Intervals.icu Pull", "Import FTP, weight & LTHR"],
            ["ramp", "Start with Ramp Test", "Schedule Day-1 Ramp Test"],
          ].map(([id, title, sub]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPowerSource(id)}
              className={`rounded-2xl p-3 text-left border transition ${
                powerSource === id
                  ? "bg-emerald-400/15 border-emerald-400 text-white"
                  : "bg-black/30 border-white/10 text-slate-300 hover:bg-white/5"
              }`}
            >
              <div className="text-xs font-extrabold">{title}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{sub}</div>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="grid gap-1">
            FTP (W)
            <input
              type="number"
              min={50}
              max={600}
              value={ftp}
              onChange={(e) => setFtp(+e.target.value)}
              className="field w-24"
            />
          </label>
          <label className="grid gap-1">
            Weight (kg)
            <input
              type="number"
              min={35}
              max={200}
              step={0.1}
              value={weightKg}
              onChange={(e) => setWeightKg(+e.target.value)}
              className="field w-24"
            />
          </label>
          <label className="grid gap-1">
            LTHR (bpm)
            <input
              type="number"
              min={100}
              max={220}
              value={lthr}
              onChange={(e) => setLthr(+e.target.value)}
              className="field w-24"
            />
          </label>
          <label className="grid gap-1">
            Experience
            <select
              value={experience}
              onChange={(e) => setExperience(e.target.value)}
              className="field"
            >
              <option value="beginner">Beginner / Returning</option>
              <option value="intermediate">Intermediate</option>
              <option value="experienced">Experienced / Racer</option>
            </select>
          </label>
          <label className="flex items-center gap-2 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={mastersMode}
              onChange={(e) => setMastersMode(e.target.checked)}
            />
            <span>Masters / 2:1 Recovery (Max 2 intense days/wk)</span>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {powerSource === "intervals" && (
            <button
              type="button"
              onClick={handleIntervalsPull}
              disabled={pullingIcu}
              className="action text-cyan-300 flex items-center gap-1.5"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${pullingIcu ? "animate-spin" : ""}`}
              />
              {pullingIcu
                ? "Pulling from Intervals.icu…"
                : "Pull FTP & HR from Intervals.icu"}
            </button>
          )}
          <button
            type="button"
            disabled={!validFtp || pullingIcu}
            onClick={() => onLaunchRampTest(createRampTestWorkout(ftp), ftp)}
            className="action text-amber-300 flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" /> Launch Ramp Test Now
          </button>
          {powerSource === "intervals" &&
            importedFtp &&
            importedFtp !== ftp && (
              <button
                className="action text-emerald-300"
                onClick={() => setFtp(importedFtp)}
              >
                Use {importedFtp} W for this plan
              </button>
            )}
        </div>
        {powerSource === "intervals" && syncMessage && (
          <p role="status" className="text-xs text-slate-300">
            {syncMessage}
          </p>
        )}
        <p className="text-xs text-slate-300">
          {validFtp
            ? ftp !== profile.ftp
              ? `Applying this plan will change your profile FTP from ${profile.ftp} to ${ftp} W.`
              : "Your FTP stays unchanged unless you choose a new value."
            : "Enter an FTP between 50 and 600 W."}
        </p>
      </section>

      {/* 2. RIDING DISCIPLINE & BASE APPROACH */}
      <section className="glass-1 rounded-3xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4 text-orange-400" />
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-orange-300">
            2. Type of Riding &amp; Training Style
          </h2>
        </div>

        <div className="grid md:grid-cols-2 gap-4 text-xs">
          <label className="grid gap-1.5">
            <span className="font-bold text-slate-300">
              Goal Discipline (Base → Build → Specialty)
            </span>
            <select
              value={disciplineId}
              onChange={(e) => setDisciplineId(e.target.value)}
              className="field"
            >
              {GROUPS.map((grp) => (
                <optgroup key={grp} label={grp}>
                  {DISCIPLINES.filter((d) => d.group === grp).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {selectedDisc && (
              <span className="text-slate-400">{selectedDisc.desc}</span>
            )}
          </label>

          <label className="grid gap-1.5">
            <span className="font-bold text-slate-300">
              Base Phase Philosophy
            </span>
            <select
              value={baseStyle}
              onChange={(e) => setBaseStyle(e.target.value)}
              className="field"
            >
              {BASE_STYLES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <span className="text-slate-400">
              {BASE_STYLES.find((b) => b.id === baseStyle)?.desc}
            </span>
          </label>
        </div>
      </section>

      {/* 3. WEEKLY VOLUME, OVERALL TIME & CALENDAR PLACEMENT */}
      <section className="glass-1 rounded-3xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-cyan-300">
            3. Volume, Timeline &amp; Weekly Schedule
          </h2>
        </div>

        <div className="grid md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <div className="flex justify-between font-bold">
              <span>Available Time Per Week</span>
              <span className="text-emerald-300 tabular">
                {weeklyHours} hrs/wk
              </span>
            </div>
            <input
              type="range"
              aria-label="Weekly training hours"
              min={2}
              max={16}
              step={0.5}
              value={weeklyHours}
              onChange={(e) => setWeeklyHours(+e.target.value)}
              className="w-full accent-emerald-400"
            />
            <div className="flex gap-1.5 flex-wrap">
              {[
                ["Low (3.5h)", 3.5],
                ["Mid (6h)", 6],
                ["High (9h)", 9],
                ["Endurance (12h)", 12],
              ].map(([lbl, hrs]) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => setWeeklyHours(hrs)}
                  className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                    weeklyHours === hrs
                      ? "bg-emerald-400 text-[#090B10] border-emerald-300"
                      : "bg-white/5 border-white/10 text-slate-300"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLengthMode("weeks")}
                className={`px-3 py-1 rounded-lg font-bold ${
                  lengthMode === "weeks"
                    ? "bg-emerald-400 text-[#090B10]"
                    : "bg-white/5 text-slate-300"
                }`}
              >
                Total Weeks
              </button>
              <button
                type="button"
                onClick={() => setLengthMode("event")}
                className={`px-3 py-1 rounded-lg font-bold ${
                  lengthMode === "event"
                    ? "bg-emerald-400 text-[#090B10]"
                    : "bg-white/5 text-slate-300"
                }`}
              >
                Target Event Date
              </button>
            </div>
            {lengthMode === "weeks" ? (
              <div className="space-y-1">
                <div className="flex justify-between font-bold">
                  <span>Overall Plan Length</span>
                  <span className="text-cyan-300 tabular">
                    {totalWeeks} weeks
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Overall plan length in weeks"
                  min={4}
                  max={28}
                  step={1}
                  value={totalWeeks}
                  onChange={(e) => setTotalWeeks(+e.target.value)}
                  className="w-full accent-cyan-400"
                />
              </div>
            ) : (
              <label className="grid gap-1">
                <span className="font-bold">Event / Peak Date</span>
                <input
                  type="date"
                  min={minEvent}
                  max={maxEvent}
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="field w-48"
                />
              </label>
            )}
          </div>
        </div>

        {/* Exact Calendar Placement Controls */}
        <div className="grid md:grid-cols-3 gap-4 pt-2 border-t border-white/10 text-xs">
          <label className="grid gap-1.5">
            <span className="font-bold text-slate-300">Plan Starting Date</span>
            <input
              type="date"
              aria-label="Plan starting date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="field"
            />
          </label>

          <label className="grid gap-1.5">
            <span className="font-bold text-slate-300">
              First Workout of the Week
            </span>
            <select
              aria-label="First workout of the week"
              value={firstWorkoutDay}
              onChange={(e) => setFirstWorkoutDay(+e.target.value)}
              className="field"
            >
              {DAY_NAMES.map((name, idx) => (
                <option key={name} value={idx}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1.5">
            <span className="font-bold text-slate-300 block">
              Best Days for Long Rides
            </span>
            <div className="flex gap-1 flex-wrap">
              {DAY_NAMES.map((name, idx) => {
                const active = longRideDays.includes(idx);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      toggleDay(
                        longRideDays,
                        setLongRideDays,
                        idx,
                        restDays,
                        setRestDays,
                      )
                    }
                    className={`px-2 py-1 rounded-lg font-bold border ${
                      active
                        ? "bg-cyan-400 text-[#090B10] border-cyan-300"
                        : "bg-white/5 border-white/10 text-slate-300"
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1.5">
            <span className="font-bold text-slate-400 block">
              Dedicated Rest Days (Optional)
            </span>
            <div className="flex gap-1 flex-wrap">
              {DAY_NAMES.map((name, idx) => {
                const active = restDays.includes(idx);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      toggleDay(
                        restDays,
                        setRestDays,
                        idx,
                        longRideDays,
                        setLongRideDays,
                      )
                    }
                    className={`px-2 py-1 rounded-lg font-bold border ${
                      active
                        ? "bg-rose-400/25 text-rose-200 border-rose-400/60"
                        : "bg-white/5 border-white/10 text-slate-400"
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-slate-300">
            <input
              type="checkbox"
              checked={replaceFuture}
              onChange={(e) => setReplaceFuture(e.target.checked)}
            />
            Replace existing workouts on dates with a new workout
          </label>
        </div>
      </section>

      {/* 4. LIVE PLAN PREVIEW & APPLY TO CALENDAR */}
      <section className="glass-1 rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Plan Preview •{" "}
              {preview.config.disciplineName}
            </div>
            <div className="text-xs text-slate-300 mt-1 tabular">
              {preview.config.totalWeeks} weeks • {preview.config.mesocycle} •{" "}
              {preview.config.distribution} • Base {preview.phases.base}w /
              Build {preview.phases.build}w / Specialty{" "}
              {preview.phases.specialty}w / Taper {preview.phases.taper}w
            </div>
          </div>
          <button
            type="button"
            disabled={!validFtp || !!error || pullingIcu}
            onClick={handleApply}
            className="px-5 py-3 rounded-2xl bg-emerald-400 text-[#090B10] font-extrabold text-sm flex items-center gap-2 hover:brightness-110 transition"
          >
            <CheckCircle2 className="w-4 h-4" /> Apply Plan to Calendar
          </button>
        </div>

        {error && <p role="alert">{error}</p>}
        {/* Phase Allocation Bar */}
        <div className="h-3 rounded-full bg-white/10 overflow-hidden flex text-[9px] font-extrabold">
          {[
            ["Base", preview.phases.base, "#3B82F6"],
            ["Build", preview.phases.build, "#F59E0B"],
            ["Specialty", preview.phases.specialty, "#EF4444"],
            ["Taper", preview.phases.taper, "#10B981"],
          ]
            .filter(([, count]) => count > 0)
            .map(([lbl, count, color]) => (
              <div
                key={lbl}
                style={{
                  width: `${(count / preview.config.totalWeeks) * 100}%`,
                  background: color,
                }}
                className="flex items-center justify-center text-[#090B10]"
                title={`${lbl}: ${count} weeks`}
              >
                {lbl} ({count}w)
              </div>
            ))}
        </div>

        {/* Week-by-Week Preview */}
        <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
          {preview.weeks.map((wk) => (
            <div
              key={wk.week}
              className="rounded-2xl bg-black/35 border border-white/10 p-3 space-y-2"
            >
              <div className="flex flex-wrap justify-between items-center text-xs tabular">
                <div className="font-extrabold">
                  Week {wk.week} •{" "}
                  <span className="text-emerald-300">{wk.phase}</span>{" "}
                  <span className="text-slate-400">({wk.weekRole})</span>
                </div>
                <div className="text-slate-400">
                  {(wk.totalMin / 60).toFixed(1)} hrs • {wk.totalTss} TSS
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-7 gap-1.5 text-[11px]">
                {wk.days.map((d) => (
                  <div
                    key={d.date}
                    className="rounded-xl bg-white/[0.03] border border-white/10 p-2 space-y-0.5"
                  >
                    <div className="text-[10px] font-bold text-slate-400">
                      {d.dayName} • {d.date.slice(5)}
                    </div>
                    {d.workout ? (
                      <>
                        <div
                          className="font-extrabold truncate"
                          style={{
                            color: ZONES[d.workout.zone]?.color || "#fff",
                          }}
                          title={d.workout.name}
                        >
                          {d.workout.name}
                        </div>
                        <div className="text-[10px] text-slate-400 tabular">
                          {d.slot} • {d.workout.durationMin}m
                        </div>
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
    </div>
  );
}
