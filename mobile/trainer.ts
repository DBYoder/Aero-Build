// Port of trainer.py: source routing, sensor setup and trainer control with the
// same safety rules. Zwift controllers are not here.
import {
  PROFILES,
  PowerBuffer,
  PowerMatch,
  type RoleFrame,
} from "./powermatch.ts";
import {
  BIKE,
  CONTROL,
  CSC,
  FEATURE,
  HEART,
  METER_ROLES,
  POWER,
  ROLES,
  Revolutions,
  bikeData,
  control as frame,
  ftmsFeatures,
  heartRate,
  sensorProfile,
  type Readings,
} from "./protocol.ts";
import { pyRound, pyRound1 } from "./pymath.ts";

/** One connected Bluetooth device. */
export interface Link {
  readonly address: string;
  readonly isConnected: boolean;
  has(characteristic: string): boolean;
  read(characteristic: string): Promise<Uint8Array>;
  /** Write with response. */
  write(characteristic: string, data: Uint8Array): Promise<void>;
  notify(characteristic: string, listener: (data: Uint8Array) => void): Promise<void>;
  disconnect(): Promise<void>;
}

export interface Advert {
  address: string;
  name?: string;
  uuids: string[];
  rssi?: number;
}

/** The phone's Bluetooth adapter. */
export interface Radio {
  scan(seconds: number): Promise<Advert[]>;
  connect(address: string, lost: () => void): Promise<Link>;
}

/** One ANT+ sensor. The radio reads its pages, so it has no characteristics. */
export interface AntLink {
  readonly address: string;
  readonly isConnected: boolean;
  /** Known after the first identification page. */
  maker: string;
  /** What an FE-C trainer reports, and whether it was asked. */
  capabilities: Record<string, boolean> | null;
  probed: boolean;
  /** The bytes that take resistance off, for the native guard. */
  readonly release: Uint8Array;
  /** Send an FE-C target and wait until the trainer confirms it. */
  send(mode: string, value: number): Promise<void>;
  requestPage(page: number): Promise<void>;
  disconnect(): Promise<void>;
}

/** An ANT+ stick in the phone's USB port. */
export interface AntRadio {
  present: boolean;
  /** Whether Android lets Aero use it. */
  allowed: boolean;
  error: string;
  links: Record<string, AntLink>;
  discover(): Promise<Record<string, Record<string, unknown>>>;
  /** `ask` may show Android's permission question. */
  subscribe(
    kind: string,
    address: string,
    wheel: () => number,
    receive: (link: AntLink, values: Readings) => void,
    ask: boolean,
  ): Promise<AntLink>;
  maintain(busy: boolean): Promise<void>;
}

const isAnt = (link: Link | AntLink | undefined): link is AntLink =>
  link !== undefined && "requestPage" in link;

/** A message for the rider, like ValueError in the Python service. */
export class Refusal extends Error {
  name = "Refusal";
}

export const SETUP_WINDOW = 20 * 60;
export const SIGNAL_MAX_AGE = 4;
export const CONTROL_MAX_AGE = 4;

const ROLE_KINDS = [
  "trainer",
  "belt",
  ...METER_ROLES,
  "combined",
  "cadence",
  "speed",
];

export class Mutex {
  locked = false;
  tail: Promise<unknown> = Promise.resolve();
  run<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.tail.then(async () => {
      this.locked = true;
      try {
        return await fn();
      } finally {
        this.locked = false;
      }
    });
    this.tail = result.catch(() => {});
    return result;
  }
}

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expiry = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error("Timed out");
      e.name = "TimeoutError";
      reject(e);
    }, ms);
  });
  return Promise.race([work, expiry]).finally(() => clearTimeout(timer));
}

type Route = {
  watts: string;
  rpm: string;
  kph: string;
  hr: string;
  mode: string;
  sensitivity: string;
  level: number;
  wheel: number;
};

export type Status = Record<string, unknown>;

/** Power per role since the previous heartbeat, plus durationMs. */
export type PowerFrame = Record<string, RoleFrame | number>;

