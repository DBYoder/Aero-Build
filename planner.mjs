import { dayKey, workout as buildWorkout } from "./training.mjs";

// ============================================================================
// 1. DISCIPLINE & PHASE CATALOG (Aligned with Training Plans.docx)
// ============================================================================
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const BASE_STYLES = [
  {
    id: "general",
    name: "General Base",
    desc: "Engaging mix of Sweet Spot, Endurance, and light intensity (best for time-crunched riders).",
    blocksOf4: 3,
  },
  {
    id: "traditional",
    name: "Traditional Base",
    desc: "Longer, steady aerobic endurance blocks that gradually introduce intensity.",
    blocksOf4: 3,
  },
  {
    id: "polarized",
    name: "Polarized Base",
    desc: "80/20 to 95/5 split: mostly Z2 below LT1 paired with crisp VO2/threshold work.",
    blocksOf4: 3,
  },
];

export const DISCIPLINES = [
  {
    id: "general_fitness",
    group: "General Fitness",
    name: "General Fitness & FTP Growth",
    build: "general_build",
    specialty: "rolling_road",
    keyZonesBuild: ["vo2", "threshold", "sweet"],
    keyZonesSpec: ["threshold", "vo2", "sweet"],
    desc: "Balanced all-around aerobic power and FTP progression.",
  },
  // Road Racing
  {
    id: "climbing_road",
    group: "Road Racing",
    name: "Climbing Road Race",
    build: "sustained_build",
    specialty: "climbing_road",
    keyZonesBuild: ["threshold", "sweet", "vo2"],
    keyZonesSpec: ["threshold", "vo2", "sweet"],
    desc: "Sustained near-threshold climbing power plus late-race surges.",
  },
  {
    id: "criterium",
    group: "Road Racing",
    name: "Criterium",
    build: "short_power_build",
    specialty: "criterium",
    keyZonesBuild: ["vo2", "anaerobic", "threshold"],
    keyZonesSpec: ["anaerobic", "vo2", "sprint"],
    desc: "Repeated above-threshold corner surges and finishing sprint repeatability.",
  },
  {
    id: "gran_fondo",
    group: "Road Racing",
    name: "Gran Fondo / Gravel",
    build: "sustained_build",
    specialty: "gran_fondo",
    keyZonesBuild: ["sweet", "threshold", "tempo"],
    keyZonesSpec: ["sweet", "threshold", "vo2"],
    desc: "Muscular endurance and aerobic efficiency for multi-hour rides and gravel.",
  },
  {
    id: "rolling_road",
    group: "Road Racing",
    name: "Rolling Road Race",
    build: "general_build",
    specialty: "rolling_road",
    keyZonesBuild: ["vo2", "threshold", "sweet"],
    keyZonesSpec: ["vo2", "anaerobic", "threshold"],
    desc: "Variable terrain fitness combining punchy climb attacks with steady endurance.",
  },
  {
    id: "time_trial",
    group: "Road Racing",
    name: "Time Trial",
    build: "sustained_build",
    specialty: "time_trial",
    keyZonesBuild: ["threshold", "sweet", "tempo"],
    keyZonesSpec: ["threshold", "sweet", "threshold"],
    desc: "Unrelenting sustained power at and near FTP with aero pacing durability.",
  },
  // Off-Road
  {
    id: "xc_marathon",
    group: "Off-Road",
    name: "Cross Country Marathon",
    build: "sustained_build",
    specialty: "xc_marathon",
    keyZonesBuild: ["sweet", "threshold", "vo2"],
    keyZonesSpec: ["sweet", "vo2", "threshold"],
    desc: "3+ hour off-road aerobic stamina plus punchy climb power.",
  },
  {
    id: "xc_olympic",
    group: "Off-Road",
    name: "Cross Country Olympic (XCO)",
    build: "short_power_build",
    specialty: "xc_olympic",
    keyZonesBuild: ["vo2", "anaerobic", "sweet"],
    keyZonesSpec: ["anaerobic", "vo2", "sweet"],
    desc: "Unrelenting mix of anaerobic surges, VO2 max climbs, and Sweet Spot.",
  },
  {
    id: "cyclocross",
    group: "Off-Road",
    name: "Cyclocross",
    build: "short_power_build",
    specialty: "cyclocross",
    keyZonesBuild: ["vo2", "anaerobic", "threshold"],
    keyZonesSpec: ["anaerobic", "sprint", "vo2"],
    desc: "High-cadence repeatability, start surges, and rapid recovery.",
  },
  {
    id: "gravity",
    group: "Off-Road",
    name: "Gravity / Enduro",
    build: "short_power_build",
    specialty: "gravity",
    keyZonesBuild: ["anaerobic", "sprint", "vo2"],
    keyZonesSpec: ["sprint", "anaerobic", "vo2"],
    desc: "Repeated sprint power and anaerobic stage capacity.",
  },
  {
    id: "short_track_xc",
    group: "Off-Road",
    name: "Short Track Cross-Country (XCC)",
    build: "short_power_build",
    specialty: "short_track_xc",
    keyZonesBuild: ["vo2", "anaerobic", "threshold"],
    keyZonesSpec: ["vo2", "anaerobic", "sprint"],
    desc: "Short, fast, high-intensity repeatability from start to finish.",
  },
  // Triathlon (Bike Split)
  {
    id: "tri_sprint",
    group: "Triathlon (Bike Split)",
    name: "Sprint Triathlon (Bike)",
    build: "general_build",
    specialty: "tri_sprint",
    keyZonesBuild: ["threshold", "vo2", "sweet"],
    keyZonesSpec: ["threshold", "vo2", "tempo"],
    desc: "High-intensity bike leg prep leaving legs ready for brick runs.",
  },
  {
    id: "tri_olympic",
    group: "Triathlon (Bike Split)",
    name: "Olympic Triathlon (Bike)",
    build: "sustained_build",
    specialty: "tri_olympic",
    keyZonesBuild: ["sweet", "threshold", "tempo"],
    keyZonesSpec: ["threshold", "sweet", "tempo"],
    desc: "Sustained aerobic bike power balanced with multisport recovery.",
  },
  {
    id: "tri_half",
    group: "Triathlon (Bike Split)",
    name: "Half Distance Triathlon (70.3 Bike)",
    build: "sustained_build",
    specialty: "tri_half",
    keyZonesBuild: ["tempo", "sweet", "threshold"],
    keyZonesSpec: ["tempo", "sweet", "endurance"],
    desc: "Resilient tempo/Sweet Spot durability for a fast 56-mile aero split.",
  },
  {
    id: "tri_full",
    group: "Triathlon (Bike Split)",
    name: "Full Distance Triathlon (140.6 Bike)",
    build: "sustained_build",
    specialty: "tri_full",
    keyZonesBuild: ["endurance", "tempo", "sweet"],
    keyZonesSpec: ["tempo", "endurance", "sweet"],
    desc: "Deep aerobic endurance and glycogen-sparing pacing for 112 miles.",
  },
];

