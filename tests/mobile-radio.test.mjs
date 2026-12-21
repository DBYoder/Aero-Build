// The Bluetooth plugin and the steps before a first scan, with fakes.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { CapacitorRadio } from "../mobile/capacitor-radio.ts";
import { PhoneBusy } from "../mobile/errors.ts";
import { createPairing } from "../mobile/pairing.ts";
import { settle } from "./fake-phone.mjs";

/** The parts of BleClient that Aero uses. Each connect takes the next answer. */
class Plugin {
  answers = [];
  log = [];
  enabled = true;
  disableQueue() {}
  async initialize() {
    this.log.push("initialize");
    if (this.refuse) throw Error("Permission denied.");
  }
  async isEnabled() {
    return this.enabled;
  }
  async connect() {
    this.log.push("connect");
    await this.answers.shift()?.();
  }
  async disconnect() {
    this.log.push("disconnect");
  }
  async getServices() {
    return [{ uuid: "S", characteristics: [{ uuid: "C", properties: { write: true } }] }];
  }
}

describe("connecting", () => {
  const status = (code) => () =>
    Promise.reject(Error(`Connection failed with status ${code} (GATT_ERROR).`));
  let ble, radio, stop;
  const tries = () => ble.log.filter((l) => l === "connect").length;
  const connect = () => radio.connect("a", () => {}, stop.signal);
  /** Runs the pauses between attempts. */
  async function hurry(work) {
    let done = false;
    work.catch(() => {}).then(() => (done = true));
    for (let i = 0; !done && i < 200; i++) {
      await settle();
      mock.timers.tick(100);
    }
    return work;
  }
  beforeEach(() => {
    ble = new Plugin();
    radio = new CapacitorRadio(ble);
    stop = new AbortController();
    mock.timers.enable({ apis: ["setTimeout"] });
  });
  afterEach(() => mock.timers.reset());

  test("status 133 is tried again, twice", async () => {
    ble.answers = [status(133), status(133)];
    const link = await hurry(connect());
    assert.deepEqual([link.isConnected, link.has("c"), tries()], [true, true, 3]);
    assert.deepEqual(ble.log, [
      ...["initialize", "connect", "disconnect", "connect", "disconnect", "connect"],
    ]);
    ble.log = [];
    ble.answers = [status(133), status(62), status(133), status(133)];
    await assert.rejects(hurry(connect()), PhoneBusy);
    assert.equal(tries(), 3);
  });

  test("other failures, and a slow 133, are not", async () => {
    ble.answers = [status(8)];
    await assert.rejects(hurry(connect()), /status 8/);
    assert.equal(tries(), 1);
    const clock = mock.method(performance, "now", () => 0);
    try {
      ble.answers = [
        () => {
          clock.mock.mockImplementation(() => 30_000);
          return status(133)();
        },
      ];
      await assert.rejects(hurry(connect()), (e) => !(e instanceof PhoneBusy));
      assert.equal(tries(), 2);
    } finally {
      clock.mock.restore();
    }
  });

  test("an abort ends an attempt and its retries", async () => {
    ble.answers = [() => new Promise(() => {})];
    const pending = connect();
    await settle(3);
    stop.abort();
    await assert.rejects(pending, { name: "AbortError" });
    assert.deepEqual([tries(), ble.log.at(-1)], [1, "disconnect"]);
    stop = new AbortController();
    ble.answers = [status(133)];
    const waiting = connect();
    await settle(3);
    stop.abort();
    await assert.rejects(hurry(waiting), { name: "AbortError" });
    assert.equal(tries(), 2);
  });

  test("a refused permission is asked for again", async () => {
    ble.refuse = true;
    await assert.rejects(connect(), /Permission denied/);
    ble.refuse = false;
    await connect();
    assert.equal(ble.log.filter((l) => l === "initialize").length, 2);
  });

  test("nothing connects while Bluetooth is off", async () => {
    ble.enabled = false;
    await assert.rejects(connect(), /Bluetooth is off/);
    assert.equal(tries(), 0);
  });

  test("a sleeping sensor doesn't hold up commands to the trainer", async () => {
    const trainer = await connect();
    ble.answers = [() => new Promise(() => {})];
    void connect().catch(() => {});
    await settle();
    ble.write = async (...args) => ble.log.push("write " + args[2]);
    await trainer.write("c", Uint8Array.of(8, 1));
    assert.equal(ble.log.at(-1), "write c");
    stop.abort();
  });
});

