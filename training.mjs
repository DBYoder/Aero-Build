import { libraryId } from "./search.mjs";

export function zone(pct) {
  return [55, 75, 90, 105, 120, 150, Infinity].findIndex((x) => pct <= x) + 1;
}

export function stepAt(intervals, elapsedSec) {
  let end = 0;
  for (const [currentIdx, currentBlock] of intervals.entries()) {
    end += currentBlock.durationSec;
    if (elapsedSec < end || currentIdx === intervals.length - 1) {
      return {
        currentIdx,
        currentBlock,
        nextBlock: intervals[currentIdx + 1] ?? null,
        blockRemaining: Math.max(0, end - elapsedSec),
      };
    }
  }
  throw Error("The workout contains no intervals");
}

export function targetPower(block, ftp, intensityPct) {
  return Math.max(1, Math.round((ftp * block.pctFtp * intensityPct) / 10000));
}

// Normalized power estimate from a 1 Hz series. Skip duplicate full windows on flat steps.
export function stats(steps, ftp) {
  const window = new Float64Array(30);
  let n = 0,
    sum = 0,
    total = 0,
    fourth = 0;
  for (const [seconds, power] of steps) {
    total += seconds * power;
    const edge = Math.min(seconds, 30);
    for (let j = 0; j < edge; j++) {
      sum += power - window[n % 30];
      window[n % 30] = power;
      n++;
      if (n >= 30) fourth += (sum / 30) ** 4;
    }
    if (seconds > edge) {
      fourth += (seconds - edge) * power ** 4;
      n += seconds - edge;
    }
  }
  const avg = total / (n || 1);
  const np = n < 30 ? avg : (fourth / (n - 29)) ** 0.25;
  const factor = np / ftp;
  return {
    durationMin: Math.ceil(n / 60),
    avgWatts: Math.round(avg),
    ifVal: +factor.toFixed(2),
    tss: Math.round((n * factor ** 2) / 36),
  };
}

// Deterministic 1.0-10.0 difficulty scorer for built-in, local, and Domestique workouts
export function scoreWorkoutLevel(intervals, focusZone, ifVal, tss, sweetSpotSec) {
  const durMin = intervals.reduce((n, b) => n + b.durationSec, 0) / 60 || 1;
  const workSec = intervals
    .filter((b) =>
      focusZone === 2
        ? b.pctFtp >= 56 && b.pctFtp <= 75
        : focusZone === 3
          ? b.pctFtp >= 76 && b.pctFtp <= 94
          : focusZone === 4
            ? b.pctFtp >= 95 && b.pctFtp <= 105
            : focusZone === 5
              ? b.pctFtp >= 106 && b.pctFtp <= 125
              : b.pctFtp > 125,
    )
    .reduce((n, b) => n + b.durationSec, 0);

  let raw = 1.0;
  if (focusZone === 1) {
    raw = 1.0 + Math.min(2.5, (durMin / 45) * 1.5);
  } else if (focusZone === 2) {
    raw = 1.2 + durMin / 25 + Math.max(0, (ifVal - 0.6) * 10);
  } else if (focusZone === 3) {
    const ssMin = sweetSpotSec / 60;
    // Tempo below sweet spot counts too, but less.
    raw = 1.5 + Math.max(ssMin / 11, workSec / 60 / 16) + Math.max(0, (ifVal - 0.78) * 16) + tss / 95;
  } else if (focusZone === 4) {
    raw = 1.6 + workSec / 520 + Math.max(0, (ifVal - 0.82) * 18) + tss / 90;
  } else if (focusZone === 5) {
    raw = 1.8 + workSec / 260 + Math.max(0, (ifVal - 0.8) * 16) + tss / 95;
  } else {
    raw = 2.0 + workSec / 140 + Math.max(0, (ifVal - 0.75) * 14) + tss / 100;
  }
  return +Math.max(1.0, Math.min(10.0, raw)).toFixed(1);
}

/** Calories are an estimate: a rider burns about 1 kcal for each kJ at the pedals, because
 * the body turns only about 24% of its energy into work. */
const kcal = (joules) => Math.round(joules / 10_000) * 10;
/** For a workout with this FTP, at `scale` percent of its intensity. A ramp test ends for
 * most riders where FTP is 75% of the last minute, so its later steps don't count. */
