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
  return {
    ...meta,
    ...metrics,
    source: row.source || "Aero",
    intervals,
    durationSec: duration,
    zone: focus,
    zones,
    peak,
    tags: row.tags || [row.source, "Z" + focus],
  };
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
export function rideSummary({ samples, workout, intervals, ftp }) {
  if (!samples?.length) throw Error("No recorded seconds");
  const metrics = stats(
    samples.map((row) => [1, row[1]]),
    ftp,
  );
  return {
    workout: { ...workout, intervals: intervals ?? workout.intervals },
    samples,
    ftp,
    start: samples[0][0] - 1000,
    elapsedSec: samples.length,
    ...metrics,
    earnedTss: metrics.tss,
  };
}

export function tcx(log) {
  const iso = (ms) => new Date(ms).toISOString();
  const start = iso(log.start);
  const points = log.samples
    .map(
      ([ms, power, hr, rpm]) =>
        `<Trackpoint><Time>${iso(ms)}</Time>${hr ? "<HeartRateBpm><Value>" + hr + "</Value></HeartRateBpm>" : ""}${rpm != null ? "<Cadence>" + Math.min(254, rpm) + "</Cadence>" : ""}<Extensions><TPX xmlns="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Watts>${power}</Watts></TPX></Extensions></Trackpoint>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Biking"><Id>${start}</Id><Lap StartTime="${start}"><TotalTimeSeconds>${log.samples.length}</TotalTimeSeconds><DistanceMeters>0</DistanceMeters><Calories>0</Calories><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Track>${points}</Track></Lap><Notes>Aero indoor ride RPE ${log.rpe}/10</Notes></Activity></Activities></TrainingCenterDatabase>`;
}
