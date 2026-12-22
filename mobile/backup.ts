// Backup and restore: one gzip file with a line of JSON per ride. Only one ride
// is in memory at a time, because 200 long rides are several hundred megabytes.
import type { Row } from "./catalog.ts";
import type { Change, Store } from "./store.ts";
import { Refusal } from "./errors.ts";
import { loadControls } from "../shared/controls.ts";

const VERSION = 1;
/** What the screens keep in localStorage. API keys are never there: they stay in
 * KeyVault.java. Sensors are paired again on a new phone. A new entry needs a
 * check in `readers`. */
const SETTINGS = ["profile", "favorites", "plans", "planMeta", "ftpRescueBanner", "route", "controls"];
/** In the library table while a restore runs, so that the next start can undo one
 * that was cut short, or finish one that was done but for the settings. */
const JOURNAL = "restore";
type Journal = { rides?: string[]; settings?: Record<string, unknown> };

const DAMAGED = "This isn't an Aero backup, or the file is damaged. Nothing was changed.";
// A 12-hour ride is about 20 million characters.
const MAX_LINE = 64_000_000;

type Ride = { id: string; updated: number; data: Record<string, any> };
type Part = { ride?: Ride; workout?: Row; settings?: Record<string, any> };

export type Contents = {
  created: string;
  rides: number;
  /** Rides that this phone doesn't have. */
  newRides: string[];
  workouts: number;
  newWorkouts: number;
  settings: boolean;
  /** Rides and workouts with missing or impossible values. */
  unreadable: number;
};

const saved = (storage: Storage, key: string) => {
  try {
    return JSON.parse(storage.getItem("aero:" + key) ?? "null");
  } catch {
    return null;
  }
};
const workoutsOf = async (store: Store): Promise<Record<string, Row>> =>
  (await store.get("library", "Local")) ?? {};

export type Options = { signal?: AbortSignal; onRide?: (done: number, total: number) => void };

async function* contents(store: Store, storage: Storage, { signal, onRide }: Options) {
  yield { aero: "backup", version: VERSION, created: new Date().toISOString() };
  yield { settings: Object.fromEntries(SETTINGS.map((key) => [key, saved(storage, key)])) };
  for (const workout of Object.values(await workoutsOf(store))) yield { workout };
  const ids = await store.keys("logs");
  for (const [i, id] of ids.entries()) {
    signal?.throwIfAborted();
    const [data, entry] = await Promise.all([store.get("rides", id), store.get("logs", id)]);
    if (data && entry) yield { ride: { id, updated: entry.updated, data } };
    onRide?.(i + 1, ids.length);
  }
}

export function createBackup(
  store: Store,
  storage: Storage,
  options: Options = {},
): ReadableStream<Uint8Array> {
  const lines = contents(store, storage, options);
  const encoder = new TextEncoder();
  const text = new ReadableStream<BufferSource>(
    {
      async pull(controller) {
        const { value, done } = await lines.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
      },
      cancel: async () => void (await lines.return()),
    },
    // Read a ride only when the previous one has been written.
    { highWaterMark: 0 },
  );
  return text.pipeThrough(new CompressionStream("gzip"));
}

// A backup is a file from outside. Anything could be in it, and one wrong type
// can stop a screen from opening. So every value the app uses is checked.
type Check = (value: any) => boolean;
const number =
  (min = -1e9, max = 1e9): Check =>
  (v) =>
    typeof v === "number" && v >= min && v <= max;
const text =
  (max = 1000): Check =>
  (v) =>
    typeof v === "string" && v.length <= max;
const flag: Check = (v) => typeof v === "boolean";
const optional =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const plain: Check = (v) => v === null || number(-1e15, 1e15)(v) || text()(v) || flag(v);
const object: Check = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const list =
  (check: Check, max = 100): Check =>
  (v) =>
    Array.isArray(v) && v.length <= max && v.every(check);
const map =
  (check: Check, key = /^\w{1,40}$/): Check =>
  (v) =>
    object(v) && Object.entries(v).every(([k, value]) => key.test(k) && check(value));

const DAY = /^\d{4}-\d\d-\d\d$/;
const day: Check = (v) => typeof v === "string" && DAY.test(v);
const moment = number(946684800000, 4102444800000); // 2000 to 2100
const amount = optional(number());

/** The fields with a fitting value. A field without a check, for example from a
 * newer version, can only be a plain value. */
function pick(source: any, checks: Record<string, Check>): Record<string, any> {
  return Object.fromEntries(
    Object.entries(object(source) ? source : {}).filter(([key, value]) =>
      (Object.hasOwn(checks, key) ? checks[key] : plain)(value),
    ),
  );
}

