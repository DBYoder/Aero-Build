import { test } from "node:test";
import assert from "node:assert/strict";
import {
  availableMeter,
  powerSnapshot,
  sensorCsv,
  powerWindow,
} from "../meters.mjs";
import { tcx } from "../training.mjs";

test("slots use a free position and retain simultaneous measurements without exporting secondary watts to TCX", () => {
  const wanted = { power: "crank", powerB: "ant:11:555" };
  assert.equal(availableMeter(wanted), "powerC");
  const s = {
    wanted,
    route: { mode: "match", watts: "powerB" },
    devices: { power: '=SUM(1,2)"', powerB: "Pedals" },
    sources: { watts: "powerB", rpm: "power" },
    raw: {
      power: { watts: 251, rpm: 81 },
      powerB: { watts: 202, rpm: 80 },
      trainer: { watts: 200, rpm: 79 },
    },
    powerAgeMs: { power: 21, powerB: 33, trainer: 67 },
  };
  const first = powerSnapshot(s, { command: 198, phase: "steady" });
  assert.equal(first.meter, 202);
  delete s.raw.power;
  delete s.devices.power;
  const second = powerSnapshot(s, { command: 198 });
  assert.equal(second.meters.power.watts, null);
  assert.equal(second.meters.powerB.watts, 202);
  const samples = [first, second].map((r, i) => [
    1000 + i * 1000,
    202,
    150,
    81,
    27,
    200,
    100,
    r,
  ]);
  const csv = sensorCsv(samples);
  assert.match(csv, /meter_a_w.*meter_b_w/);
  assert.match(csv, /"'=SUM\(1,2\)"""/);
  assert.match(csv, /251,81,21,"Pedals","ANT\+",202,80,33/);
  assert.match(csv, /"BLE",,,,"Pedals"/);
  assert.doesNotMatch(csv, /ant:11|555|crank/);
  const xml = tcx({ samples, start: 0, rpe: 5 });
  assert.match(xml, /<Watts>202<\/Watts>/);
  assert.doesNotMatch(xml, /251|Pedals|SUM/);
});

test("old recordings still export, preserving actual zero and missing readings", () => {
  const csv = sensorCsv([
    [0, 0, null, 0],
    [
      1000,
      0,
      null,
      0,
      null,
      150,
      100,
      { meter: 0, trainer: 150, meterAgeMs: 0 },
    ],
  ]);
  assert.match(csv, /meter_a_age_ms/);
  assert.match(csv, /,0,,0\r\n$/);
  assert.doesNotMatch(csv, /undefined|null/);
});

test("rolling averages stop at pauses, gaps and target changes", () => {
  const seq = Array.from({ length: 11 }, (_, i) => [
    i,
    100 + i,
    null,
    null,
    null,
    150,
  ]);
  assert.equal(powerWindow(seq, 0, 150).means[10], 106);
  assert.equal(powerWindow(seq, 10, 150).count, 1);
  assert.equal(powerWindow(seq, 0, 200).count, 0);
  seq[8][1] = null;
  assert.equal(powerWindow(seq, 0, 150).count, 2);
});
