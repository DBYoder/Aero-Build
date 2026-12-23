import test from "node:test";
import assert from "node:assert/strict";
import { play, RIDERS, waits } from "./space-riders.mjs";

// The goal is never more than 4 weeks without something new, for 3 years (156 weeks).
// Today the game reaches as far as `lasts`, and riders with little time wait longer.
// Whatever comes next has to make these numbers better, never worse.
const NOW = {
  "3 hours": { lasts: 58, wait: 6, waitAt80: 8 },
  "5 hours": { lasts: 41, wait: 4, waitAt80: 4 },
  "8 hours": { lasts: 32, wait: 4, waitAt80: 4 },
  "12 hours": { lasts: 31, wait: 4, waitAt80: 4 },
};

for (const [name, rides] of Object.entries(RIDERS))
  test(`The game keeps giving a rider with ${name} a week something new`, () => {
    const { lasts, wait, waitAt80 } = NOW[name];
    const all = waits(play(rides, 1, 80));
    const most = waits(play(rides, 0.8, 80));
    assert.ok(all.longest <= wait, `${all.longest} weeks without anything new, with every ride`);
    assert.ok(most.longest <= waitAt80, `${most.longest} weeks without anything new, with 80% of the rides`);
    assert.ok(all.last >= lasts, `the last new thing comes in week ${all.last}`);
  });
