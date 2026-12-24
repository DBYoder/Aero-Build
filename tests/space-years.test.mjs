import test from "node:test";
import assert from "node:assert/strict";
import { play, RIDERS, waits } from "./space-riders.mjs";

// The goal: never more than 4 weeks without something new, for 3 years (156 weeks). The
// atlas alone does that, so a change to it has to keep this true.
const YEARS = 156;
const WAIT = 4;

for (const [name, rides] of Object.entries(RIDERS))
  for (const share of [1, 0.8, 0.5])
    test(`The game gives a rider with ${name} a week something new for 3 years, with ${share * 100}% of the rides`, () => {
      const news = play(rides, share, YEARS);
      const { longest, last } = waits(news);
      assert.ok(longest <= WAIT, `${longest} weeks without anything new`);
      assert.ok(last > YEARS - WAIT, `the last new thing comes in week ${last}`);
    });

test("The big things keep coming too: ships, parts, upgrades, stops, stars and the crew", () => {
  // Without the finds. Whatever comes next has to make these numbers better, never worse:
  // the week that has the last one, and the longest wait.
  const NOW = { "3 hours": [156, 4], "5 hours": [153, 4], "8 hours": [153, 5], "12 hours": [151, 5] };
  for (const [name, [lasts, wait]] of Object.entries(NOW)) {
    const big = new Map([...play(RIDERS[name], 1, YEARS)].filter(([, names]) => names.some((n) => !n.startsWith("find-"))));
    const { longest, last } = waits(big);
    assert.ok(longest <= wait && last >= lasts, `${name}: ${longest} weeks at most, and the last one in week ${last}`);
  }
});