// ============================================================================
// 2. IN-APP RAMP TEST GENERATOR & MAP CALCULATOR
// ============================================================================
export function createRampTestWorkout(estimatedFtp = 200) {
  const steps = [
    { name: "Warmup Spin", durationSec: 300, pctFtp: 46, cadenceTarget: "85-95" },
    ...Array.from({ length: 28 }, (_, i) => ({
      name: `Step ${i + 1} (${52 + i * 6}% FTP)`,
      durationSec: 60,
      pctFtp: 52 + i * 6,
      cadenceTarget: "85-95",
    })),
    { name: "Cooldown Spin", durationSec: 300, pctFtp: 42, cadenceTarget: "80-90" },
  ];
  return {
    ...buildWorkout({
      id: "aero-ramp-test",
      name: "Aero Ramp Test",
      source: "Aero",
      level: 5.0,
      tags: ["Aero", "Ramp Test", "FTP"],
      description:
        "5-min warmup at 46%, then +6% every minute until you cannot hold cadence. Hold End when finished to calculate FTP (75% of peak 1-min MAP).",
      intervals: steps,
    }),
    isRampTest: true,
    estimatedFtp,
  };
}

export function calculateRampTestResult(samples, ftpToMapRatio = 0.75) {
  if (!samples || samples.length < 60) return null;
  const startIdx = samples.length >= 360 ? 300 : 0;
  const watts = samples.slice(startIdx).map((s) => Number(s[1]) || 0);
  if (watts.length < 60) return null;

  let windowSum = 0;
  let best60Sum = 0;
  let measured = 0;
  for (let i = 0; i < watts.length; i++) {
    windowSum += watts[i];
    const power = samples[startIdx + i][1];
    measured = Number.isFinite(power) && power >= 0 ? measured + 1 : 0;
    if (i >= 60) windowSum -= watts[i - 60];
    if (measured >= 60 && windowSum > best60Sum) best60Sum = windowSum;
  }
  const mapWatts = Math.round(best60Sum / 60);
  const ratio = Math.max(0.68, Math.min(0.8, Number(ftpToMapRatio) || 0.75));
  const calculatedFtp = Math.max(50, Math.min(600, Math.round(mapWatts * ratio)));
  const hrs = samples.map((s) => s[2]).filter((h) => h != null && h > 40);
  const peakHr = hrs.length ? Math.max(...hrs) : null;
  const completedSteps = Math.max(0, Math.floor((samples.length - 300) / 60));

  return {
    mapWatts,
    ratio,
    calculatedFtp,
    peakHr,
    completedSteps,
    sufficientData: samples.length >= 420 && mapWatts > 0,
  };
}

