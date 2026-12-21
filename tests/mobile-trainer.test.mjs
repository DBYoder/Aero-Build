// The Android trainer service, with fake Bluetooth links. Cases mirror
// tests/test_integration.py so both services keep the same rules.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, test } from "node:test";
import {
  BIKE,
  CONTROL,
  CSC,
  FEATURE,
  FTMS,
  HEART,
  HEART_RATE,
  CYCLING_POWER,
  POWER,
} from "../mobile/protocol.ts";
import { createRecords } from "../mobile/records.ts";
import { createService } from "../mobile/service.ts";
import { Trainer } from "../mobile/trainer.ts";

class Fixture {
  constructor(address, t, chars = [BIKE, CONTROL, POWER, HEART, CSC]) {
    this.address = address;
    this.t = t;
    this.frames = [];
    this.isConnected = true;
    this.chars = new Set(chars);
    this.listeners = {};
  }
  has(c) {
    return this.chars.has(c);
  }
  async read() {
    return Uint8Array.of(0, 0, 0, 0, 8, 0, 0, 0);
  }
  async write(c, data) {
    assert.equal(c, CONTROL);
    this.frames.push([...data]);
    this.t.response(Uint8Array.of(128, data[0], 1));
  }
  async notify(c, fn) {
    this.listeners[c] = fn;
  }
  async disconnect() {
    this.isConnected = false;
  }
}

let now;
const clock = () => now;

function sources() {
  const t = new Trainer({}, clock);
  for (const kind of ["trainer", "power", "belt", "combined"])
    t.clients[kind] = new Fixture(kind, t);
  t.store("trainer", { watts: 188, rpm: 68, kph: 22.5, hr: 130 });
  t.store("power", { watts: 193, rpm: 81 });
  t.store("combined", { rpm: 77, kph: 30.2 });
  t.store("belt", { hr: 126 });
  return t;
}

const ergFrames = (link) => link.frames.filter((f) => f[0] === 5);

beforeEach(() => {
  now = 1000;
});

