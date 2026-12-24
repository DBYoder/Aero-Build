// After the ride: what was planned against what was done, for each interval, and one plain
// sentence about it. It all comes from the seconds of the ride, so old rides have it too.
import { kindOf, PROGRESS, workRuns } from "./levels.mjs";
import { findIntervals } from "./outside.mjs";

const hasPower = (row) => Number.isFinite(row[1]);
const mean = (list) => (list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null);
const zoneOf = (pct) => [55, 75, 90, 105, 120, 150].findIndex((top) => pct <= top) + 1 || 7;
/** A trainer needs some seconds to get to a new target. */
const SETTLE = 10;
/** An interval with less than this share of its power wasn't held. */
const HELD = 0.95;

/** The seconds of a workout, each with its planned % of FTP. */
const seconds = (intervals) => intervals.flatMap((b) => Array.from({ length: b.durationSec }, () => b.pctFtp));

/** The ride in blocks of the same planned power, as { at, seconds, pct, rows }. `pct` is
 * what the workout has, before the rider changed its intensity. */
function ridden(samples, workout, ftp) {
  const plan = seconds(workout.intervals);
  const blocks = [];
  samples.forEach((row, i) => {
    // Rides from before 0.4.8 have no targets, and then the workout knows.
    const known = row[5] > 0 && row[6] > 0;
    const intensity = known ? row[6] : 100;
    const pct = known ? row[5] / (ftp * intensity * 1e-4) : (plan[i] ?? 0);
    const last = blocks.at(-1);
    // Targets are whole watts, so the same block can differ a little.
    if (last && Math.abs(last.pct - pct) < 0.6 + 60 / ftp) last.rows.push(row);
    else blocks.push({ at: i, pct, rows: [row] });
  });
  return blocks.map((block) => ({ ...block, seconds: block.rows.length }));
}

/** What the rider did in some rows: power after the first seconds, and the heart rate at
 * the end, when it has followed the power. */
function measure(rows, pct, ftp) {
  const held = rows.length >= 30 ? rows.slice(SETTLE) : rows;
  const target = (row) => (row[5] > 0 ? row[5] : (pct * ftp) / 100);
  const watts = mean(held.filter(hasPower).map((row) => row[1]));
  const beats = rows.length >= 60 ? rows.slice(rows.length >> 1).map((row) => row[2]).filter((bpm) => bpm > 40 && bpm < 240) : [];
  return {
    target: Math.round(mean(held.map(target))),
    watts: watts == null ? null : Math.round(watts),
    hr: beats.length ? Math.round(mean(beats)) : null,
  };
}

/** The ridden power as [second, watts], in at most 360 points. */
function lineOf(samples, total) {
  const step = Math.max(1, Math.ceil(total / 360));
  const line = [];
  for (let i = 0; i < samples.length; i += step) {
    const part = samples.slice(i, i + step).filter(hasPower);
    if (part.length) line.push([i + step / 2, mean(part.map((row) => row[1]))]);
  }
  return line;
}

/** A ride of another app, which has the intervals of its workout anywhere. */
function reviewOutside(samples, workout, ftp) {
  const kind = kindOf(workout);
  const all = PROGRESS[kind] && !workout.isRampTest ? findIntervals(samples, workout, ftp) : [];
  const found = all.filter(Boolean);
  const intervals = found.map(({ at, seconds: time, pct, share }) => {
    const { hr } = measure(samples.slice(at, at + time), pct, ftp);
    const target = Math.round((pct * ftp) / 100);
    return { seconds: time, target, watts: Math.round((pct * ftp * share) / 100), hr, intensity: 100, held: time < 60 ? null : share >= HELD };
  });
  const chart = [];
  const add = (durationSec, pctFtp, from) => {
    const watts = mean(samples.slice(from, from + durationSec).filter(hasPower).map((row) => row[1]));
    if (durationSec) chart.push({ name: "Planned", durationSec, pctFtp, zone: zoneOf(pctFtp), did: Math.round(watts ?? 0), free: !pctFtp });
  };
  let at = 0;
  for (const interval of found) {
    add(interval.at - at, 0, at);
    add(interval.seconds, interval.pct, interval.at);
    at = interval.at + interval.seconds;
  }
  // An easy ride has one power, its usual one.
  add(samples.length - at, all.length ? 0 : 100 * workout.ifVal, at);
  const total = workout.durationSec;
  const text = !all.length
    ? `You rode ${minutes(samples.length)} minutes. ${minutes(total)} were planned.`
    : !found.length
      ? "The planned intervals aren’t in this ride."
      : found.length < all.length
        ? `This ride has ${found.length} of the ${all.length} planned intervals.`
        : `This ride has ${all.length === 1 ? "the planned interval" : `all ${all.length} planned intervals`}.`;
  return { kind, intervals, wanted: all.length, full: found.length, total, ridden: samples.length, chart, line: lineOf(samples, samples.length), text };
}