// ============================================================================
// 3. W/KG COHORT STARTING PROGRESSION LEVELS
// ============================================================================
export function defaultProgressionLevels(ftp = 200, weightKg = 75, experience = "intermediate") {
  const wkg = ftp / Math.max(35, weightKg);
  if (experience === "beginner" || wkg < 2.3) {
    return { endurance: 2.2, tempo: 1.8, sweet: 1.6, threshold: 1.5, vo2: 1.2, anaerobic: 1.0, sprint: 1.2 };
  }
  if (experience === "experienced" || wkg >= 3.6) {
    return { endurance: 5.0, tempo: 4.5, sweet: 4.5, threshold: 4.0, vo2: 3.5, anaerobic: 3.2, sprint: 3.5 };
  }
  return { endurance: 3.5, tempo: 3.0, sweet: 3.0, threshold: 2.6, vo2: 2.4, anaerobic: 2.2, sprint: 2.4 };
}

// ============================================================================
// 4. OFFLINE NORMALIZED LOAD (CTL / ATL / RATIO) & TRAFFIC LIGHT READINESS
// ============================================================================
export function addDaysStr(isoDate, deltaDays) {
  const d = new Date(isoDate + "T12:00:00");
  d.setDate(d.getDate() + deltaDays);
  return dayKey(0, d.getTime());
}

export function computeLocalLoadState(logs = [], activities = [], todayStr = dayKey(), wellness = null) {
  const tssByDay = new Map();
  for (const l of logs) {
    if (!l.dateLabel || l.tss == null) continue;
    tssByDay.set(l.dateLabel, (tssByDay.get(l.dateLabel) || 0) + Number(l.tss));
  }
  for (const a of activities) {
    if (!a.day || a.tss == null) continue;
    const duplicate = logs.some(
      (l) => l.dateLabel === a.day && Math.abs((l.tss || 0) - Number(a.tss)) <= 8,
    );
    if (!duplicate) {
      tssByDay.set(a.day, (tssByDay.get(a.day) || 0) + Number(a.tss));
    }
  }

  // Normalized EWMA (alpha = 1 - exp(-1/tau)) so steady-state ATL / CTL == 1.0
  const aCtl = 1 - Math.exp(-1 / 42);
  const aAtl = 1 - Math.exp(-1 / 7);
  let ctl = 0;
  let atl = 0;
  let ctl7Ago = 0;
  for (let offset = -89; offset <= 0; offset++) {
    const dk = addDaysStr(todayStr, offset);
    const load = tssByDay.get(dk) || 0;
    ctl = ctl * (1 - aCtl) + load * aCtl;
    atl = atl * (1 - aAtl) + load * aAtl;
    if (offset === -7) ctl7Ago = ctl;
  }

  const hasIcuToday = wellness?.day === todayStr && wellness.ctl != null && wellness.atl != null;
  const effCtl = hasIcuToday ? Number(wellness.ctl) : ctl;
  const effAtl = hasIcuToday ? Number(wellness.atl) : atl;
  const hasLoad = hasIcuToday || effCtl > 0.1 || effAtl > 0.1;
  const tsb = Math.round(effCtl - effAtl);
  const loadRatio = hasLoad ? +(effAtl / Math.max(effCtl, 15.0)).toFixed(2) : 1.0;
  const localRamp = hasLoad ? +(ctl - ctl7Ago).toFixed(1) : "—";

  return {
    source: hasIcuToday ? "Intervals.icu" : "Local",
    ctl: hasLoad ? Math.round(effCtl) : "—",
    atl: hasLoad ? Math.round(effAtl) : "—",
    tsb: hasLoad ? tsb : "—",
    loadRatio,
    sleepHrs: wellness?.day === todayStr && wellness.sleepSecs ? +(wellness.sleepSecs / 3600).toFixed(1) : "—",
    hrv: wellness?.day === todayStr && wellness.hrv != null ? Math.round(wellness.hrv) : "—",
    rhr: wellness?.day === todayStr && wellness.restingHR != null ? Math.round(wellness.restingHR) : "—",
    rampRate: wellness?.day === todayStr && wellness.rampRate != null ? wellness.rampRate : localRamp,
  };
}