export class Trainer {
  radio: Radio;
  ant: AntRadio | null = null;
  clock: () => number;
  clients: Record<string, Link | AntLink> = {};
  listing: Record<string, Record<string, unknown>> = {};
  samples: Record<string, [number, number]> = {};
  powerBuffers: Record<string, PowerBuffer> = {};
  frameStart: number | null = null;
  subSamples: Record<string, [number, number]> = {};
  lock = new Mutex();
  setup = new Mutex();
  pending: ((code: number) => void) | null = null;
  op = 0;
  target: number | null = null;
  owner: string | null = null;
  last = 0;
  route: Route = {
    watts: "trainer",
    rpm: "auto",
    kph: "auto",
    hr: "auto",
    mode: "erg",
    sensitivity: "balanced",
    level: 0,
    wheel: 2105,
  };
  wheel = 2.105;
  match = new PowerMatch();
  /** Trainer watts, meter watts and age in ms of the last aligned pair. */
  matchPair: [number, number, number] | null = null;
  /** Owner, trainer address, meter role and meter address of the learned bias. */
  matchContext: [string, string, string, string] | null = null;
  alert = "";
  releaseUnconfirmed = false;
  errors: Record<string, string> = {};
  wanted: Record<string, string> = {};
  features: Record<string, boolean> = {};
  connecting = new Set<string>();
  failedSetup = new Set<string>();
  nextRetry: Record<string, number> = {};
  waitingSince: Record<string, number> = {};
  sent: number | null = null;
  /** Releases the trainer if this code stops running (RideGuard.java). */
  guard: { hold(address: string, message?: Uint8Array): void; letGo(): void } = {
    hold() {},
    letGo() {},
  };
  antTime = 0;

  constructor(radio: Radio, clock: () => number = () => performance.now() / 1000) {
    this.radio = radio;
    this.clock = clock;
  }

  async scan(protocol = "ble") {
    if (this.owner) throw new Refusal("Pause before scanning");
    const ant = protocol === "ant";
    if (ant && !this.ant) throw new Refusal("ANT+ needs the Android app");
    const rows: Record<string, Record<string, unknown>> = ant
      ? await this.ant!.discover()
      : {};
    for (const advert of ant ? [] : await this.radio.scan(6)) {
      const roles = [
        ...new Set(
          advert.uuids.map((u) => ROLES[u.toLowerCase()]).filter(Boolean),
        ),
      ].sort();
      if (!roles.length && !advert.name) continue;
      const previous = (rows[advert.address]?.roles as string[]) ?? [];
      rows[advert.address] = {
        name: advert.name || advert.address,
        roles: [...new Set([...roles, ...previous])].sort(),
        source: "Live",
        rssi: advert.rssi ?? null,
      };
    }
    // Never offer a sleeping, remembered device as a current scan result.
    const assigned = new Set(Object.values(this.wanted));
    for (const key of Object.keys(this.listing))
      if (key.startsWith("ant:") === ant && !(key in rows) && !assigned.has(key))
        delete this.listing[key];
    Object.assign(this.listing, rows);
    return rows;
  }

  configure(route: Partial<Route>) {
    if (this.owner || this.lock.locked || this.setup.locked)
      throw new Refusal("Pause before changing sources");
    if (
      !route ||
      typeof route !== "object" ||
      Object.keys(route).some((k) => !(k in this.route))
    )
      throw new Refusal("Invalid sensor settings");
    const r = { ...this.route, ...route };
    if (typeof r.level !== "number" || !Number.isInteger(r.wheel))
      throw new Refusal("Invalid level or wheel circumference");
    const allowed: Record<string, string[]> = {
      watts: ["trainer", ...METER_ROLES, "rpm", "kph"],
      rpm: ["auto", ...METER_ROLES, "trainer", "combined", "cadence"],
      hr: ["auto", "belt", "trainer"],
      kph: ["auto", ...METER_ROLES, "trainer", "speed", "combined"],
      mode: ["erg", "free", "match", "grade", "resistance"],
      sensitivity: Object.keys(PROFILES),
    };
    for (const [k, options] of Object.entries(allowed))
      if (!options.includes((r as Record<string, unknown>)[k] as string))
        throw new Refusal("Unknown source");
    if (!(500 <= r.wheel && r.wheel <= 3000))
      throw new Refusal("Enter wheel circumference in mm (500–3000)");
    if (r.mode !== "free" && ["rpm", "kph"].includes(r.watts)) {
      if (route.watts && ["rpm", "kph"].includes(route.watts))
        throw new Refusal("Recording without power requires Free ride");
      r.watts = "trainer";
    }
    if (r.mode === "match" && !(METER_ROLES as readonly string[]).includes(r.watts))
      r.watts = METER_ROLES.find((k) => k in this.clients) ?? "power";
    if (r.mode === "resistance" && !(0 <= r.level && r.level <= 100))
      throw new Refusal("Resistance must be 0–100%");
    if (r.mode === "grade" && !(-10 <= r.level && r.level <= 15))
      throw new Refusal("Grade must be −10 to 15%");
    const changed = (["mode", "watts", "sensitivity"] as const).some(
      (k) => r[k] !== this.route[k],
    );
    this.route = r;
    if (changed) this.resetMatch();
    this.wheel = r.wheel / 1000;
  }