/** `log` only matters for a ride from another app. */
export function reviewRide({ samples, workout, ftp, log }) {
  if (!samples?.length || !workout?.intervals?.length || !(ftp > 0)) return null;
  // The connection may drop for some seconds, but without most of the power there's nothing to say.
  if (workout.isTrainerTest || samples.filter(hasPower).length < 0.9 * samples.length) return null;
  if (log?.outside) return reviewOutside(samples, workout, ftp);
  const blocks = ridden(samples, workout, ftp);
  const kind = kindOf(workout);
  const floor = workout.isRampTest ? null : PROGRESS[kind]?.floor;
  const plan = seconds(workout.intervals);
  const total = plan.length;
  // Whether the rider went through the workout from its start, without skipping any of it.
  const straight = blocks.every((block) =>
    [block.at, block.at + block.seconds - 1].every((i) => Math.abs((plan[i] ?? -99) - block.pct) < 1.2 + 120 / ftp),
  );

  const wanted = floor ? workRuns(workout.intervals.map((b) => ({ seconds: b.durationSec, pct: b.pctFtp })), floor) : [];
  const shortest = Math.min(...wanted.map(([, time]) => time));
  const did = straight ? wanted.map(([at, time]) => [at, Math.min(time, samples.length - at)]) : workRuns(floor ? blocks : [], floor);
  const full = did.filter(([, time], i) => time >= 0.9 * (straight ? wanted[i][1] : shortest)).length;
  // One that had just begun when the rider stopped, or skipped it, says nothing.
  const intervals = did.filter(([, time]) => time >= Math.min(30, 0.5 * shortest)).map(([at, time]) => {
    const rows = samples.slice(at, at + time);
    const { target, watts, hr } = measure(rows, mean(plan.slice(at, at + time)) ?? 0, ftp);
    const intensity = Math.round(mean(rows.map((row) => (row[6] > 0 ? row[6] : 100))));
    // Some are too short to judge, when a trainer needs seconds to get there.
    return { seconds: time, target, watts, hr, intensity, held: time < 60 || watts == null ? null : watts >= target * HELD };
  });

  let before = 0;
  const rest = (straight ? workout.intervals : []).flatMap((b) => {
    const left = before + b.durationSec - Math.max(before, samples.length);
    before += b.durationSec;
    return left > 0 ? [{ name: b.name, durationSec: left, pctFtp: b.pctFtp, zone: b.zone, missed: true }] : [];
  });

  const chart = blocks.map((block) => {
    const { target, watts } = measure(block.rows, block.pct, ftp);
    const pctFtp = (100 * target) / ftp;
    return { name: "Planned", durationSec: block.seconds, pctFtp, zone: zoneOf(pctFtp), did: watts };
  });
  const line = lineOf(samples, Math.max(samples.length, total));
  const review = { kind, intervals, wanted: wanted.length, full: Math.min(full, wanted.length), total, ridden: samples.length, chart: [...chart, ...rest], line };
  return { ...review, text: sentence(review, samples, workout, ftp) };
}

const minutes = (seconds) => Math.round(seconds / 60);
const times = (n) => (n === 1 ? "interval" : "intervals");

/** How much less power there was for each heartbeat in the second half, in %. The first ten
 * minutes don't count, and neither does a ride that has different halves. */
function drift(samples, ftp) {
  const rows = samples.slice(600).filter((row) => row[1] > 0.3 * ftp && row[2] > 40 && row[2] < 240);
  if (rows.length < 1800 || rows.length < 0.8 * (samples.length - 600)) return null;
  const half = rows.length >> 1;
  const [first, second] = [rows.slice(0, half), rows.slice(half)].map((part) => [mean(part.map((r) => r[1])), mean(part.map((r) => r[2]))]);
  if (Math.abs(second[0] / first[0] - 1) > 0.05) return null;
  return 100 * (1 - second[0] / second[1] / (first[0] / first[1]));
}