/** The answers to the question before a ride that mean a rider needs rest. */
export const isTired = (feeling) => feeling === "tired" || feeling === "exhausted";

export function evaluateReadiness(loadState, recentLogs = [], tiredFlag = false) {
  const drivers = [];
  const brief = []; // The same reasons for a small screen.
  let risk = 0;

  if (typeof loadState.loadRatio === "number" && loadState.loadRatio > 1.25) {
    const delta = (loadState.loadRatio - 1.25) * 3.5;
    risk += delta;
    drivers.push(`Acute load is ${loadState.loadRatio.toFixed(2)}× chronic baseline`);
    brief.push("High recent load");
  }
  if (typeof loadState.tsb === "number" && loadState.tsb <= -15) {
    risk += 0.9;
    drivers.push(`Form (TSB ${loadState.tsb}) indicates accumulated fatigue`);
    brief.push("Low form");
  }
  if (typeof loadState.sleepHrs === "number" && loadState.sleepHrs < 6) {
    risk += 1.2;
    drivers.push(`Recorded sleep (${loadState.sleepHrs}h) is under 6 hours`);
    brief.push("Short sleep");
  }
  const now = Date.now();
  const hard36h = recentLogs.some(
    (l) => now >= l.start && now - l.start < 36 * 3600e3 && (l.rpe >= 8 || l.ifVal >= 0.9),
  );
  if (hard36h) {
    risk += 0.85;
    drivers.push("Hard session (RPE ≥ 8 or IF ≥ 0.90) logged in the last 36 hours");
    brief.push("Recent hard ride");
  }
  const illnessTag = recentLogs.some(
    (l) =>
      now - l.start < 48 * 3600e3 &&
      (l.failureCauseCode === "illness" || l.failureCauseCode === "sleep"),
  );
  if (illnessTag) {
    risk += 1.6;
    drivers.push("Recent workout flagged illness or poor sleep");
    brief.push("Recent illness or poor sleep");
  }
  if (tiredFlag) {
    risk += 1.1;
    drivers.push("You felt tired before a ride today");
    brief.push("You feel tired");
  }

  const state = risk >= 1.9 ? "RED" : risk >= 0.85 ? "YELLOW" : "GREEN";
  const recommendation =
    state === "RED"
      ? "Rest or take an easy 30m Z1 spin today."
      : state === "YELLOW"
        ? "Avoid high intensity — swap today's key session for Z2 Endurance."
        : "Cleared for scheduled intensity.";

  return {
    state,
    riskScore: +risk.toFixed(2),
    brief: brief[0] || "",
    drivers: drivers.length
      ? drivers
      : ["Load ratio and recovery markers are within productive green thresholds"],
    recommendation,
  };
}

// ============================================================================
// 5. PERIODIZED TRAINING PLAN GENERATOR
// ============================================================================
function allocatePhases(totalWeeks, disciplineId) {
  if (disciplineId === "general_fitness") {
    const base = Math.max(4, Math.round(totalWeeks * 0.55));
    const build = Math.max(0, totalWeeks - base);
    return { base, build, specialty: 0, taper: 0 };
  }
  if (totalWeeks <= 6) {
    const taper = totalWeeks >= 4 ? 1 : 0;
    const build = Math.max(2, totalWeeks - taper);
    return { base: 0, build, specialty: 0, taper };
  }
  if (totalWeeks <= 11) {
    const taper = 1;
    const base = Math.max(3, Math.floor((totalWeeks - taper) * 0.45));
    const build = Math.max(3, totalWeeks - taper - base);
    return { base, build, specialty: 0, taper };
  }
  const taper = totalWeeks >= 16 ? 2 : 1;
  const rem = totalWeeks - taper;
  const specialty = Math.min(6, Math.max(3, Math.round(rem * 0.28)));
  const build = Math.min(8, Math.max(4, Math.round(rem * 0.35)));
  const base = Math.max(4, rem - build - specialty);
  return { base, build, specialty, taper };
}