  deviceName(link: Link | AntLink): string {
    const name = (this.listing[link.address]?.name as string) ?? link.address;
    const maker = isAnt(link) ? link.maker : "";
    return maker && !name.startsWith(maker) ? `${maker} • ${name}` : name;
  }

  status(): Status {
    const now = this.clock();
    const devices: Record<string, string> = {};
    for (const [k, c] of Object.entries(this.clients))
      if (c.isConnected) devices[k] = this.deviceName(c);
    const raw: Record<string, Readings> = {};
    const ages: Record<string, number> = {};
    for (const [key, [v, t]] of Object.entries(this.samples)) {
      if (now - t >= SIGNAL_MAX_AGE) continue;
      const [kind, metric] =
        key === "belt"
          ? ["belt", "hr"]
          : key.includes(".")
            ? key.split(".")
            : ["trainer", key];
      if (kind in devices) {
        (raw[kind] ??= {})[metric as keyof Readings] = v;
        ages[`${kind}|${metric}`] = pyRound((now - t) * 1000);
      }
    }
    const values: Record<string, number> = {};
    const sources: Record<string, string> = {};
    const priorities: Record<string, string[]> = {
      watts: ["trainer"],
      rpm: ["cadence", "combined", "power", "trainer"],
      hr: ["belt", "trainer"],
      kph: ["speed", "combined", "trainer", "power"],
    };
    for (const [metric, priority] of Object.entries(priorities)) {
      const choice = this.route[metric as keyof Route] as string;
      if (metric === "watts" && ["rpm", "kph"].includes(choice)) continue;
      // Only Automatic may substitute another device. A pinned source
      // that drops out must leave a gap instead of inventing continuity.
      for (const kind of choice === "auto" ? priority : [choice]) {
        const reading = raw[kind]?.[metric as keyof Readings];
        if (reading !== undefined) {
          values[metric] = reading;
          sources[metric] = kind;
          break;
        }
      }
    }
    const waiting: Record<string, number> = {};
    for (const [k, t] of Object.entries(this.waitingSince))
      if (!(k in devices) && k in this.wanted)
        waiting[k] = Math.max(0, pyRound(SETUP_WINDOW - now + t));
    const powerAgeMs: Record<string, number> = {};
    for (const kind of ["trainer", ...METER_ROLES])
      if (`${kind}|watts` in ages) powerAgeMs[kind] = ages[`${kind}|watts`];
    const ageMs: Record<string, number> = {};
    for (const [m, k] of Object.entries(sources)) ageMs[m] = ages[`${k}|${m}`];
    const { trainer } = this.clients;
    if (isAnt(trainer) && trainer.capabilities) this.features = trainer.capabilities;
    return {
      ...values,
      waiting,
      setupSeconds: SETUP_WINDOW,
      devices,
      raw,
      sources,
      powerAgeMs,
      matchPhase: this.route.mode === "match" ? this.match.phase : null,
      matchPair: this.matchPair,
      ageMs,
      route: this.route,
      features: this.features,
      target: this.target,
      owner: Boolean(this.owner),
      ant: this.ant?.present ?? false,
      antError: this.ant?.error ?? "",
      controllers: [],
      inputError: "",
      alert: this.releaseUnconfirmed
        ? "Release not confirmed. Check the trainer before continuing."
        : this.alert,
      releaseUnconfirmed: this.releaseUnconfirmed,
      errors: this.errors,
      connecting: [...this.connecting].sort(),
      manualRetry: [...this.failedSetup]
        .filter((k) => this.nextRetry[k] === Infinity)
        .sort(),
      wanted: this.wanted,
    };
  }