/** One sentence: the most useful thing to know about this ride. */
function sentence({ intervals, wanted, full, total, ridden }, samples, workout, ftp) {
  if (workout.isRampTest) return "";
  const early = ridden < 0.9 * total;
  if (!intervals.length || !wanted) {
    if (wanted) return "You stopped before the intervals.";
    if (ridden < 60) return "You rode less than a minute.";
    if (early) return `You rode ${minutes(ridden)} of ${minutes(total)} minutes.`;
    const { target, watts } = measure(samples, 0, ftp);
    if (samples.every((row) => row[5] > 0) && watts > target * 1.1)
      return `You rode ${Math.round(100 * (watts / target - 1))}% harder than planned. Easy rides work best easy.`;
    const intensity = mean(samples.map((row) => (row[6] > 0 ? row[6] : 100)));
    if (intensity > 110) return `You turned the power up to ${Math.round(intensity)}%. Easy rides work best easy.`;
    const more = drift(samples, ftp);
    if (more != null && more <= 3) return "Your heart rate stayed steady all the way.";
    if (more > 8) return "Your heart rate rose in the second half. Heat, thirst or tired legs do that.";
    return "You rode it as planned.";
  }
  if (!full) return wanted > 1 && intervals.length > 1 ? "You cut the intervals short." : "You stopped during the interval.";
  if (full < wanted) return `You finished ${full} of ${wanted} ${times(wanted)}.`;
  const all = wanted === 1 ? "the interval" : wanted === 2 ? "both intervals" : `all ${wanted} intervals`;
  const held = intervals.every((interval) => interval.held != null) ? "held" : "finished";
  const low = intervals.filter((interval) => interval.held === false);
  if (low.length) {
    const { target, watts } = low.at(-1);
    const less = Math.round(100 * (1 - watts / target));
    if (intervals.length === 1) return `Your power was ${less}% under the target.`;
    if (low.length === 1) return `Interval ${intervals.indexOf(low[0]) + 1} was ${less}% under its target. You held the other${intervals.length > 2 ? "s" : " one"}.`;
    return `${low.length === intervals.length ? (low.length === 2 ? "Both" : "All") : `${low.length} of ${intervals.length}`} intervals were under their target, the last one by ${less}%.`;
  }
  const eased = intervals.filter((interval) => interval.intensity <= 97);
  if (eased.length === intervals.length) return `You turned the power down to ${eased.at(-1).intensity}% and ${held} ${all}.`;
  if (eased.length)
    return `You finished ${all}, with less power in ${eased.length === 1 ? `interval ${intervals.indexOf(eased[0]) + 1}` : `${eased.length} of them`}.`;
  if (intervals.every((interval) => interval.intensity >= 103))
    return `You turned the power up to ${intervals.at(-1).intensity}% and ${held} ${all}.`;
  // The heart needs about three minutes to follow.
  const beats = intervals.filter((interval) => interval.seconds >= 240 && interval.hr);
  if (beats.length === intervals.length && intervals.length > 1) {
    const more = beats.at(-1).hr - beats[0].hr;
    if (more <= 3) return `You ${held} ${all}, and your heart rate stayed steady.`;
    if (more >= 10) return `You ${held} ${all}. Your heart rate was ${more} beats higher in the last one.`;
  }
  return `You ${held} ${all}.`;
}

/** The intervals as rows of a table. Many equal ones become one row. */
export function intervalRows(intervals, most = 6) {
  if (intervals.length <= most) return intervals.map((interval) => ({ ...interval, count: 1 }));
  const groups = [];
  for (const interval of intervals) {
    const alike = groups.find(([first]) => Math.abs(first.seconds - interval.seconds) <= 2 && Math.abs(first.target - interval.target) <= 2 && first.held === interval.held && (first.watts == null) === (interval.watts == null));
    if (alike) alike.push(interval);
    else groups.push([interval]);
  }
  return groups.map((group) => {
    const beats = group.map((interval) => interval.hr).filter(Boolean);
    return {
      ...group[0],
      count: group.length,
      watts: group[0].watts == null ? null : Math.round(mean(group.map((interval) => interval.watts))),
      hr: beats.length ? Math.round(mean(beats)) : null,
    };
  });
}