export const workoutKcal = (w, ftp, scale = 100) =>
  kcal(
    w.intervals
      .filter((b) => !w.isRampTest || b.pctFtp <= 100 / 0.75)
      .reduce((sum, b) => sum + b.durationSec * (b.pctFtp || 0), 0) * (ftp / 100) * (scale / 100),
  );
/** For a ride, or null without a power meter. */
export const rideKcal = (avgWatts, seconds) => (avgWatts == null ? null : kcal(avgWatts * seconds));

// Aerobic decoupling (Pa:Hr drift %) from 1 Hz [ms, watts, hr, ...] samples
export function computeAerobicDecoupling(samples) {
  const valid = (samples || []).filter((s) => s[1] > 40 && s[2] > 60);
  if (valid.length < 600) return null;
  const mid = Math.floor(valid.length / 2);
  const ef = (slice) => {
    const avgW = slice.reduce((a, s) => a + s[1], 0) / slice.length;
    const avgHr = slice.reduce((a, s) => a + s[2], 0) / slice.length;
    return avgHr > 0 ? avgW / avgHr : 0;
  };
  const ef1 = ef(valid.slice(0, mid));
  const ef2 = ef(valid.slice(mid));
  if (!ef1) return null;
  return +(((ef1 - ef2) / ef1) * 100).toFixed(1);
}

export function workout(row) {
  const { blocks, ...meta } = row;
  const intervals = blocks
    ? blocks.map(([name, durationSec, pctFtp, cadenceTarget]) => ({
        name,
        durationSec,
        pctFtp,
        cadenceTarget,
        zone: zone(pctFtp),
      }))
    : row.intervals.map((b) => ({ ...b, zone: zone(b.pctFtp) }));
  const metrics = stats(
    intervals.map((b) => [b.durationSec, b.pctFtp]),
    100,
  );
  const peak = intervals.reduce((p, b) => Math.max(p, b.pctFtp), 0);
  // Classify by meaningful time at intensity, so a short opener doesn't define an hour.
  const zones = Array(8).fill(0);
  for (const block of intervals) zones[block.zone] += block.durationSec;
  const duration = zones.reduce((a, b) => a + b);
  const focus =
    [7, 6, 5, 4, 3, 2].find(
      (z) =>
        zones[z] >=
        Math.min(
          [0, 0, 600, 480, 360, 180, 90, 30][z],
          duration * [0, 0, 0.3, 0.22, 0.18, 0.1, 0.05, 0.02][z],
        ),
    ) || zone(peak);
  const sweetSpotSec = intervals
    .filter((b) => b.pctFtp >= 88 && b.pctFtp <= 94)
    .reduce((n, b) => n + b.durationSec, 0);
  const isSweetSpot =
    sweetSpotSec >= Math.min(480, duration * 0.2) && peak <= 105;
  const level =
    typeof row.level === "number"
      ? row.level
      : // Sweet spot goes up to 94% of FTP, which is in the threshold zone.
        scoreWorkoutLevel(intervals, isSweetSpot ? 3 : focus, metrics.ifVal, metrics.tss, sweetSpotSec);
  const isKeyStress = isSweetSpot || focus >= 4;
  return {
    ...meta,
    ...metrics,
    level,
    sweetSpotSec,
    isSweetSpot,
    isKeyStress,
    source: row.source || "Aero",
    intervals,
    durationSec: duration,
    zone: focus,
    zones,
    peak,
    tags: row.tags || [row.source, "Z" + focus],
  };
}

const fitted = new WeakMap();

/** The workout at a full `minutes`, with steady easy riding before its cool-down.
 * Its hard part stays the same. A longer workout stays as it is. */