describe("sources and control (as test_integration.Sources)", () => {
  test("independent sources", () => {
    const t = sources();
    t.configure({ rpm: "power", kph: "trainer" });
    let s = t.status();
    assert.deepEqual([s.watts, s.rpm, s.hr, s.kph], [188, 81, 126, 22.5]);
    t.configure({ watts: "power", rpm: "trainer", hr: "trainer", kph: "combined" });
    s = t.status();
    assert.deepEqual([s.watts, s.rpm, s.hr, s.kph], [193, 68, 130, 30.2]);
    now += 4;
    assert.equal(t.status().watts, undefined);
  });

  test("passive meter never controls the trainer", async () => {
    const t = sources();
    const trainer = t.clients.trainer;
    t.configure({ watts: "power", mode: "free" });
    delete t.clients.trainer;
    await t.control("rider", 180, { start: true });
    assert.equal(t.status().owner, true);
    assert.equal(t.target, null);
    await t.control("rider", null);
    assert.deepEqual(trainer.frames, []);
  });

  test("motion start rechecks the signal and an unconfirmed release", async () => {
    const t = sources();
    t.store("trainer", { watts: 0 });
    await assert.rejects(
      t.control("rider", 180, { start: true, motion: "watts" }),
      /Motion signal/,
    );
    t.releaseUnconfirmed = true;
    await assert.rejects(
      t.control("rider", 180, { start: true, motion: "rpm" }),
      /Motion signal/,
    );
  });

  test("PowerMatch requires both streams and releases on a lost meter", async () => {
    const t = sources();
    t.configure({ mode: "match" });
    assert.equal(t.route.watts, "power");
    await t.control("rider", 185, { start: true });
    assert.throws(() => t.configure({ mode: "free" }), /Pause/);
    t.clients.power.isConnected = false;
    assert.equal(t.status().watts, undefined);
    await assert.rejects(t.control("rider", 185));
    assert.equal(t.owner, null);
    assert.deepEqual(t.clients.trainer.frames.at(-1), [8, 1]);
    assert.deepEqual(t.clients.power.frames, []);
  });

  test("meter B drives PowerMatch", async () => {
    const t = sources();
    t.clients.powerB = new Fixture("pedals", t);
    t.store("powerB", { watts: 201, rpm: 90 });
    t.configure({ mode: "match", watts: "powerB", rpm: "power" });
    t.clearSamples("power");
    await t.control("ride", 200, { start: true });
    assert.equal(t.status().watts, 201);
    assert.equal(t.status().sources.watts, "powerB");
    assert.deepEqual(t.clients.trainer.frames.at(-1), [5, 200, 0]);
    assert.deepEqual(t.clients.trainer.frames.slice(0, 2), [[0], [7]]);
  });

  test("ERG does not chase meter watts", async () => {
    const t = sources();
    t.configure({ mode: "erg", watts: "power" });
    for (const [index, watts] of [142, 409, 238, 260].entries()) {
      t.store("power", { watts });
      await t.control("ride", 238, { start: index === 0 });
      assert.equal(t.status().watts, watts);
    }
    assert.deepEqual(ergFrames(t.clients.trainer), [[5, 238, 0]]);
    await t.control("ride", null);
  });

  test("unsupported capability sends nothing", async () => {
    const t = sources();
    t.features = { erg: false };
    await assert.rejects(t.control("ride", 230, { start: true }), /Unsupported trainer/);
    assert.deepEqual(t.clients.trainer.frames, []);
  });

  test("grade and resistance", async () => {
    const t = sources();
    t.configure({ mode: "grade", level: -1.5 });
    await t.control("ride", 200, { start: true });
    assert.deepEqual(t.clients.trainer.frames.at(-1), [17, 0, 0, 0x6a, 0xff, 40, 51]);
    await t.control("ride", null);
    t.configure({ mode: "resistance", level: 12.5 });
    await t.control("ride", 200, { start: true });
    assert.deepEqual(t.clients.trainer.frames.at(-1), [4, 125, 0]);
    await t.control("ride", null);
    assert.throws(() => t.configure({ mode: "grade", level: 18 }));
    assert.throws(() => t.configure({ mode: "resistance", level: 101 }));
  });

  test("heartbeat expiry and the watchdog release; late heartbeats never reapply", async () => {
    const t = sources();
    await t.control("ride", 200, { start: true });
    now += 4.5;
    await assert.rejects(t.control("ride", 200), /heartbeat expired/);
    assert.equal(t.owner, null);
    await assert.rejects(t.control("ride", 200), /Press Play/);
    t.store("trainer", { watts: 190 });
    await t.control("ride", 200, { start: true });
    now += 4.5;
    await t.watchdog();
    assert.equal(t.owner, null);
    assert.deepEqual(t.clients.trainer.frames.at(-1), [8, 1]);
    await assert.rejects(t.control("other", 200, { start: true }), /No signal/);
  });

  test("PowerMatch keeps the learned bias across a pause until devices change", async () => {
    const t = sources();
    t.configure({ mode: "match" });
    await t.control("ride", 200, { start: true });
    const learned = t.match;
    learned.ratio = 0.05;
    await t.control("ride", null);
    assert.equal(t.match, learned);
    assert.equal(t.status().matchPhase, "settling");
    await t.control("ride", 240, { start: true });
    assert.deepEqual(t.clients.trainer.frames.at(-1), [5, 252, 0]);
    await t.control("ride", null);
    t.clients.power = new Fixture("other meter", t);
    await t.control("ride", 240, { start: true });
    assert.notEqual(t.match, learned);
    assert.deepEqual(t.clients.trainer.frames.at(-1), [5, 240, 0]);
  });

  test("stored heart rate matches the Python service", () => {
    const { heart } = JSON.parse(
      readFileSync(new URL("./vectors/protocol.json", import.meta.url)),
    );
    for (const [hex, expected] of heart) {
      const t = new Trainer({}, clock);
      t.pulse(Uint8Array.from(Buffer.from(hex, "hex")));
      assert.equal(t.samples.belt?.[0] ?? null, expected, hex);
    }
  });
});

class FakeRadio {
  constructor() {
    this.devices = {};
    this.attempts = [];
  }
  async scan() {
    return Object.values(this.devices).map((d) => d.advert);
  }
  async connect(address, lost) {
    this.attempts.push(address);
    const device = this.devices[address];
    if (!device || device.asleep) {
      const e = new Error("GATT 133");
      e.name = "BleError";
      throw e;
    }
    const link = new Fixture(address, device.trainer, device.chars);
    device.link = link;
    device.lost = () => {
      link.isConnected = false;
      lost();
    };
    return link;
  }
}