  store(kind: string, values: Readings, channel = "") {
    const now = this.clock();
    const limits: Record<string, number> = { kph: 200, rpm: 260, watts: 5000 };
    for (const [key, v] of Object.entries(values)) {
      if (v === undefined || v === null) continue;
      if (key in limits && !(0 <= v && v <= limits[key])) continue;
      if (key === "hr" && !(0 < v && v < 255)) continue;
      if (kind === "trainer" && channel) {
        this.subSamples[`${channel}|${key}`] = [v, now];
        // A KICKR can publish both FTMS and Cycling Power. Alternating
        // streams can mix different reporting delays and smoothing.
        if (channel === "power" && key === "watts") {
          const ftms = this.subSamples[`ftms|${key}`];
          if (ftms && now - ftms[1] < 1.8) continue;
        }
        if ((key === "rpm" || key === "kph") && v === 0) {
          const otherLive = Object.entries(this.subSamples).some(
            ([name, [ov, ot]]) => {
              const [ch, mk] = name.split("|");
              return mk === key && ch !== channel && ov > 0 && now - ot < SIGNAL_MAX_AGE;
            },
          );
          if (otherLive) continue;
        }
      }
      const field =
        kind === "trainer" ? key : kind === "belt" ? "belt" : `${kind}.${key}`;
      this.samples[field] = [v, now];
      if (key === "watts")
        (this.powerBuffers[kind] ??= new PowerBuffer()).add(now, v);
    }
  }

  update(data: Uint8Array) {
    try {
      this.store("trainer", bikeData(data), "ftms");
    } catch {
      this.errors.trainer = "Incomplete Indoor Bike Data packet";
    }
  }

  pulse(data: Uint8Array) {
    const hr = heartRate(data);
    if (hr !== undefined) this.store("belt", { hr });
  }

  response(data: Uint8Array) {
    if (this.pending && data.length >= 3 && data[0] === 128 && data[1] === this.op) {
      const resolve = this.pending;
      this.pending = null;
      resolve(data[2]);
    }
  }

  lost(kind: string, link: Link | AntLink) {
    if (this.clients[kind] !== link) return;
    this.waitingSince[kind] ??= this.clock();
    this.errors[kind] = "Signal lost • reconnecting";
  }

  async notify(kind: string, link: Link, characteristic: string, callback: (d: Uint8Array) => void) {
    // Only the current assignment can supply measurements or acknowledge a write.
    await link.notify(characteristic, (data) => {
      if (this.clients[kind] === link && link.isConnected) callback(data);
    });
  }

  async subscribe(kind: string, link: Link) {
    const required = {
      trainer: BIKE,
      belt: HEART,
      power: POWER,
      combined: CSC,
      speed: CSC,
      cadence: CSC,
    }[sensorProfile(kind)]!;
    if (!link.has(required)) {
      if (link.has(POWER))
        throw new Refusal(
          "This device offers Cycling Power. Connect as Power meter and choose Free ride for an uncontrolled trainer.",
        );
      throw new Refusal(`No ${kind} service. Select the role matching the device.`);
    }
    if (kind === "trainer") {
      await this.notify(kind, link, BIKE, (d) => this.update(d));
      if (!link.has(CONTROL)) {
        this.features = { erg: false, grade: false, resistance: false };
        return;
      }
      await this.notify(kind, link, CONTROL, (d) => this.response(d));
      if (link.has(FEATURE)) {
        const data = await link.read(FEATURE).catch(() => new Uint8Array());
        this.features = ftmsFeatures(data) ?? this.features;
      }
      if (link.has(POWER))
        await this.subscribeMeter(link, kind, POWER, "power").catch(() => {});
      if (link.has(CSC))
        await this.subscribeMeter(link, kind, CSC, "csc").catch(() => {});
    } else if (kind === "belt") {
      await this.notify(kind, link, HEART, (d) => this.pulse(d));
    } else {
      await this.subscribeMeter(link, kind, required);
    }
  }

  async subscribeMeter(link: Link, kind: string, characteristic: string, channel = "") {
    const counter = new Revolutions();
    await this.notify(kind, link, characteristic, (data) => {
      try {
        this.store(
          kind,
          counter.parse(data, characteristic === POWER, this.wheel, this.clock()),
          channel,
        );
      } catch {
        this.errors[kind] = "Invalid cycling measurement";
      }
    });
  }

  resetMatch() {
    this.matchContext = null;
    this.matchPair = null;
    this.match = new PowerMatch(this.route.sensitivity);
  }