export function fitWorkout(w, minutes) {
  const extra = minutes * 60 - w.durationSec;
  if (extra < 60) return w;
  const known = fitted.get(w) || new Map();
  fitted.set(w, known);
  if (known.has(minutes)) return known.get(minutes);

  const blocks = w.intervals;
  let end = blocks.length; // Where the cool-down starts.
  while (
    end > 0 &&
    blocks[end - 1].pctFtp <= 75 &&
    (end === blocks.length || blocks[end - 1].pctFtp >= blocks[end].pctFtp)
  )
    end--;
  // An endurance ride goes on at its own power.
  const steady = blocks
    .filter((b) => b.pctFtp >= 56 && b.pctFtp <= 75)
    .reduce((best, b) => (b.durationSec > (best?.durationSec || 0) ? b : best), null);
  const pctFtp = w.zone === 1 ? 50 : (w.zone === 2 && steady?.pctFtp) || 62;
  const intervals = [...blocks];
  if (blocks[end]?.pctFtp === pctFtp) {
    intervals[end] = { ...blocks[end], durationSec: blocks[end].durationSec + extra };
  } else {
    intervals.splice(end, 0, {
      name: "Easy",
      durationSec: extra,
      pctFtp,
      cadenceTarget: null,
      zone: zone(pctFtp),
    });
  }
  const zones = [...w.zones];
  zones[zone(pctFtp)] += extra;
  const full = {
    ...w,
    ...stats(intervals.map((b) => [b.durationSec, b.pctFtp]), 100),
    id: `${w.id}@${minutes}`,
    name: w.name.replace(/(?<![×x\d/])(\d+)( ?min\b(?!\/)|$)/g, (text, n, unit) =>
      Math.abs(n - w.durationMin) <= 1 ? minutes + unit : text,
    ),
    intervals,
    zones,
    durationSec: minutes * 60,
  };
  known.set(minutes, full);
  return full;
}

/** A planned or ridden workout by its id. */
export function findWorkout(library, id) {
  if (!id) return undefined;
  const exact = library.find((w) => w.id === id);
  if (exact || libraryId(id) === id) return exact;
  const short = library.find((w) => w.id === libraryId(id));
  return short && fitWorkout(short, Number(id.slice(id.lastIndexOf("@") + 1)));
}

export { preferences, recommend } from "./search.mjs";

export function dayKey(offset = 0, timestamp = Date.now()) {
  const d = new Date(timestamp);
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

// Checkpoints may outlive a profile change, a calendar day or the original
// workout file. Compute the summary only from recorded active seconds.
export function rideSummary({
  samples,
  workout,
  intervals,
  ftp,
  minIntensityPct,
  ergBailoutCount,
  feeling,
}) {
  if (!samples?.length) throw Error("No recorded seconds");
  const metrics = samples.every(row => Number.isFinite(row[1]))
    ? stats(samples.map((row) => [1, row[1]]), ftp)
    : {durationMin: Math.ceil(samples.length / 60), avgWatts:null, ifVal:null, tss:null};
  const decouplingPct = computeAerobicDecoupling(samples);
  return {
    workout: { ...workout, intervals: intervals ?? workout.intervals },
    samples,
    ftp,
    start: samples[0][0] - 1000,
    elapsedSec: samples.length,
    ...metrics,
    earnedTss: metrics.tss,
    decouplingPct,
    minIntensityPct: minIntensityPct ?? 100,
    ergBailoutCount: ergBailoutCount ?? 0,
    feeling: feeling || null,
  };
}

export function tcx(log) {
  const iso = (ms) => new Date(ms).toISOString();
  const start = iso(log.start);
  const points = log.samples
    .map(
      ([ms, power, hr, rpm, rowSpeed]) =>
        `<Trackpoint><Time>${iso(ms)}</Time>${hr ? "<HeartRateBpm><Value>" + hr + "</Value></HeartRateBpm>" : ""}${rpm != null ? "<Cadence>" + Math.min(254, rpm) + "</Cadence>" : ""}${power == null && rowSpeed == null ? "" : `<Extensions><TPX xmlns="http://www.garmin.com/xmlschemas/ActivityExtension/v2">${rowSpeed != null ? `<Speed>${rowSpeed / 3.6}</Speed>` : ""}${power != null ? `<Watts>${power}</Watts>` : ""}</TPX></Extensions>`}</Trackpoint>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Biking"><Id>${start}</Id><Lap StartTime="${start}"><TotalTimeSeconds>${log.samples.length}</TotalTimeSeconds><DistanceMeters>0</DistanceMeters><Calories>0</Calories><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Track>${points}</Track></Lap><Notes>Aero indoor ride RPE ${log.rpe}/10</Notes></Activity></Activities></TrainingCenterDatabase>`;
}
