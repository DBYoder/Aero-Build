import { dayKey, fitWorkout, workout as buildWorkout } from "./training.mjs";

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
    keyZonesBuild: ["threshold", "vo2", "sweet"],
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
    keyZonesBuild: ["threshold", "vo2", "sweet"],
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
    keyZonesBuild: ["threshold", "vo2", "sweet"],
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

/** Where the ramp test starts for riders who don't know their FTP, and what
 * their rides use until then. It is on the low side: from a start that is too
 * high the test ends before it has measured enough. */
export function guessFtp(weightKg = 75, experience = "intermediate") {
  const perKg = { beginner: 1.8, experienced: 3.2 }[experience] ?? 2.5;
  return Math.max(60, Math.round((Math.min(weightKg, 100) * perKg) / 5) * 5);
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
  const now = Date.now();

  // First, so that the rider's own answer is the reason shown.
  const tooHard = recentLogs.some(
    (l) => l.failureCauseCode === "too_hard" && now >= l.start && now - l.start < 48 * 3600e3,
  );
  if (tooHard) {
    risk += 1.0;
    drivers.push("A recent workout was marked too hard");
    brief.push("Last ride was too hard");
  }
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
/** `event` is the number of days before the event in the last week, or 0 without one. */
function allocatePhases(totalWeeks, disciplineId, event) {
  if (disciplineId === "general_fitness" && !event) {
    const base = Math.max(4, Math.round(totalWeeks * 0.55));
    return { base, build: Math.max(0, totalWeeks - base), specialty: 0, taper: 0 };
  }
  // The taper takes 7 to 14 days, also when the event is in the middle of a week.
  const taper = totalWeeks >= 16 || (event && event < 7) ? 2 : 1;
  const rem = totalWeeks - taper;
  if (totalWeeks <= 6) return { base: 0, build: rem, specialty: 0, taper };
  if (totalWeeks <= 11) {
    const base = Math.max(3, Math.floor(rem * 0.45));
    return { base, build: rem - base, specialty: 0, taper };
  }
  const specialty = Math.min(6, Math.max(3, Math.round(rem * 0.28)));
  const build = Math.min(8, Math.max(4, Math.round(rem * 0.35)));
  return { base: rem - build - specialty, build, specialty, taper };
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

/** Each kind of hard ride from level 1 to level 10: the minutes at work, the minutes
 * of an interval, and its power in % of FTP. `floor` is the power that counts as work,
 * `core` the power that most of the work should have,
 * `step` the rise in power for a new block, `share` the most work in a ride, and
 * `rest` the minutes between two intervals. */
const PROGRESS = {
  tempo: { floor: 76, core: 76, step: 2, work: [16, 100], minutes: [8, 40], power: [78, 87], share: 0.67, rest: 4 },
  sweet: { floor: 84, core: 86, step: 1.5, work: [15, 80], minutes: [5, 25], power: [88, 94], share: 0.67, rest: 4 },
  threshold: { floor: 91, core: 95, step: 1.5, work: [12, 60], minutes: [4, 20], power: [95, 102], share: 0.6, rest: 5 },
  vo2: { floor: 106, core: 106, step: 2.5, work: [8, 30], minutes: [1, 5], power: [108, 118], share: 0.33, rest: 3.5 },
  anaerobic: { floor: 118, core: 121, step: 7, work: [2, 10], minutes: [0.4, 1.2], power: [122, 150], share: 0.15, rest: 4 },
  sprint: { floor: 121, core: 140, step: 10, work: [1, 5], minutes: [0.15, 0.6], power: [150, 200], share: 0.08, rest: 4 },
};
/** The most minutes at work that coaches give a rider in one session. */
const MOST_WORK = {
  beginner: { tempo: 60, sweet: 45, threshold: 40, vo2: 15, anaerobic: 5, sprint: 3 },
  intermediate: { tempo: 75, sweet: 60, threshold: 50, vo2: 22, anaerobic: 8, sprint: 4 },
  experienced: { tempo: 100, sweet: 75, threshold: 60, vo2: 30, anaerobic: 10, sprint: 5 },
};
const LEVELS_A_WEEK = 0.5;
const HARD = ["sweet", "threshold", "vo2", "anaerobic", "sprint"];
/** Before an event, a hard ride goes down one zone. */
const EASIER = { sprint: "anaerobic", anaerobic: "vo2", vo2: "threshold", threshold: "sweet", sweet: "tempo" };

const efforts = new WeakMap();
/** The usual interval of a workout in minutes, its power, and the minutes at work. */
export function intervalEffort(w, category) {
  const known = efforts.get(w) || {};
  efforts.set(w, known);
  if (known[category]) return known[category];
  let run = 0;
  let squares = 0;
  let work = 0;
  let power = 0;
  for (const b of w.intervals) {
    if (b.pctFtp >= PROGRESS[category].floor) {
      run += b.durationSec;
      work += b.durationSec;
      power += b.durationSec * b.pctFtp;
    } else {
      squares += run * run;
      run = 0;
    }
  }
  squares += run * run;
  return (known[category] = {
    minutes: work ? squares / work / 60 : 0,
    power: work ? power / work : 0,
    work: work / 60,
  });
}

/** How hard an interval session is within its category, from 1 to 10: mostly its work,
 * then the length and the power of its intervals. */
export function difficulty({ work, minutes, power }, category) {
  const kind = PROGRESS[category];
  const level = (value, [from, to]) => 1 + (9 * (value - from)) / (to - from);
  return (
    0.6 * level(work, kind.work) +
    0.2 * level(Math.log(minutes), kind.minutes.map(Math.log)) +
    0.2 * level(power, kind.power)
  );
}

/** What a ride of `limit` minutes aims for. Within a block of weeks the work and its
 * intervals get longer. The next block adds power. `progress` counts both steps. */
function aimFor(category, limit, progress, weekRole, experience) {
  const kind = PROGRESS[category];
  if (!kind) {
    const easy = weekRole === "Build" ? 0.58 + 0.1 * progress.part : 0.52;
    return { intensity: category === "recovery" ? 0.5 : easy };
  }
  const at = ([from, to], level) => from + ((to - from) * (Math.min(10, level) - 1)) / 9;
  const most = Math.min(MOST_WORK[experience][category], kind.share * limit);
  const { start, longer, longerInAll, harder } = progress;
  const top = 1 + (9 * (most - kind.work[0])) / (kind.work[1] - kind.work[0]);
  // A long plan takes smaller steps, so that it doesn't run out of them.
  const step = Math.max(0, Math.min(LEVELS_A_WEEK, (top - start) / Math.max(1, longerInAll)));
  const work = Math.min(most, at(kind.work, start + step * longer));
  const goal = {
    most,
    work,
    minutes: Math.min(work, at(kind.minutes, start + Math.max(step, LEVELS_A_WEEK / 2) * longer)),
    power: Math.min(kind.power[1], at(kind.power, 1 + (start - 1) / 3) + kind.step * harder),
  };
  // Before an event: half the work.
  return weekRole === "Taper" ? { ...goal, work: work / 2, minutes: goal.minutes / 2 } : goal;
}

/** Whether a rider can finish it. Work above threshold uses up a reserve of about
 * 75 seconds at FTP, and easier riding slowly fills it again (W' balance). */
function canFinish(w) {
  const full = 75;
  let left = full;
  for (const { durationSec, pctFtp } of w.intervals) {
    const over = (pctFtp - 103) / 100;
    if (over > 0) left -= over * durationSec;
    else left = full - (full - left) * Math.exp((0.75 * over * durationSec) / full);
    if (left < full * 0.05) return false;
  }
  return true;
}

const minutesFrom = (w, pct) =>
  w.intervals.reduce((n, b) => n + (b.pctFtp >= pct ? b.durationSec / 60 : 0), 0);

const sorted = new WeakMap();
/** The workouts of a category with their effort. Sorting out thousands of workouts
 * only once keeps the sliders smooth. */
function workoutsIn(library, category) {
  const known = sorted.get(library) || {};
  sorted.set(library, known);
  return (known[category] ??= library
    .filter((w) => !w.isTrainerTest && w.durationMin > 0 && workoutMatchesCategory(w, category))
    .filter(canFinish)
    .map((w) => {
      if (!PROGRESS[category]) return { w };
      const effort = intervalEffort(w, category);
      return {
        w,
        effort,
        level: effort.work && difficulty(effort, category),
        core: minutesFrom(w, PROGRESS[category].core) / effort.work,
        tooMuch: Object.fromEntries(
          Object.entries(MOST_WORK).map(([experience, most]) => [
            experience,
            effort.work > most[category] * 1.05 ||
              // All the work in it counts, whatever its name.
              minutesFrom(w, 84) > most.sweet * 1.4 ||
              minutesFrom(w, 95) > most.threshold * 1.15 ||
              minutesFrom(w, 106) > most.vo2 * 1.15 ||
              minutesFrom(w, 121) > most.anaerobic * 1.15,
          ]),
        ),
        logWork: Math.log(effort.work),
        logMinutes: Math.log(effort.minutes),
      };
    })
    .filter(({ effort }) => !effort || effort.work));
}

/** `library` has the workouts, `fits` says which are allowed, and
 * `last` has the effort of the latest ride in each category. The intensity of the
 * whole ride stays `below` the given one, if it has intervals. */
function pickWorkout({ library, fits, category, limit, aim, recent, last, experience, below = 9 }) {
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
    const goal = aim(cat);
    const goalWork = Math.log(goal.work);
    const goalMinutes = Math.log(goal.minutes);
    const before = last[cat];
    const levelBefore = before && difficulty(before, cat);
    const full =
      before &&
      Math.min(goal.work, before.work) >= goal.most * 0.88 &&
      goal.power <= before.power + PROGRESS[cat].step / 2;
    let best = null;
    let least = Infinity;
    for (const { w, effort, level, core, tooMuch, logWork, logMinutes } of workoutsIn(library, cat)) {
      // Rather an easier kind of ride than too much for this rider.
      if (!fits(w) || (goal.minutes && tooMuch[experience])) continue;
      let off = (3 * (limit - w.durationMin)) / limit;
      if (off >= least) continue;
      if (goal.minutes) {
        off +=
          4 * Math.abs(logWork - goalWork) +
          1.5 * Math.abs(logMinutes - goalMinutes) +
          (0.8 * Math.abs(effort.power - goal.power)) / PROGRESS[cat].step;
        if (effort.minutes > PROGRESS[cat].minutes[1] * 1.1) off += 3;
        off += 4 * Math.max(0, 0.7 - core);
        // Not easier than the last one, and no big jump.
        if (before) {
          const step = level - levelBefore;
          if (full) {
            // No room for more: another workout that is about as hard.
            off += 6 * Math.max(0, Math.abs(step) - 0.4);
          } else {
            if (effort.work < before.work * 0.95) off += 2;
            // 3x15 may follow 2x20: a little shorter, but more in all.
            const more = effort.work >= before.work * 1.08;
            if (effort.minutes < before.minutes * (more ? 0.7 : 0.95)) off += 2;
            if (effort.power < before.power - PROGRESS[cat].step / 4) off += 2;
            off += 6 * Math.max(0, step - 0.7, -0.1 - step) + (step < 0.1 ? 2 : 0);
          }
        }
      } else {
        off += Math.abs(w.ifVal - goal.intensity) * 40;
      }
      // The same workout may come back, but not three times in a row.
      for (const id of recent[cat] || []) if (id === w.id) off += 3;
      if (recent[cat]?.[0] === w.id) off += recent[cat][1] === w.id ? 20 : 1;
      if (off >= least) continue;
      if (goal.minutes) {
        const { ifVal } = fitWorkout(w, limit);
        if (ifVal > below) continue;
        // The whole ride should feel like the last one too, not only its intervals.
        if (before?.limit === limit) off += 40 * Math.max(0, Math.abs(ifVal - before.ifVal) - 0.04);
        if (off >= least) continue;
      }
      [least, best] = [off, w];
    }
    if (best) return [best, cat];
  }
  return [];
}

const daysBetween = (from, to) =>
  Math.round((new Date(to + "T12:00:00") - new Date(from + "T12:00:00")) / 86400e3);
const daysApart = (a, b) => Math.min((a - b + 7) % 7, (b - a + 7) % 7);

/** Days and limits for a plan from before riders chose them, and for a first plan. */
export function defaultDayMinutes({
  weeklyHours = 5,
  firstWorkoutDay = 2,
  longRideDays = [6, 0],
  restDays = [1],
} = {}) {
  const order = Array.from({ length: 7 }, (_, i) => (firstWorkoutDay + i) % 7);
  const open = order.filter((d) => !restDays.includes(d));
  const rides = weeklyHours <= 3.5 ? 3 : weeklyHours <= 6.5 ? 4 : weeklyHours <= 9.5 ? 5 : 6;
  const spaced = [2, 4, 3, 5, 1, 6].map((n) => (firstWorkoutDay + n) % 7);
  const long = order.filter((d) => longRideDays.includes(d));
  const days = [...new Set([open[0], ...long, ...spaced])]
    .filter((d) => open.includes(d))
    .slice(0, rides);
  const share = (d) => (long.includes(d) ? 1.5 : 1);
  const minutes = (weeklyHours * 60) / days.reduce((n, d) => n + share(d), 0);
  return Object.fromEntries(
    days.map((d) => [d, Math.max(30, Math.min(300, Math.floor((minutes * share(d)) / 15) * 15))]),
  );
}

/** Which day gets the long ride, and which get hard rides: apart from each other,
 * and away from the long ride where possible. */
function shapeWeek(rideDays, mostHard, long, spare = []) {
  const days = [6, 0, 5, 4, 3, 2, 1].filter((d) => rideDays.includes(d));
  let hard = [];
  let best = -1;
  for (let set = 0; set < 128; set++) {
    const some = days.filter((d) => (!long.includes(d) || spare.includes(d)) && (set >> d) & 1);
    if (some.length > mostHard || some.some((a) => some.some((b) => a !== b && daysApart(a, b) < 2)))
      continue;
    // A hard ride next to the long one is only for a week without better days.
    const near = some.filter((d) => long.some((l) => l !== d && daysApart(d, l) < 2)).length;
    if (near > 1) continue;
    const score = some.length * 10 - near * (some.length > 2 ? 11 : 5);
    if (score > best) [best, hard] = [score, some];
  }
  // Only long days: all but the first of them can have intervals.
  if (!hard.length && !spare.length && long.length > 1)
    return shapeWeek(rideDays, mostHard, long, long.slice(1));
  const afterLong = (d) => (d - (long[0] ?? 0) + 7) % 7;
  return { days, long, hard: hard.sort((a, b) => afterLong(a) - afterLong(b)) };
}

const SHORTEST = 30;
const LONGEST = 300;
/** Divides the minutes of a week between its days, in steps of 5 minutes. */
function shareTime(total, wanted) {
  const share = {};
  let open = Object.keys(wanted);
  let left = total;
  let fixed;
  do {
    const sum = open.reduce((n, d) => n + wanted[d], 0);
    for (const d of open) share[d] = (left * wanted[d]) / sum;
    const short = open.filter((d) => share[d] < SHORTEST);
    fixed = short.length ? short : open.filter((d) => share[d] > LONGEST);
    for (const d of fixed) left -= share[d] = short.length ? SHORTEST : LONGEST;
    open = open.filter((d) => !fixed.includes(d));
  } while (fixed.length && open.length);
  const minutes = Object.fromEntries(Object.keys(share).map((d) => [d, Math.floor(share[d] / 5) * 5]));
  const lost = (d) => share[d] - minutes[d];
  const next = Object.keys(share).sort((a, b) => lost(b) - lost(a));
  let over = Math.round((total - Object.values(minutes).reduce((n, m) => n + m, 0)) / 5);
  for (const d of next) if (over-- > 0) minutes[d] += 5;
  return minutes;
}

/** The easy weeks among `weeks` of training: about every `cycle` weeks. Before a taper,
 * which is easy too, there are at least two weeks of training. */
function easyWeeks(weeks, cycle, taper) {
  if (!taper) return Array.from({ length: Math.floor(weeks / cycle) }, (_, i) => (i + 1) * cycle);
  let easy = Math.max(0, Math.round((weeks + 1) / cycle) - 1);
  const shortest = Math.floor((weeks - easy) / (easy + 1));
  if (easy && shortest < 2 && Math.ceil((weeks - easy + 1) / easy) <= cycle) easy--;
  // The first blocks are the longer ones, because they are the lightest.
  const training = weeks - easy;
  let week = 0;
  return Array.from({ length: easy }, (_, i) => {
    week += Math.floor(training / (easy + 1)) + (i < training % (easy + 1) ? 1 : 0) + 1;
    return week;
  });
}

export function generateTrainingPlan(config, library, progressionLevels = null) {
  const {
    startDate = dayKey(),
    // Either the length of the ride on each day, 0=Sun..6=Sat, or the time of a week
    // for `rideDays`, with the longest rides on `longRideDays`.
    dayMinutes: given = defaultDayMinutes(config),
    rideDays = null,
    weeklyHours: hours = 5,
    longRideDays = [],
    totalWeeks: rawWeeks = 12,
    eventDate = "",
    disciplineId = "general_fitness",
    baseStyle = "general",
    experience: chosen = "intermediate",
    mastersMode = false,
    includeRampTest = false,
    ftp = 200,
    weightKg = 75,
  } = config;

  const experience = MOST_WORK[chosen] ? chosen : "intermediate";
  let totalWeeks = Math.max(4, Math.min(28, Math.round(Number(rawWeeks) || 12)));
  let lastDays = 0; // Days before the event in the last week
  if (eventDate && eventDate > startDate) {
    const diffDays = Math.round(
      (new Date(eventDate + "T12:00:00") - new Date(startDate + "T12:00:00")) / 86400e3,
    );
    totalWeeks = Math.max(4, Math.min(28, Math.ceil(diffDays / 7)));
    lastDays = diffDays > totalWeeks * 7 ? 0 : diffDays % 7 || 7;
  }

  const discipline = DISCIPLINES.find((d) => d.id === disciplineId) || DISCIPLINES[0];
  const levels = progressionLevels || defaultProgressionLevels(ftp, weightKg, experience);
  const phases = allocatePhases(totalWeeks, discipline.id, lastDays);
  const isMastersOrBeginner = mastersMode || experience === "beginner";
  const cycleLen = isMastersOrBeginner ? 3 : 4; // 2:1 vs 3:1
  const days = rideDays
    ? [0, 1, 2, 3, 4, 5, 6].filter((d) => rideDays.includes(d))
    : Object.keys(given).map(Number).filter((d) => given[d] > 0);
  const weekMinutes = rideDays
    ? Math.max(SHORTEST * days.length, Math.min(LONGEST * days.length, Math.round(hours * 12) * 5))
    : days.reduce((n, d) => n + given[d], 0);
  const weeklyHours = weekMinutes / 60;
  const isPolarized = baseStyle === "polarized" || weeklyHours >= 9.5;

  const maxKeySessions = isMastersOrBeginner || days.length <= 4 || weeklyHours <= 4 ? 2 : 3;
  let long = [];
  if (days.length > 1) {
    // The longest day. The weekend goes first when two are equal.
    const longest = [6, 0, 5, 4, 3, 2, 1].reduce((best, d) => (given[d] > (given[best] || 0) ? d : best));
    long = rideDays ? [6, 0, 5, 4, 3, 2, 1].filter((d) => days.includes(d) && longRideDays.includes(d)) : [longest];
  }
  const shape = shapeWeek(days, maxKeySessions, long);
  // A week by time starts from these lengths.
  const dayMinutes = rideDays
    ? shareTime(
        weekMinutes,
        Object.fromEntries(days.map((d) => [d, long.includes(d) ? 1.55 : shape.hard.includes(d) ? 1 : 0.9])),
      )
    : given;

  const weeks = [];
  const planMap = {};
  const dayMeta = {};
  const recent = {}; // The latest workouts of each category
  const rampWorkout = createRampTestWorkout(ftp);
  let prevDayWasKey = false;

  const easy = easyWeeks(totalWeeks - phases.taper, cycleLen, phases.taper);
  const outline = Array.from({ length: totalWeeks }, (_, wk) => {
    let phase = "Taper";
    if (wk < phases.base) phase = "Base";
    else if (wk < phases.base + phases.build) phase = "Build";
    else if (wk < phases.base + phases.build + phases.specialty) phase = "Specialty";
    const weekRole = phase === "Taper" ? "Taper" : easy.includes(wk + 1) ? "Deload" : "Build";

    let keyFocus = [];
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
    }
    return { phase, weekRole, keyFocus };
  });
  // Ride length stays the same, so a plan gets harder through its intervals. Each kind of
  // ride starts at the rider's level: longer in each week of a block, then more power.
  const progressOf = (cat, wk) => {
    const weeks = [];
    let block = 0;
    outline.forEach(({ weekRole, keyFocus }, i) => {
      if (weekRole === "Deload") block++;
      const has = !PROGRESS[cat] || keyFocus.slice(0, shape.hard.length).includes(cat);
      if (weekRole === "Build" && has) weeks.push({ wk: i, block });
    });
    // Two or more weeks at one power before the next step.
    const steps = weeks.map((w, i) => i > 0 && w.block !== weeks[i - 1].block);
    const done = weeks.filter((w) => w.wk <= wk).length;
    const harder = steps.slice(0, done).filter(Boolean).length;
    const allHarder = steps.filter(Boolean).length;
    return {
      start: Math.max(1, Math.min(8, levels[cat] ?? levels.endurance ?? 3)),
      longer: Math.max(0, done - 1 - harder),
      longerInAll: Math.max(0, weeks.length - 1 - allHarder),
      harder,
      part: weeks.length > 1 ? Math.max(0, done - 1) / (weeks.length - 1) : 0,
    };
  };
  /** The ride lengths of each week. By time, a hard ride gets what its intervals need,
   * the other rides get the rest, and an easy week is like the week before. */
  const lengths = [];
  outline.forEach(({ weekRole, keyFocus }, wk) => {
    if (!rideDays || !days.length || (wk && weekRole !== "Build")) return lengths.push(lengths[wk - 1] ?? dayMinutes);
    const needed = {};
    shape.hard.forEach((d, i) => {
      const cat = keyFocus[i];
      if (!PROGRESS[cat] || long.includes(d)) return;
      const most = dayMinutes[d] * 1.1;
      const { work, minutes } = aimFor(cat, most, progressOf(cat, wk), weekRole, experience);
      const need = 25 + work + (Math.max(1, Math.round(work / minutes)) - 1) * PROGRESS[cat].rest;
      needed[d] = Math.max(dayMinutes[d] * 0.85, Math.min(most, need));
    });
    // The ramp test is short, so the other rides of that week get its time.
    const first = new Date(startDate + "T12:00:00").getDay();
    const test =
      !wk && includeRampTest
        ? [0, 1, 2, 3, 4, 5, 6].map((n) => (first + n) % 7).find((d) => dayMinutes[d] >= rampWorkout.durationMin)
        : undefined;
    const riding = days.filter((d) => d !== test);
    const time = Math.min(LONGEST * riding.length, weekMinutes - (test === undefined ? 0 : 40));
    const sum = (list, minutes) => list.reduce((n, d) => n + minutes[d], 0);
    const others = riding.filter((d) => !needed[d]);
    const more = (time - sum(riding.filter((d) => needed[d]), needed)) / sum(others, dayMinutes);
    const wanted = Object.fromEntries(riding.map((d) => [d, needed[d] || dayMinutes[d] * more]));
    lengths.push({ ...shareTime(time, wanted), ...(test !== undefined && { [test]: 40 }) });
  });
  // On the first day with time for it. Rides before the test are easy.
  const testFits = Object.values(lengths[0]).some((m) => m >= rampWorkout.durationMin);
  let rampDue = includeRampTest && testFits;

  const last = {};
  const usual = {}; // The latest training ride on each day of the week

  for (let wk = 0; wk < totalWeeks; wk++) {
    const { phase, weekRole, keyFocus } = outline[wk];
    let hardDays = 0;
    let sharpened = false;
    const weekDays = [];
    for (let offset = 0; offset < 7; offset++) {
      const dk = addDaysStr(startDate, wk * 7 + offset);
      const dow = new Date(dk + "T12:00:00").getDay();
      const limit = lengths[wk][dow];
      if (!(limit > 0) || (eventDate && dk >= eventDate)) {
        prevDayWasKey = false;
        weekDays.push({ date: dk, dow, dayName: DAY_NAMES[dow], workout: null, slot: "Rest" });
        continue;
      }

      const role =
        long.includes(dow) && !shape.hard.includes(dow)
          ? "LONG"
          : shape.hard.includes(dow)
            ? `KEY_${shape.hard.indexOf(dow) + 1}`
            : "ENDURANCE";
      if (rampDue && rampWorkout.durationMin <= limit) {
        rampDue = false;
        hardDays++;
        prevDayWasKey = true;
        planMap[dk] = rampWorkout.id;
        dayMeta[dk] = { id: rampWorkout.id, phase, week: wk + 1, weekRole: "Assessment", slot: "Ramp Test", isRampTest: true };
        weekDays.push({ date: dk, dow, dayName: DAY_NAMES[dow], workout: rampWorkout, slot: "Ramp Test" });
        continue;
      }

      // Easy weeks and the taper have full rides at a lower intensity.
      let cat = "endurance";
      if (weekRole === "Build") {
        if (role.startsWith("KEY_")) cat = keyFocus[role.at(-1) - 1];
      } else {
        cat = "recovery";
        // The taper has one ride a week with some intervals, but not in the last three days.
        const left = eventDate ? daysBetween(dk, eventDate) : totalWeeks * 7 - wk * 7 - offset;
        const easier = EASIER[usual[dow]?.cat];
        if (weekRole === "Taper" && !sharpened && left > 3 && easier) {
          cat = easier;
          sharpened = true;
        }
      }

      // Hard cross-day spacing guardrail: never place two key-stress rides back to back
      const wantsKey = HARD.includes(cat);
      if ((rampDue || prevDayWasKey || hardDays >= maxKeySessions) && wantsKey) {
        cat = "endurance";
      }

      // Enforce limits on actual workouts, including all category fallbacks.
      const hardAllowed = !rampDue && !prevDayWasKey && hardDays < maxKeySessions && weekRole !== "Deload";
      const fits = (w) => w.durationMin <= limit && (hardAllowed || !w.isKeyStress);
      const [found, foundIn] = pickWorkout({
        library,
        fits,
        category: cat,
        limit,
        aim: (c) => aimFor(c, limit, progressOf(c, wk), weekRole, experience),
        recent,
        experience,
        last: weekRole === "Build" ? last : {},
        below: weekRole === "Taper" ? (usual[dow]?.ifVal ?? 9) - 0.03 : 9,
      });
      if (found) {
        const picked = fitWorkout(found, limit);
        if (weekRole === "Build") {
          usual[dow] = { cat: foundIn, ifVal: picked.ifVal };
          if (PROGRESS[foundIn])
            last[foundIn] = { ...intervalEffort(found, foundIn), limit, ifVal: picked.ifVal };
        }
        if (picked.isKeyStress) hardDays++;
        // The label is for the workout found, which may be of another category.
        cat = picked.zone > 2 ? foundIn : picked.zone === 1 ? "recovery" : "endurance";
        recent[foundIn] = [found.id, ...(recent[foundIn] || [])].slice(0, 4);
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
        dayMeta[dk] = { id: picked.id, phase, week: wk + 1, weekRole, slot: slotLabel };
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
      ...(rideDays ? { rideDays: days, weeklyHours, longRideDays: long } : { dayMinutes }),
      totalWeeks,
      disciplineName: discipline.name,
      mesocycle: isMastersOrBeginner ? "2:1 Masters/Recovery" : "3:1 Standard",
      distribution: isPolarized ? "Polarized (80/20)" : "Pyramidal / Sweet Spot",
    },
    phases,
    /** How a normal week looks, for the rider. */
    shape: { ...shape, maxHard: maxKeySessions, easyWeeks: easy, weeklyHours, byWeek: !!rideDays, testFits },
    weeks,
    planMap,
    dayMeta,
    createdAt: Date.now(),
  };
}

// ============================================================================
// 6. ADAPTIVE-LITE POST-RIDE PROGRESSION & 3-OF-5 INFLATED-FTP RESCUE
// ============================================================================
const EXPERIENCE = ["beginner", "intermediate", "experienced"];
/** The levels that a rider has now. Levels belong to an FTP: at a higher one every
 * workout has more watts, so the levels go down, about 1 for 5% more FTP. And they
 * follow a new choice of experience. */
export function riderLevels(profile, { ftp: chosen, weightKg = profile.weightKg, experience = profile.experience } = {}) {
  const ftp = Number(chosen) || profile.ftp || 200; // The field may be empty for a moment
  const standard = defaultProgressionLevels(ftp, weightKg, experience);
  if (!profile.progressionLevels) return standard;
  const less = 20 * Math.max(0, ftp / (profile.levelsFtp || ftp) - 1);
  const change = EXPERIENCE.indexOf(experience || "intermediate") - EXPERIENCE.indexOf(profile.experience || "intermediate");
  return Object.fromEntries(
    Object.entries({ ...standard, ...profile.progressionLevels }).map(([kind, level]) => {
      const usual = standard[kind] ?? level;
      let now = Math.max(Math.min(level, usual), level - less);
      if (change < 0) now = Math.min(now, usual);
      if (change > 0) now = Math.max(now, usual);
      return [kind, +now.toFixed(1)];
    }),
  );
}

/** How a ride differed from the workout: ended "early", "eased", "paused" in a hard
 * block, or "" for none of these. Skipped time counts as ending early. */
export function shortfall(ride, workout) {
  const planned = workout.durationSec || workout.durationMin * 60 || 1;
  if (ride.seconds < planned * 0.9) return "early";
  if ((ride.minIntensityPct ?? 100) <= 94) return "eased";
  return ride.ergBailoutCount > 0 ? "paused" : "";
}

/** Reasons that say nothing about the rider's fitness. */
const OUTSIDE_CAUSES = ["sleep", "nutrition", "illness", "time", "hardware"];

/** What a ride changes. A ride counts against the rider only if they say it was too
 * hard, or if they finished it and rated it very hard. */
export function evaluatePostRideAdaptation(log, workout, profile, priorLogs = []) {
  const levels = riderLevels(profile);
  const zoneKey = workout.isSweetSpot
    ? "sweet"
    : ["", "endurance", "endurance", "tempo", "threshold", "vo2", "anaerobic", "sprint"][
        workout.zone
      ] || "endurance";

  const zoneName = zoneKey === "sweet" ? "sweet spot" : zoneKey;
  const short = shortfall(log, workout);
  // A pause alone doesn't make a finished ride a failed one. The rider can say so.
  const finished = short === "" || short === "paused";
  const cause = log.failureCauseCode || "";
  const outside = OUTSIDE_CAUSES.includes(cause);
  const rpe = Number(log.rpe) || 6;
  // Riding easier on a tired day is the right choice, and says nothing about FTP.
  const tired = isTired(log.feeling);

  let delta = 0;
  let note = "";
  let uncorroboratedHard = false;

  if (tired && (cause === "too_hard" || !finished)) {
    note = `You started tired — ${zoneName} level unchanged.`;
  } else if (cause === "too_hard") {
    delta = finished ? 0 : -0.3;
    uncorroboratedHard = true;
    note = `Too hard this time — ${zoneName} level ${finished ? "held" : "−0.3"}. Ride easy next.`;
  } else if (!finished) {
    note = outside
      ? `Zone level frozen (${cause} noted) — FTP protected.`
      : `${short === "early" ? "Ride cut short" : "Intensity lowered"} — ${zoneName} level and FTP unchanged.`;
  } else if (rpe <= 5) {
    delta = 0.6;
    note = `Strong completion (RPE ${rpe}/10): ${zoneName} level +0.6.`;
  } else if (rpe <= 7) {
    delta = 0.4;
    note = `Productive effort (RPE ${rpe}/10): ${zoneName} level +0.4.`;
  } else {
    uncorroboratedHard = !outside && !tired;
    note = `Very hard effort — holding ${zoneName} level.`;
  }

  levels[zoneKey] = +Math.max(1.0, Math.min(10.0, (levels[zoneKey] || 3.0) + delta)).toFixed(1);

  const recentFlags = [
    uncorroboratedHard,
    // Older versions also flagged easy rides that were only cut short.
    ...priorLogs
      .slice(0, 4)
      .map((l) => Boolean(l.uncorroboratedHard) && !(l.rpe <= 7 && l.failureCauseCode !== "too_hard")),
  ];
  // Only a hard ride asks for a lower FTP, never the good one after it.
  const ftpRescueSuggested = uncorroboratedHard && recentFlags.filter(Boolean).length >= 3;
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
      ? `${note} 3 of your last 5 rides were very hard — consider a -4% FTP calibration (${suggestedFtp}W).`
      : note,
  };
}