describe("Bluetooth setup", () => {
  let radio, t;
  beforeEach(() => {
    radio = new FakeRadio();
    t = new Trainer(radio, clock);
    radio.devices = {
      kickr: {
        advert: { address: "kickr", name: "KICKR", uuids: [FTMS, CYCLING_POWER] },
        chars: [BIKE, CONTROL, FEATURE, POWER],
        trainer: t,
      },
      crank: {
        advert: { address: "crank", name: "4iiii", uuids: [CYCLING_POWER] },
        chars: [POWER],
        trainer: t,
      },
      strap: {
        advert: { address: "strap", name: "HRM", uuids: [HEART_RATE] },
        chars: [HEART],
        trainer: t,
      },
      tv: { advert: { address: "tv", uuids: [] }, chars: [], trainer: t },
    };
  });

  test("scan lists fitness devices with their roles", async () => {
    const rows = await t.scan("ble");
    assert.deepEqual(Object.keys(rows).sort(), ["crank", "kickr", "strap"]);
    assert.deepEqual(rows.kickr.roles, ["power", "trainer"]);
    await assert.rejects(t.scan("ant"), /ANT\+/);
  });

  test("connect, read notifications, reconnect after a dropout", async () => {
    await t.scan();
    await t.connect("trainer", "kickr");
    await t.connect("power", "crank");
    await t.connect("belt", "strap");
    assert.deepEqual(t.features, { erg: true, grade: false, resistance: false });
    const kickr = radio.devices.kickr.link;
    kickr.listeners[BIKE](Uint8Array.of(0x44, 0, 0, 0, 0xb0, 0, 0xc8, 0));
    radio.devices.crank.link.listeners[POWER](Uint8Array.of(0, 0, 0xcb, 0));
    radio.devices.strap.link.listeners[HEART](Uint8Array.of(0, 131));
    let s = t.status();
    assert.deepEqual([s.watts, s.rpm, s.hr], [200, 88, 131]);
    assert.equal(s.raw.power.watts, 203);
    assert.deepEqual(s.devices, { trainer: "KICKR", power: "4iiii", belt: "HRM" });

    radio.devices.crank.lost();
    assert.equal(t.errors.power, "Signal lost • reconnecting");
    assert.equal(t.status().devices.power, undefined);
    await t.maintain();
    assert.equal(t.clients.power.isConnected, true);
    assert.equal(t.errors.power, undefined);
    assert.equal(t.wanted.power, "crank");
  });

  test("a failed setup waits, retries once, then asks for Retry", async () => {
    await t.scan();
    radio.devices.crank.asleep = true;
    await t.connect("power", "crank");
    assert.match(t.errors.power, /Waiting for Bluetooth/);
    assert.equal(t.wanted.power, "crank");
    now += 16;
    await t.maintain();
    assert.match(t.errors.power, /failed twice/);
    assert.deepEqual(t.status().manualRetry, ["power"]);
    now += 100;
    await t.maintain();
    assert.equal(radio.attempts.length, 2);
    radio.devices.crank.asleep = false;
    await t.connect("power", "crank");
    assert.equal(t.clients.power.isConnected, true);
    assert.deepEqual(t.status().manualRetry, []);
  });

  test("wrong role is refused with a reason", async () => {
    await t.scan();
    await assert.rejects(t.connect("trainer", "crank"), /offers Cycling Power/);
    await assert.rejects(t.connect("playLeft", "crank"), /not available on Android/);
    await assert.rejects(t.connect("power", "unknown"), /Scan Bluetooth again/);
  });
});

describe("service", () => {
  function store() {
    const map = new Map();
    return {
      get length() {
        return map.size;
      },
      key: (i) => [...map.keys()][i] ?? null,
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    };
  }

  test("operations answer like aero.py", async () => {
    const t = sources();
    const service = createService(t, createRecords(store()));
    const state = await service.call("status");
    assert.equal(state.watts, 188);
    assert.equal(state.fitDir, "");
    await assert.rejects(
      service.call("control", { owner: "x", watts: 200 }),
      /^Error: Control • Ride paused\. Press Play to resume\.$/,
    );
    await assert.rejects(service.call("upload", {}), /Upload • Not available/);
    await assert.rejects(service.call("nope"), /Nope • Unknown operation/);
    assert.deepEqual(await service.call("library", {}), { rows: [] });
    assert.deepEqual((await service.call("import-files", {})).rows, []);
    const routed = await service.call("route", { mode: "match" });
    assert.equal(routed.route.watts, "power");
  });

  test("recordings", async () => {
    const service = createService(sources(), createRecords(store()));
    const record = (action, id, data) => service.call("record", { action, id, data });
    assert.equal(await record("put", "pending", { samples: [1] }), true);
    assert.deepEqual(await record("get", "pending"), { samples: [1] });
    await record("finish", "a", { samples: [1], log: { start: 2 } });
    await record("finish", "b", { samples: [2], log: { start: 5 } });
    await record("put", "c", { samples: [] });
    assert.equal(await record("get", "pending"), null);
    assert.deepEqual(await record("logs"), [{ start: 5 }, { start: 2 }]);
    await record("delete", "b");
    assert.deepEqual(await record("logs"), [{ start: 2 }]);
    await assert.rejects(record("zap"), /Record • Invalid recording operation/);
  });
});