const readers: Record<string, (value: any) => unknown> = {
  profile: (v) =>
    pick(v, {
      name: (n) => text(80)(n) && n.trim() !== "",
      riderType: text(100),
      ftp: number(50, 600),
      weightKg: number(20, 300),
      maxHr: number(90, 240),
      restingHr: number(25, 160),
      lthr: number(60, 240),
      ftpToMapRatio: number(0.5, 1),
      cueVolume: number(0, 100),
      smoothing: number(0, 60),
      experience: text(40),
      motionSignal: text(40),
      progressionLevels: map(number(0, 20)),
      levelsFtp: number(50, 600),
      saved: flag,
      imperial: flag,
      audioCues: flag,
      autoStart: flag,
      autoResume: flag,
      autoUploadIntervals: flag,
      mastersMode: flag,
    }),
  favorites: (v) => (list(text(), 20000)(v) ? v : undefined),
  plans: (v) => (map(optional(text()), DAY)(v) ? v : undefined),
  planMeta(v) {
    const { config, phases, dayMeta, ...rest } = object(v) ? v : ({} as any);
    if (!object(config) || !map(plain)(phases)) return undefined;
    if (!map(map(plain), DAY)(dayMeta)) return undefined;
    const days = list(number(0, 6), 7);
    const number28 = number(0, 28);
    return {
      ...pick(rest, {}),
      phases,
      dayMeta,
      config: pick(config, {
        disciplineId: text(40),
        baseStyle: text(40),
        dayMinutes: map(number(0, 600), /^[0-6]$/),
        rideDays: days, // Instead of dayMinutes in a plan by weekly time
        weeklyHours: number(0, 40),
        totalWeeks: number28,
        eventDate: text(10),
        firstWorkoutDay: number(0, 6), // This and restDays are from older plans.
        longRideDays: days,
        restDays: days,
      }),
    };
  },
  ftpRescueBanner: (v) =>
    map(plain)(v) && number(50, 600)(v.suggestedFtp) && text()(v.summary) ? v : undefined,
  // trainer.ts checks these again before it uses them.
  route: (v) => (map(plain)(v) ? v : undefined),
  controls: (v) =>
    object(v) && object(v.workoutMap)
      ? { workoutMap: loadControls({ workoutMap: v.workoutMap }).workoutMap }
      : undefined,
};

function readSettings(source: any): Record<string, any> {
  const result: Record<string, any> = {};
  for (const key of SETTINGS) {
    // null is a setting too: a calendar without a training plan, for example.
    const value = source[key] === null ? null : readers[key](source[key]);
    if (value !== undefined) result[key] = value;
  }
  return result;
}

const sample: Check = (row) =>
  Array.isArray(row) &&
  row.length >= 4 &&
  row.length <= 20 &&
  moment(row[0]) &&
  row.slice(1, 7).every(amount) &&
  (row[7] == null || object(row[7]));

export function readRide(source: any): Ride | null {
  if (!object(source) || !object(source.data)) return null;
  const { id, updated } = source;
  const { samples, workout } = source.data;
  const log = pick(source.data.log, {
    start: moment,
    dateLabel: day,
    seconds: number(0),
    ...Object.fromEntries(
      ["tss", "avgWatts", "ifVal", "rpe", "ftp", "minIntensityPct", "ergBailoutCount",
        "decouplingPct", "rampMapWatts", "rampCalculatedFtp"].map((key) => [key, amount]),
    ),
  });
  if (!text(100)(id) || !/^[\w-]+$/.test(id) || id === "pending" || log.id !== id) return null;
  if (!["start", "dateLabel", "name", "seconds"].every((key) => log[key] != null)) return null;
  if (typeof log.name !== "string" || !number(0, 1e18)(updated)) return null;
  if (!list(sample, 500000)(samples) || !samples.length) return null;
  return { id, updated, data: { samples, workout: object(workout) ? workout : null, log } };
}

const block: Check = (v) =>
  Array.isArray(v) &&
  v.length === 4 &&
  text()(v[0]) &&
  Number.isInteger(v[1]) &&
  number(1, 43200)(v[1]) &&
  number(0.01, 400)(v[2]) &&
  optional(text())(v[3]);

export function readWorkout(v: any): Row | null {
  if (!object(v) || !/^Local:[0-9a-f]{32}$/.test(v.id) || v.source !== "Local") return null;
  const { id, source, name, description, blocks } = v;
  if (!text()(name) || !text(5000)(description)) return null;
  if (!list(block, 1500)(blocks) || !blocks.length) return null;
  if (blocks.reduce((sum: number, b: any) => sum + b[1], 0) > 43200) return null;
  return { id, source, name, description, blocks };
}

async function* lines(file: Blob, signal?: AbortSignal): AsyncGenerator<any> {
  const reader = (file.stream() as ReadableStream<BufferSource>)
    .pipeThrough(new DecompressionStream("gzip") as TransformStream<BufferSource, BufferSource>)
    .pipeThrough(new TextDecoderStream("utf-8", { fatal: true }))
    .getReader();
  let line = "";
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      signal?.throwIfAborted();
      const [rest, ...next] = part.value.split("\n");
      line += rest;
      for (const start of next) {
        yield JSON.parse(line);
        line = start;
      }
      if (line.length > MAX_LINE) throw new Refusal(DAMAGED);
    }
    if (line) throw new Refusal(DAMAGED);
  } catch (e) {
    signal?.throwIfAborted();
    throw e instanceof Refusal ? e : new Refusal(DAMAGED);
  } finally {
    reader.cancel().catch(() => {});
  }
}