function workoutMatchesCategory(w, cat) {
  if (w.isRampTest || /\b(?:ftp|ramp) test\b/i.test(w.name)) return false;
  if (cat === "recovery") return w.zone === 1;
  if (cat === "endurance") return w.zone === 2 && w.peak <= 78;
  if (cat === "tempo") return w.zone === 3 && !w.isSweetSpot;
  if (cat === "sweet") return w.isSweetSpot || (w.zone === 3 && w.peak >= 85 && w.peak <= 105);
  if (cat === "threshold") return w.zone === 4;
  if (cat === "vo2") return w.zone === 5;
  if (cat === "anaerobic") return w.zone === 6 || (w.zone === 5 && w.peak >= 120);
  if (cat === "sprint") return w.zone === 7 || w.zone === 6;
  return true;
}

function pickWorkout(library, category, targetMin, targetLevel, recentIds) {
  const maxMin = targetMin + 12;
  const minMin = Math.max(25, targetMin - 25);
  const fallbacks = {
    sprint: ["sprint", "anaerobic", "vo2"],
    anaerobic: ["anaerobic", "vo2", "threshold"],
    vo2: ["vo2", "anaerobic", "threshold"],
    threshold: ["threshold", "sweet", "tempo"],
    sweet: ["sweet", "tempo", "threshold"],
    tempo: ["tempo", "sweet", "endurance"],
    endurance: ["endurance", "recovery"],
    recovery: ["recovery", "endurance"],
  }[category] || [category, "endurance"];

  for (const cat of new Set([...fallbacks, "endurance", "recovery"])) {
    let pool = library.filter(
      (w) => workoutMatchesCategory(w, cat) && w.durationMin <= maxMin && w.durationMin >= minMin,
    );
    if (!pool.length) {
      pool = library.filter((w) => workoutMatchesCategory(w, cat) && w.durationMin <= maxMin + 20);
    }
    if (!pool.length) {
      pool = library.filter((w) => workoutMatchesCategory(w, cat));
    }
    if (!pool.length) continue;

    pool.sort((a, b) => {
      const repA = recentIds.includes(a.id) ? 4.0 : 0;
      const repB = recentIds.includes(b.id) ? 4.0 : 0;
      const durErrA = Math.abs(a.durationMin - targetMin) / 15;
      const durErrB = Math.abs(b.durationMin - targetMin) / 15;
      const lvlErrA = Math.abs((a.level || 3.5) - targetLevel) * 1.1;
      const lvlErrB = Math.abs((b.level || 3.5) - targetLevel) * 1.1;
      return repA + durErrA + lvlErrA - (repB + durErrB + lvlErrB);
    });
    return pool[0];
  }
  return null;
}