/** Puts a new plan on the calendar in place of `old`, the meta of the plan before.
 * What the rider planned stays, unless `replace` is set. `kept` counts those days. */
export function mergeSchedule(plans, preview, replace = false, old = null) {
  const next = { ...plans };
  const dayMeta = {};
  const { startDate } = preview.config;
  for (const [date, meta] of Object.entries(old?.dayMeta || {})) {
    // A plan from an earlier version has no ids.
    const untouched = next[date] && (!meta.id || meta.id === next[date]);
    if (date < startDate) dayMeta[date] = meta;
    else if (untouched) delete next[date];
  }
  let added = 0;
  let kept = 0;
  for (const [date, id] of Object.entries(preview.planMap)) {
    if (next[date]) kept++;
    if (next[date] && !replace) continue;
    next[date] = id;
    dayMeta[date] = preview.dayMeta[date];
    added++;
  }
  return { next, dayMeta, added, kept };
}

/** Moves a planned ride. It stays a ride of the plan, in the week of its new day. */
export function movePlanned(plans, planMeta, from, to, id) {
  const next = { ...plans, [from]: null, [to]: id };
  const meta = planMeta?.dayMeta?.[from];
  if (!meta || from === to) return { plans: from === to ? { ...plans, [to]: id } : next, planMeta };
  const { [from]: _, ...dayMeta } = planMeta.dayMeta;
  const { startDate } = planMeta.config || {};
  const week = startDate
    ? Math.floor((Date.parse(to) - Date.parse(startDate)) / 604800000) + 1
    : meta.week;
  // The kind of week comes from the other rides in it.
  const { phase, weekRole } =
    Object.values(dayMeta).find((m) => m.week === week && m.weekRole !== "Assessment") || meta;
  return { plans: next, planMeta: { ...planMeta, dayMeta: { ...dayMeta, [to]: { ...meta, id, week, phase, weekRole } } } };
}