/** The header, then every part. `null` is a ride or workout that can't be used. */
async function* read(file: Blob, signal?: AbortSignal): AsyncGenerator<Part | string | null> {
  let started = false;
  for await (const line of lines(file, signal)) {
    if (!started) {
      if (line?.aero !== "backup" || !Number.isInteger(line.version)) throw new Refusal(DAMAGED);
      if (line.version > VERSION)
        throw new Refusal("This backup is from a newer version of Aero. Update the app first.");
      started = true;
      yield text(40)(line.created) ? line.created : "";
    } else if (object(line?.ride)) {
      const ride = readRide(line.ride);
      yield ride && { ride };
    } else if (object(line?.workout)) {
      const workout = readWorkout(line.workout);
      yield workout && { workout };
    } else if (object(line?.settings)) yield { settings: readSettings(line.settings) };
  }
  if (!started) throw new Refusal(DAMAGED);
}

/** Read the whole file and change nothing. */
export async function checkBackup(
  store: Store,
  file: Blob,
  signal?: AbortSignal,
): Promise<Contents> {
  const onPhone = new Set(await store.keys("logs"));
  const local = await workoutsOf(store);
  const rides = new Set<string>();
  const workouts = new Set<string>();
  const result = { created: "", settings: false, unreadable: 0 };
  for await (const part of read(file, signal)) {
    if (typeof part === "string") result.created = part;
    else if (!part) result.unreadable++;
    else if (part.ride) rides.add(part.ride.id);
    else if (part.workout) workouts.add(part.workout.id!);
    else if (part.settings) result.settings = Object.keys(part.settings).length > 0;
  }
  return {
    ...result,
    rides: rides.size,
    newRides: [...rides].filter((id) => !onPhone.has(id)),
    workouts: workouts.size,
    newWorkouts: [...workouts].filter((id) => !(id in local)).length,
  };
}

/** Add what this phone doesn't have. What it has stays, so nothing newer is lost.
 * A ride shows up only once its log is there, and the logs, the workouts and the
 * settings go in together at the end. */
export async function restoreBackup(
  store: Store,
  storage: Storage,
  file: Blob,
  found: Contents,
  { settings, signal, onRide }: Options & { settings: boolean },
) {
  await settleRestore(store, storage);
  const onPhone = new Set(await store.keys("logs"));
  const missing = new Set(found.newRides.filter((id) => !onPhone.has(id)));
  const total = missing.size;
  const journal = (value?: Journal): Change => ({ table: "library", key: JOURNAL, value });
  await store.write([journal({ rides: [...missing] })]);
  try {
    const logs: Change[] = [];
    const workouts: Record<string, Row> = {};
    let next: Record<string, any> | undefined;
    for await (const part of read(file, signal)) {
      if (!part || typeof part === "string") continue;
      if (part.workout) workouts[part.workout.id!] = part.workout;
      if (part.settings && settings) next = part.settings;
      // delete() is false for a ride that is here already, or twice in the file.
      if (part.ride && missing.delete(part.ride.id)) {
        const { id, updated, data } = part.ride;
        await store.write([{ table: "rides", key: id, value: data }]);
        logs.push({ table: "logs", key: id, value: { updated, log: data.log } });
        onRide?.(logs.length, total);
      }
    }
    if (missing.size) throw new Refusal(DAMAGED);
    if (next) next.profile = { ...saved(storage, "profile"), ...next.profile };
    signal?.throwIfAborted();
    await store.write([
      ...logs,
      { table: "library", key: "Local", value: { ...workouts, ...(await workoutsOf(store)) } },
      journal(next && { settings: next }),
    ]);
  } catch (e) {
    // If this fails too, the next start tries again.
    await settleRestore(store, storage).catch(() => {});
    throw e;
  }
  await settleRestore(store, storage);
}

/** Undo a restore that was cut short, or finish one. Runs before the screens start. */
export async function settleRestore(store: Store, storage: Storage) {
  const journal: Journal | undefined = await store.get("library", JOURNAL);
  if (!journal) return;
  const undo: Change[] = [];
  if (journal.settings)
    for (const [key, value] of Object.entries(journal.settings))
      storage.setItem("aero:" + key, JSON.stringify(value));
  else {
    const complete = new Set(await store.keys("logs"));
    for (const id of journal.rides ?? [])
      if (!complete.has(id)) undo.push({ table: "rides", key: id });
  }
  await store.write([...undo, { table: "library", key: JOURNAL }]);
}