export function generateTrainingPlan(config, library, progressionLevels = null) {
  const {
    startDate = dayKey(),
    firstWorkoutDay = 2, // 0=Sun..6=Sat
    longRideDays = [6, 0],
    restDays = [],
    weeklyHours = 6,
    totalWeeks: rawWeeks = 12,
    eventDate = "",
    disciplineId = "general_fitness",
    baseStyle = "general",
    experience = "intermediate",
    mastersMode = false,
    includeRampTest = false,
    ftp = 200,
    weightKg = 75,
  } = config;

  let totalWeeks = Math.max(4, Math.min(28, Math.round(Number(rawWeeks) || 12)));
  if (eventDate && eventDate > startDate) {
    const diffDays = Math.round(
      (new Date(eventDate + "T12:00:00") - new Date(startDate + "T12:00:00")) / 86400e3,
    );
    totalWeeks = Math.max(4, Math.min(28, Math.ceil(diffDays / 7)));
  }

  const discipline = DISCIPLINES.find((d) => d.id === disciplineId) || DISCIPLINES[0];
  const levels = progressionLevels || defaultProgressionLevels(ftp, weightKg, experience);
  const phases = allocatePhases(totalWeeks, discipline.id);
  const isMastersOrBeginner = mastersMode || experience === "beginner";
  const cycleLen = isMastersOrBeginner ? 3 : 4; // 2:1 vs 3:1
  const isPolarized = baseStyle === "polarized" || weeklyHours >= 9.5;

  const desiredRides =
    weeklyHours <= 3.5 ? 3 : weeklyHours <= 6.5 ? 4 : weeklyHours <= 9.5 ? 5 : 6;
  const restSet = new Set(restDays);
  const longSet = new Set((longRideDays.length ? longRideDays : [6]).filter((d) => !restSet.has(d)));

  // Order the 7 weekdays anchored on firstWorkoutDay
  const weekOrder = Array.from({ length: 7 }, (_, i) => (firstWorkoutDay + i) % 7);
  const openDays = weekOrder.filter((d) => !restSet.has(d));
  const rideCount = Math.min(openDays.length || 1, desiredRides);

  const firstOffset = (openDays[0] - new Date(startDate + "T12:00:00").getDay() + 7) % 7;
  const chosenDays = [];
  if (openDays.length) chosenDays.push(openDays[0]);
  for (const d of weekOrder) {
    if (longSet.has(d) && !chosenDays.includes(d) && chosenDays.length < rideCount) {
      chosenDays.push(d);
    }
  }
  const spacingPref = [2, 4, 3, 5, 1, 6];
  for (const offset of spacingPref) {
    if (chosenDays.length >= rideCount) break;
    const d = (firstWorkoutDay + offset) % 7;
    if (openDays.includes(d) && !chosenDays.includes(d)) chosenDays.push(d);
  }
  const chosenSet = new Set(chosenDays);

  const maxKeySessions = isMastersOrBeginner || weeklyHours <= 4 ? 2 : 3;
  const totalMinBudget = Math.round(weeklyHours * 60);
  const longSlots = weekOrder.filter((d) => chosenSet.has(d) && longSet.has(d));
  const primaryLongDay = longSlots[0] ?? chosenDays[chosenDays.length - 1];

  const slotRoles = new Map();
  let keyCount = 0;
  const keyDays = [];
  const isAdjacentToKey = (d) =>
    keyDays.some((k) => {
      const diff = (d - k + 7) % 7;
      return diff === 1 || diff === 6;
    });

  if (chosenSet.has(firstWorkoutDay) && (firstWorkoutDay !== primaryLongDay || chosenDays.length <= 2)) {
    slotRoles.set(firstWorkoutDay, "KEY_1");
    keyDays.push(firstWorkoutDay);
    keyCount = 1;
  }
  for (const d of longSlots) {
    if (!slotRoles.has(d)) slotRoles.set(d, "LONG");
  }
  for (const d of weekOrder) {
    if (!chosenSet.has(d) || slotRoles.has(d)) continue;
    if (keyCount < maxKeySessions && !isAdjacentToKey(d)) {
      keyCount++;
      slotRoles.set(d, `KEY_${keyCount}`);
      keyDays.push(d);
    } else {
      slotRoles.set(d, "ENDURANCE");
    }
  }
  if (keyCount < 2) {
    for (const d of weekOrder) {
      if (chosenSet.has(d) && slotRoles.get(d) === "LONG" && d !== primaryLongDay && !isAdjacentToKey(d)) {
        keyCount++;
        slotRoles.set(d, `KEY_${keyCount}`);
        keyDays.push(d);
        break;
      }
    }
  }

  // Allocate target minutes per slot (Long Ride days get 1.55x share)
  const slotWeights = {};
  let weightSum = 0;
  for (const d of chosenDays) {
    const role = slotRoles.get(d) || "ENDURANCE";
    const w = role === "LONG" ? 1.55 : role.startsWith("KEY_") ? 1.0 : 0.9;
    slotWeights[d] = w;
    weightSum += w;
  }
  const slotMinutes = {};
  for (const d of chosenDays) {
    const raw = (totalMinBudget * slotWeights[d]) / (weightSum || 1);
    slotMinutes[d] = Math.max(30, Math.min(180, Math.round(raw / 15) * 15));
  }

  const weeks = [];
  const planMap = {};
  const dayMeta = {};
  const recentIds = [];
  const rampWorkout = createRampTestWorkout(ftp);
  let rampScheduled = false;
  let prevDayWasKey = false;

  for (let wk = 0; wk < totalWeeks; wk++) {
    let phase = "Base";
    if (wk < phases.base) phase = "Base";
    else if (wk < phases.base + phases.build) phase = "Build";
    else if (wk < phases.base + phases.build + phases.specialty) phase = "Specialty";
    else phase = "Taper";

    const isDeload = phase !== "Taper" && (wk + 1) % cycleLen === 0;
    const weekRole = phase === "Taper" ? "Taper" : isDeload ? "Deload" : "Build";
    const progStep = weekRole === "Deload" ? -0.5 : Math.min(2.2, wk * 0.25);

    let keyFocus;
    if (phase === "Base") {
      keyFocus =
        baseStyle === "traditional"
          ? ["tempo", "endurance", "sweet"]
          : isPolarized
            ? ["vo2", "threshold", "endurance"]
            : ["sweet", "threshold", "sweet"];
    } else if (phase === "Build") {
      keyFocus = isPolarized ? ["vo2", "threshold", "endurance"] : discipline.keyZonesBuild;
    } else if (phase === "Specialty") {
      keyFocus = discipline.keyZonesSpec;
    } else {
      keyFocus = ["threshold", "recovery", "endurance"];
    }

    let remaining = totalMinBudget;
    let hardDays = 0;
    const weekDays = [];
    for (let offset = 0; offset < 7; offset++) {
      const dk = addDaysStr(startDate, wk * 7 + offset);
      const dow = new Date(dk + "T12:00:00").getDay();
      if (!chosenSet.has(dow) || (wk === 0 && offset < firstOffset) || (eventDate && dk >= eventDate)) {
        prevDayWasKey = false;
        weekDays.push({ date: dk, dow, dayName: DAY_NAMES[dow], workout: null, slot: "Rest" });
        continue;
      }

      const role = slotRoles.get(dow) || "ENDURANCE";
      if (includeRampTest && !rampScheduled && wk === 0 && rampWorkout.durationMin <= remaining) {
        rampScheduled = true;
        hardDays++;
        remaining -= rampWorkout.durationMin;
        prevDayWasKey = true;
        planMap[dk] = rampWorkout.id;
        dayMeta[dk] = { phase, week: wk + 1, weekRole: "Assessment", slot: "Ramp Test", targetLevel: 5.0, isRampTest: true };
        weekDays.push({ date: dk, dow, dayName: DAY_NAMES[dow], workout: rampWorkout, slot: "Ramp Test" });
        continue;
      }

      let cat = "endurance";
      let dur = slotMinutes[dow] || 60;
      if (weekRole === "Deload") {
        cat = role === "KEY_1" ? "endurance" : "recovery";
        dur = Math.max(30, Math.round((dur * 0.65) / 15) * 15);
      } else if (weekRole === "Taper") {
        const isLastDays = wk === totalWeeks - 1 && offset >= 4;
        cat = isLastDays ? "recovery" : role === "KEY_1" ? keyFocus[0] : "endurance";
        dur = Math.max(30, Math.round((dur * (isLastDays ? 0.5 : 0.65)) / 15) * 15);
      } else if (role === "KEY_1") {
        cat = keyFocus[0];
      } else if (role === "KEY_2") {
        cat = keyFocus[1];
      } else if (role === "KEY_3") {
        cat = keyFocus[2];
      } else if (role === "LONG") {
        cat = "endurance";
      }

      // Hard cross-day spacing guardrail: never place two key-stress rides back to back
      const wantsKey = ["sweet", "threshold", "vo2", "anaerobic", "sprint"].includes(cat);
      if ((prevDayWasKey || hardDays >= maxKeySessions) && wantsKey) {
        cat = "endurance";
      }

      const baseLvl = levels[cat] ?? levels.endurance ?? 3.0;
      const targetLvl = +Math.max(1.0, Math.min(9.0, baseLvl + progStep)).toFixed(1);
      // Enforce limits on actual workouts, including all category fallbacks.
      const eligible = library.filter((w) =>
        !w.isTrainerTest && w.durationMin > 0 && w.durationMin <= remaining &&
        (!w.isKeyStress || (!prevDayWasKey && hardDays < maxKeySessions && weekRole !== "Deload")),
      );
      const picked = pickWorkout(eligible, cat, dur, targetLvl, recentIds.slice(-6));
      if (picked) {
        remaining -= picked.durationMin;
        if (picked.isKeyStress) hardDays++;
        if (picked.zone <= 2) cat = picked.zone === 1 ? "recovery" : "endurance";
        recentIds.push(picked.id);
        planMap[dk] = picked.id;
        prevDayWasKey = Boolean(picked.isKeyStress);
        const slotLabel =
          role === "LONG"
            ? "Long Ride"
            : role.startsWith("KEY_") && cat !== "endurance" && cat !== "recovery"
              ? `Key ${cat.toUpperCase()}`
              : cat === "recovery"
                ? "Recovery"
                : "Endurance";
        dayMeta[dk] = { phase, week: wk + 1, weekRole, slot: slotLabel, targetLevel: targetLvl };
        weekDays.push({ date: dk, dow, dayName: DAY_NAMES[dow], workout: picked, slot: slotLabel });
      } else {
        prevDayWasKey = false;
        weekDays.push({ date: dk, dow, dayName: DAY_NAMES[dow], workout: null, slot: "Rest" });
      }
    }

    const weekTss = weekDays.reduce((s, d) => s + (d.workout?.tss || 0), 0);
    const weekMin = weekDays.reduce((s, d) => s + (d.workout?.durationMin || 0), 0);
    weeks.push({
      week: wk + 1,
      phase,
      weekRole,
      totalMin: weekMin,
      totalTss: weekTss,
      days: weekDays,
    });
  }

  return {
    config: {
      ...config,
      startDate,
      totalWeeks,
      disciplineName: discipline.name,
      mesocycle: isMastersOrBeginner ? "2:1 Masters/Recovery" : "3:1 Standard",
      distribution: isPolarized ? "Polarized (80/20)" : "Pyramidal / Sweet Spot",
    },
    phases,
    weeks,
    planMap,
    dayMeta,
    createdAt: Date.now(),
  };
}