  clearSamples(kind: string, preserveFeatures = false) {
    delete this.powerBuffers[kind];
    if (kind === "trainer" || kind === this.route.watts) {
      this.matchPair = null;
      this.match.pause();
    }
    if (kind === "trainer") {
      if (!preserveFeatures) this.features = {};
      this.subSamples = {};
    }
    for (const key of Object.keys(this.samples))
      if (
        key.startsWith(kind + ".") ||
        key === kind ||
        (kind === "trainer" && !key.includes(".") && key !== "belt")
      )
        delete this.samples[key];
  }

  async connect(kind: string, address: string, auto = false) {
    if (kind === "playLeft" || kind === "playRight")
      throw new Refusal("Zwift controllers are not available on Android yet");
    if (!ROLE_KINDS.includes(kind)) throw new Refusal("Select a sensor role");
    if (this.owner || this.lock.locked || this.setup.locked)
      throw new Refusal("Wait for pause or connection to finish");
    if (address && Object.entries(this.wanted).some(([k, a]) => a === address && k !== kind))
      throw new Refusal(
        "Device already assigned. Choose it from the source selectors instead.",
      );
    const ant = address.startsWith("ant:") ? this.ant : null;
    if (ant && !(this.listing[address]?.roles as string[])?.includes(sensorProfile(kind)))
      throw new Refusal("Choose a compatible ANT+ device");
    return this.setup.run(async () => {
      const start = this.clock();
      if (!auto) {
        delete this.waitingSince[kind];
        delete this.nextRetry[kind];
        this.failedSetup.delete(kind);
      }
      this.connecting.add(kind);
      delete this.errors[kind];
      let link: Link | AntLink | null = null;
      try {
        const old = this.clients[kind];
        delete this.clients[kind];
        if (!auto) delete this.wanted[kind];
        if (old) await old.disconnect().catch(() => {});
        this.clearSamples(kind);
        const matched = kind === "trainer" || kind === this.route.watts;
        if (!address) {
          if (matched) this.resetMatch();
          return;
        }
        if (ant)
          link = await ant.subscribe(
            kind,
            address,
            () => this.wheel,
            (source, values) => {
              if (this.clients[kind] === source) this.store(kind, values);
            },
            !auto,
          );
        else {
          if (!(address in this.listing)) throw new Refusal("Scan Bluetooth again");
          const device = await within(
            48000,
            this.radio.connect(address, () => link && this.lost(kind, link)),
          );
          link = device;
          await this.subscribe(kind, device);
          if (!link.isConnected) throw Error("Disconnected during setup");
        }
        // The same devices keep their learned bias across a reconnect.
        if (
          matched &&
          this.matchContext &&
          link.address !== this.matchContext[kind === "trainer" ? 1 : 3]
        )
          this.resetMatch();
        this.failedSetup.delete(kind);
        this.clients[kind] = link;
        this.wanted[kind] = address;
        // An ANT+ channel is open before its sensor has been heard.
        if (link.isConnected) delete this.waitingSince[kind];
        else this.waitingSince[kind] ??= start;
      } catch (e) {
        if (link) await link.disconnect().catch(() => {});
        const err = e as Error;
        if (auto || !(ant || err instanceof Refusal)) {
          // Allow one automatic retry of a failed initial setup.
          this.wanted[kind] = address;
          this.waitingSince[kind] ??= start;
          if (!auto) this.failedSetup.add(kind);
          const exhausted = auto && this.failedSetup.has(kind);
          this.nextRetry[kind] = exhausted
            ? Infinity
            : this.clock() + (auto ? 30 : 15);
          this.errors[kind] = ant
            ? "Waiting for ANT+ • check the USB receiver"
            : exhausted
              ? "Bluetooth setup failed twice • choose Retry or disconnect"
              : "Waiting for Bluetooth • wake the sensor and free its Bluetooth connection";
          return;
        }
        this.errors[kind] = err.message;
        throw err;
      } finally {
        this.connecting.delete(kind);
      }
    });
  }

