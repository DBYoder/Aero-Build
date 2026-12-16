import test from "node:test";
import assert from "node:assert/strict";
import {
  atPosition,
  offPosition,
  sliderPosition,
  withinRanges,
  rangeText,
  sliders,
} from "../filters.mjs";
import {
  parseQuery,
  describeQuery,
  coachQuery,
  searchLibrary,
  overrideQuery,
  selectedChips,
  recommend,
} from "../search.mjs";
import { workout } from "../training.mjs";
import { BUILTIN } from "../builtin.mjs";
const sample = (name, minutes, power) =>
  workout({ id: name, name, blocks: [["Main", minutes * 60, power]] });
const lib = [
  sample("Thirty", 30, 55),
  sample("Threshold 45", 45, 100),
  sample("Threshold 60", 60, 100),
  sample("Spot 30", 30, 88),
  sample("Spot 70", 70, 94),
  sample("Spot 90", 90, 90),
  sample("Endurance", 180, 71),
  sample("VO2", 45, 110),
  sample("Long", 181, 71),
];
const search = (s) => searchLibrary(lib, parseQuery(s)).map((w) => w.id);
test("Duration has a separate inactive position, 15-minute increments and inclusive ends", () => {
  const values = [];
  for (let n = offPosition("minutes"); n <= 180; n += sliders.minutes.step) {
    const r = atPosition("minutes", n);
    assert.equal(sliderPosition("minutes", r), n);
    values.push(rangeText("minutes", r));
  }
  assert.equal(values.length, 12);
  assert.deepEqual(values.slice(0, 3), ["Off", "≤ 30 min", "≤ 45 min"]);
  assert.equal(values.at(-2), "≤ 165 min");
  assert.equal(values.at(-1), "≥ 3 h");
  for (const [secs, short, long] of [
    [1800, true, false],
    [1801, false, false],
    [10799, false, false],
    [10800, false, true],
    [12345, false, true],
  ]) {
    const ride = { durationSec: secs, durationMin: Math.ceil(secs / 60) };
    for (const [pos, expected] of [
      [30, short],
      [180, long],
      [15, true],
    ])
      assert.equal(
        withinRanges(ride, { minutes: atPosition("minutes", pos) }),
        expected,
      );
  }
});
test("Each slider clears its own manual bounds without touching the others", () => {
  const w = sample("Long workout", 210, 105);
  const ranges = {
    minutes: { max: 120 },
    tss: { max: 70 },
    ifVal: { min: 1.1 },
  };
  for (const id of ["minutes", "ifVal", "tss"]) {
    assert.equal(withinRanges(w, ranges), false);
    ranges[id] = atPosition(id, offPosition(id));
    assert.deepEqual(ranges[id], {});
  }
  assert.equal(withinRanges(w, ranges), true);
  assert.equal(withinRanges(w, { minutes: { min: 210, max: 210 } }), true);
  assert.equal(withinRanges(w, { tss: { max: 0 } }), false);
});
test("Time phrases, ranges, inclusivity and hours", () => {
  for (const [s, n] of [
    ["30 minutes or less", 30],
    ["I have 45m", 45],
    ["an hour and a half", 90],
    ["1h30", 90],
    ["1:30", 90],
    ["one hour", 60],
    ["2.5 hours", 150],
    ["forty-five minutes", 45],
    ["half an hour", 30],
  ])
    assert.equal(parseQuery(s).branches[0].limits.minutes?.max, n, s);
  assert.deepEqual(search("3 hours or longer"), ["Endurance", "Long"]);
  assert.deepEqual(search("over 3h"), ["Long"]);
  assert.deepEqual(search("under 45 minutes").sort(), ["Spot 30", "Thirty"]);
  assert.deepEqual(search("between 45 and 60 min, threshold").sort(), [
    "Threshold 45",
    "Threshold 60",
  ]);
  assert.deepEqual(search("z2 180m+"), ["Endurance", "Long"]);
});
test("Comfort and recovery stay distinct from ride time", () => {
  for (const s of [
    "5 hours of sleep, can ride 45m",
    "slept five hours, only forty five minutes to ride",
    "heavy legs, only 45 minutes before work",
  ]) {
    const q = coachQuery(s);
    assert.equal(q.tired, true, s);
    assert.equal(q.branches[0].limits.minutes.max, 45, s);
    assert.equal(recommend(lib, q).primaryId, "Thirty", s);
  }
  assert.equal(coachQuery("not tired, slept 8h").tired, false);
  assert.equal(
    coachQuery("slept 8h, 30m left").branches[0].limits.minutes.max,
    30,
  );
});
test("A short threshold session or a longer sweet spot is a real union", () => {
  assert.deepEqual(
    search("45 minutes threshold or longer sweet spot").slice(0, 2),
    ["Threshold 45", "Spot 90"],
  );
  assert.deepEqual(search("45 minutes threshold or longer sweet spot").sort(), [
    "Spot 70",
    "Spot 90",
    "Threshold 45",
  ]);
  assert.deepEqual(search("threshold 45 min or sweet spot 90 min").sort(), [
    "Spot 30",
    "Spot 70",
    "Spot 90",
    "Threshold 45",
  ]);
  assert.deepEqual(search("sweet spot, no VO2, 60 to 75 min"), ["Spot 70"]);
  assert.deepEqual(search("threshold, no sprints, IF ≤ 1 and TSS < 80"), [
    "Threshold 45",
  ]);
  assert.ok(!search("No VO2").includes("VO2"));
  assert.ok(search("any duration, harder ride").includes("Threshold 60"));
  assert.deepEqual(search("sweet spot, TSS 35-50, IF .90"), ["Spot 30"]);
  assert.equal(search("madeupword").length, 0);
});
test("Look up intervals, accents and misspellings by local name and structure", () => {
  const rides = BUILTIN.map(workout);
  assert.ok(
    searchLibrary(rides, parseQuery("sweet spot 3×12")).some((w) =>
      w.name.includes("3x12"),
    ),
  );
  for (const name of ["Rønnestad", "ronnestad", "ronnestda"])
    assert.ok(
      searchLibrary(rides, parseQuery(name))[0].name.includes("Ronnestad"),
    );
});
test("Local constraints survive provider errors and coach chip changes", () => {
  const q = coachQuery("45m threshold", {
    focus: "sweet",
    zone: 2,
    minutes: 90,
  });
  assert.deepEqual(selectedChips(q), { focus: "threshold", time: "45m" });
  const any = overrideQuery(q, "time", "Any");
  assert.deepEqual(selectedChips(any), { focus: "threshold", time: "Any" });
  assert.deepEqual(selectedChips(overrideQuery(any, "focus", "sweet")), {
    focus: "sweet",
    time: "Any",
  });
  assert.equal(describeQuery(q), "≤ 45 min · Threshold");
  assert.equal(recommend(lib, q).primaryId, "Threshold 45");
});
test("Negated lists stay exclusions across alternatives", () => {
  for (const note of [
    "45 min with no sprints, VO2 or threshold",
    "I don't want to do sprints or vo2max and threshold efforts, 45 min",
    "45 min without any sprints, VO2, or threshold",
    "skip the sprints and Zone 5 or Z4, I have 45 minutes",
  ]) {
    const q = parseQuery(note);
    assert.equal(q.branches.length, 1, note);
    assert.deepEqual(q.branches[0].avoid, [7, 5, 4], note);
    assert.deepEqual(q.branches[0].terms, [], note);
    assert.deepEqual(search(note).sort(), ["Spot 30", "Thirty"]);
  }
  const alternatives = parseQuery("endurance or sweet spot, no sprints");
  assert.deepEqual(
    alternatives.branches.map((b) => b.avoid),
    [[7], [7]],
  );
  assert.deepEqual(
    alternatives.branches.map((b) => b.focus),
    [[2], ["sweet"]],
  );
  assert.deepEqual(coachQuery("no hard efforts").branches[0].avoid, ["hard"]);
  assert.deepEqual(search("30 to 45 mins easy, nothing too hard"), ["Thirty"]);
  assert.deepEqual(search("I can spare 30 minutes before dinner").sort(), [
    "Spot 30",
    "Thirty",
  ]);
});
test("Exact titles work even when the blocks have a different training focus", () => {
  const rides = BUILTIN.map(workout);
  for (const w of rides)
    assert.equal(searchLibrary(rides, parseQuery(w.name))[0]?.id, w.id, w.name);
  const named = sample("Late Night Threshold", 75, 65);
  const phrases = [named, sample("Late Night Chill", 45, 60)];
  const q = coachQuery("“Night Threshold”", {
    focus: "threshold",
    minutes: 30,
  });
  assert.deepEqual(searchLibrary(phrases, q), [named]);
  assert.deepEqual(searchLibrary(phrases, overrideQuery(q, "time", "30m")), []);
  assert.deepEqual(recommend(phrases, q, { sleepHrs: 4 }).matches, []);
  assert.deepEqual(
    searchLibrary([sample("Under 45 min", 60, 70)], parseQuery("under 45 min")),
    [],
  );
});