describe("before a first scan", () => {
  const NEW = { BLUETOOTH_SCAN: "granted", BLUETOOTH_CONNECT: "granted", BLUETOOTH: "prompt" };
  const OLD = {
    BLUETOOTH: "granted",
    ACCESS_COARSE_LOCATION: "granted",
    ACCESS_FINE_LOCATION: "granted",
  };
  const all = (states, value) =>
    Object.fromEntries(Object.keys(states).map((k) => [k, k === "BLUETOOTH" ? states[k] : value]));

  /** `answer` is what the permissions become when Android has asked. */
  function phone(states, { answer = {}, enabled = true, location = true, ble = true } = {}) {
    const log = [];
    states = { ...states };
    const missing = () =>
      Object.entries(states).some(([k, v]) => k !== "BLUETOOTH" && v !== "granted");
    const pairing = createPairing({
      permissions: async () => states,
      async init() {
        if (missing()) {
          log.push("prompt");
          Object.assign(states, answer);
        }
        if (!ble || missing()) throw Error("no");
      },
      isEnabled: async () => enabled,
      requestEnable: async () => {
        log.push("enable");
        enabled = true;
      },
      isLocationEnabled: async () => location,
      openLocationSettings: async () => void log.push("location settings"),
      openAppSettings: async () => void log.push("app settings"),
    });
    return { log, pairing };
  }

  test("each state of the permission", async () => {
    for (const [base, legacy] of [[NEW, false], [OLD, true]])
      for (const [state, blocker] of [
        ["prompt", "ask"],
        ["prompt-with-rationale", "refused"],
        ["denied", "blocked"],
        ["granted", ""],
      ]) {
        const { log, pairing } = phone(all(base, state));
        assert.deepEqual(await pairing(), { blocker, legacy }, state);
        assert.deepEqual(log, [], "looking never shows a prompt");
      }
    const { pairing } = phone({ ...NEW, BLUETOOTH_CONNECT: "denied" });
    assert.equal((await pairing()).blocker, "blocked");
  });

  test("the button asks, and opens the settings only when asking is over", async () => {
    let { log, pairing } = phone(all(NEW, "prompt"), { answer: NEW });
    assert.equal((await pairing("ask")).blocker, "");
    ({ log, pairing } = phone(all(NEW, "prompt"), { answer: all(NEW, "prompt-with-rationale") }));
    assert.equal((await pairing("ask")).blocker, "refused");
    assert.deepEqual(log, ["prompt"]);
    ({ log, pairing } = phone(all(NEW, "prompt-with-rationale"), { answer: all(NEW, "denied") }));
    assert.equal((await pairing("refused")).blocker, "blocked");
    assert.deepEqual(log, ["prompt"], "no jump to the settings after an answer");
    assert.equal((await pairing("blocked")).blocker, "blocked");
    assert.deepEqual(log, ["prompt", "prompt", "app settings"]);
    // Android can report a dismissed prompt as refused for good.
    ({ log, pairing } = phone(all(NEW, "denied"), { answer: NEW }));
    assert.equal((await pairing("blocked")).blocker, "");
    assert.deepEqual(log, ["prompt"]);
  });

  test("Bluetooth off, location off, and no Bluetooth at all", async () => {
    const off = phone(NEW, { enabled: false });
    assert.equal((await off.pairing()).blocker, "off");
    assert.equal((await off.pairing("off")).blocker, "");
    assert.deepEqual(off.log, ["enable"]);
    const old = phone(OLD, { location: false });
    assert.equal((await old.pairing()).blocker, "location");
    await old.pairing("location");
    assert.deepEqual(old.log, ["location settings"]);
    assert.equal((await phone(NEW, { location: false }).pairing()).blocker, "", "Android 12+");
    assert.equal((await phone(NEW, { ble: false }).pairing()).blocker, "unsupported");
  });
});