// ============================================================================
// 6. ADAPTIVE-LITE POST-RIDE PROGRESSION & 3-OF-5 INFLATED-FTP RESCUE
// ============================================================================
export function evaluatePostRideAdaptation(log, workout, profile, priorLogs = []) {
  const levels = {
    ...defaultProgressionLevels(profile.ftp, profile.weightKg, profile.experience),
    ...(profile.progressionLevels || {}),
  };
  const zoneKey = workout.isSweetSpot
    ? "sweet"
    : ["", "endurance", "endurance", "tempo", "threshold", "vo2", "anaerobic", "sprint"][
        workout.zone
      ] || "endurance";

  const prescribedSec = workout.durationSec || workout.durationMin * 60 || 1;
  const completed = log.seconds >= prescribedSec * 0.9 && !(log.ergBailoutCount > 0);
  const externalStress = ["sleep", "nutrition", "illness", "time", "hardware"].includes(
    log.failureCauseCode || "",
  );
  const rpe = Number(log.rpe) || 6;
  const biasDropped = (log.minIntensityPct ?? 100) <= 94;
  // Riding easier on a tired day is the right choice, and says nothing about FTP.
  const tired = isTired(log.feeling);

  let delta = 0;
  let note = "";
  let uncorroboratedHard = false;

  if (!completed && externalStress) {
    delta = 0;
    note = `Zone level frozen (${log.failureCauseCode} noted) — FTP protected.`;
  } else if (tired && (biasDropped || !completed)) {
    note = `You started tired — ${zoneKey} level unchanged.`;
  } else if (completed && rpe <= 5 && !biasDropped) {
    delta = 0.6;
    note = `Strong completion (RPE ${rpe}/10): ${zoneKey} level +0.6.`;
  } else if (completed && rpe <= 7 && !biasDropped) {
    delta = 0.4;
    note = `Productive effort (RPE ${rpe}/10): ${zoneKey} level +0.4.`;
  } else {
    delta = biasDropped || !completed ? -0.3 : 0;
    uncorroboratedHard = !externalStress && !tired;
    note = uncorroboratedHard
      ? `Very hard effort without external stress tag — holding ${zoneKey} level.`
      : `Very hard effort — holding ${zoneKey} level.`;
  }

  levels[zoneKey] = +Math.max(1.0, Math.min(10.0, (levels[zoneKey] || 3.0) + delta)).toFixed(1);

  const recentFlags = [
    uncorroboratedHard,
    ...priorLogs.slice(0, 4).map((l) => Boolean(l.uncorroboratedHard)),
  ];
  const ftpRescueSuggested = recentFlags.filter(Boolean).length >= 3;
  const suggestedFtp = ftpRescueSuggested
    ? Math.max(50, Math.round(profile.ftp * 0.96))
    : null;
  const suggestedMapRatio = ftpRescueSuggested
    ? +Math.max(0.7, (profile.ftpToMapRatio || 0.75) - 0.03).toFixed(2)
    : profile.ftpToMapRatio || 0.75;

  return {
    zoneKey,
    levelDelta: delta,
    updatedLevels: levels,
    uncorroboratedHard,
    ftpRescueSuggested,
    suggestedFtp,
    suggestedMapRatio,
    summary: ftpRescueSuggested
      ? `${note} 3 of your last 5 rides felt very hard — consider a -4% FTP calibration (${suggestedFtp}W).`
      : note,
  };
}

export function mergeSchedule(plans, preview, replace = false) {
  const next = { ...plans };
  const dayMeta = {};
  for (const [date, id] of Object.entries(preview.planMap)) {
    if (replace || !next[date]) {
      next[date] = id;
      dayMeta[date] = preview.dayMeta[date];
    }
  }
  return { next, dayMeta };
}