  /** Reconnect assigned sensors that dropped out. Call every few seconds. */
  async maintain() {
    await this.ant?.maintain(this.owner !== null || this.lock.locked);
    const now = this.clock();
    for (const [kind, address] of Object.entries(this.wanted)) {
      if (this.owner || this.lock.locked || this.setup.locked) return;
      const link = this.clients[kind];
      if (link?.isConnected) {
        if (isAnt(link) && kind === "trainer" && !link.capabilities && !link.probed) {
          // Read-only, requested once after finding a real trainer. Older FE-C
          // devices may not answer. Lack of this optional information must
          // never fail or release a ride.
          link.probed = true;
          await link.requestPage(54).catch(() => {});
          if (this.clients[kind] !== link || this.owner) return;
        }
        if (kind in this.waitingSince) {
          delete this.waitingSince[kind];
          delete this.errors[kind];
        }
        continue;
      }
      const since = (this.waitingSince[kind] ??= now);
      if (now - since >= SETUP_WINDOW) {
        await this.connect(kind, "").catch(() => {});
        this.errors[kind] = "No signal for 20 minutes • scan to reconnect";
        continue;
      }
      if (now < (this.nextRetry[kind] ?? 0)) continue;
      if (this.ant && address.startsWith("ant:")) {
        // A full tracking channel with infinite search handles sensor sleep.
        // Rebind only if the USB receiver itself has disappeared and returned.
        if (!this.ant.present || kind in this.ant.links) continue;
        if (!this.ant.allowed) {
          this.errors[kind] = "Tap Scan ANT+ to let Aero use the USB receiver again";
          continue;
        }
      }
      this.nextRetry[kind] = now + 15;
      await this.connect(kind, address, true).catch(() => {});
    }
  }

  async command(op: number, data: Uint8Array) {
    const link = this.clients.trainer;
    if (!link || isAnt(link))
      throw new Refusal("Trainer signal missing. Check Connections.");
    this.op = op;
    const acknowledged = new Promise<number>((resolve) => (this.pending = resolve));
    const result = await within(
      3000,
      link.write(CONTROL, data).then(() => acknowledged),
    ).finally(() => (this.pending = null));
    if (result !== 1)
      throw new Refusal(`Trainer rejected command ${op} (result ${result})`);
  }

  async stop({ pause = false } = {}) {
    try {
      if (this.owner && this.route.mode !== "free") {
        const link = this.clients.trainer;
        if (isAnt(link)) await link.send("resistance", 0);
        else await this.command(8, frame.stop());
        this.releaseUnconfirmed = false;
        this.guard.letGo();
      }
    } catch (e) {
      this.releaseUnconfirmed = true;
      throw e;
    } finally {
      this.owner = this.target = this.sent = null;
      this.frameStart = null;
      this.matchPair = null;
      if (pause && !this.releaseUnconfirmed) this.match.pause();
      else this.resetMatch();
    }
  }

  powerFrame(state: Record<string, any>, now: number): PowerFrame | null {
    const start = this.frameStart;
    this.frameStart = now;
    if (start === null) return null;
    const result: PowerFrame = {};
    for (const [role, buffer] of Object.entries(this.powerBuffers))
      if (state.raw[role]?.watts !== undefined)
        result[role] = buffer.frame(start, now);
    result.durationMs = pyRound(1000 * (now - start));
    return result;
  }

  matchedTarget(target: number, state: Record<string, any>, now: number): number {
    const role = this.route.watts;
    let trainer: number | undefined = state.raw.trainer.watts;
    if (trainer === undefined)
      throw new Refusal("PowerMatch needs both trainer and meter watts");
    let meter: number = state.watts;
    const stamps: [number, number] = [
      this.samples.watts[1],
      this.samples[`${role}.watts`][1],
    ];
    // End both integrations at the older notification. Never extrapolate
    // a lagging sensor to the newer one, or learn from a stale pair.
    const end = Math.min(...stamps);
    const [a, b] = ["trainer", role].map(
      (k) => this.powerBuffers[k]?.average(end - 1, end) ?? null,
    );
    const aligned = a !== null && b !== null && Math.min(trainer, meter) >= 30;
    this.matchPair = null;
    if (aligned) {
      [trainer, meter] = [a, b];
      this.matchPair = [
        pyRound1(trainer),
        pyRound1(meter),
        pyRound(1000 * (now - end)),
      ];
    }
    return this.match.correct(target, trainer, meter, now, {
      stamps,
      aligned,
      cadence: state.raw[role]?.rpm ?? state.raw.trainer.rpm ?? null,
    });
  }

  async control(
    owner: string,
    watts: number | null,
    { start = false, motion }: { start?: boolean; motion?: string | null } = {},
  ): Promise<PowerFrame | null> {
    const required = new Set([this.route.watts]);
    if (this.route.mode !== "free") required.add("trainer");
    if (watts !== null && [...required].some((k) => this.connecting.has(k)))
      throw new Refusal("Wait for sensor setup to finish");
    return this.lock.run(async () => {
      if (this.owner && this.owner !== owner)
        throw new Refusal("Another session controls the trainer");
      if (watts === null) {
        await this.stop({
          pause: this.owner !== null && this.route.mode === "match",
        });
        return null;
      }
      // Only a new Play action can acquire control. A late heartbeat
      // after a pause or a watchdog stop must never reapply resistance.
      if (!this.owner && start !== true)
        throw new Refusal("Ride paused. Press Play to resume.");
      if (this.owner && this.clock() - this.last > CONTROL_MAX_AGE) {
        await this.stop();
        throw new Refusal("Workout heartbeat expired. Press Play to resume.");
      }
      if (!owner || !Number.isInteger(watts) || !(1 <= watts && watts <= 2000)) {
        await this.stop();
        throw new Refusal("Invalid ERG target");
      }
      const state = this.status() as Record<string, any>;
      const now = this.clock();
      let mode = this.route.mode;
      try {
        const metric = ["rpm", "kph"].includes(this.route.watts)
          ? this.route.watts
          : "watts";
        if (motion !== undefined && motion !== null) {
          const limits: Record<string, number> = { rpm: 10, watts: 5, kph: 2 };
          const keys = motion === "both" ? ["watts", "rpm"] : [motion];
          if (
            !start ||
            this.owner ||
            this.releaseUnconfirmed ||
            this.connecting.size ||
            (state.ageMs[metric] ?? 9999) >= 2200 ||
            keys.some(
              (k) =>
                !(k in limits) ||
                (state[k] ?? 0) < limits[k] ||
                (state.ageMs[k] ?? 9999) >= 2200,
            )
          )
            throw new Refusal("Motion signal changed. Press Play to restart.");
        }
        if (metric !== "watts" && (mode !== "free" || !(metric in state)))
          throw new Refusal("Free ride sensor signal missing");
        if (metric === "watts" && !("watts" in state))
          throw new Refusal(
            "No signal from selected power source. Pedal and check Connections.",
          );
        const powerFrame = this.powerFrame(state, now);
        if (mode !== "free") {
          if (this.features[mode === "match" ? "erg" : mode] === false)
            throw new Refusal(
              "Unsupported trainer mode. Choose Free ride or a supported mode.",
            );
          if (!("trainer" in state.devices) || !state.raw.trainer)
            throw new Refusal("Trainer signal missing. Check Connections.");
          let value: number = watts;
          if (mode === "match") {
            const role = this.route.watts;
            const context: [string, string, string, string] = [
              owner,
              this.clients.trainer.address,
              role,
              this.clients[role].address,
            ];
            if (context.some((v, k) => v !== this.matchContext?.[k])) {
              this.resetMatch();
              this.matchContext = context;
            }
            value = this.matchedTarget(watts, state, now);
            mode = "erg";
          }
          if (mode !== "erg") value = this.route.level;
          const link = this.clients.trainer;
          if (isAnt(link)) {
            this.owner = owner;
            // Repeat the target every 2 seconds, as the desktop does.
            if (this.sent !== value || now - this.antTime >= 2) {
              await link.send(mode, value);
              this.antTime = now;
            }
          } else if (!this.owner) {
            await this.command(0, frame.request());
            this.owner = owner;
            await this.command(7, frame.start());
          }
          if (!isAnt(link) && this.sent !== value) {
            if (mode === "grade") await this.command(17, frame.grade(value));
            else if (mode === "resistance")
              await this.command(4, frame.resistance(value));
            else await this.command(5, frame.power(value));
          }
          this.sent = value;
          this.target = value;
          this.releaseUnconfirmed = false;
          this.guard.hold(link.address, isAnt(link) ? link.release : undefined);
        }
        this.last = this.clock();
        this.alert = "";
        this.owner = owner;
        return powerFrame;
      } catch (e) {
        await this.stop().catch(() => {});
        throw e;
      }
    });
  }

  /** Release the trainer when the workout heartbeat stops. Call twice a second. */
  async watchdog() {
    if (!this.owner || this.lock.locked) return;
    await this.lock.run(async () => {
      if (this.owner && this.clock() - this.last > CONTROL_MAX_AGE)
        await this.stop().catch(() => {});
    });
  }
}
