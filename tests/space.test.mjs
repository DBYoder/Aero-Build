import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fromItems, toItems } from "../shared/account.ts";
import { readItem, readSettings } from "../shared/checks.ts";
import { patches } from "../space/patches.mjs";
import {
  blocked, build, BURN, distance, GUIDE, PARTS, price, rideWork, settle, SHIPS, shipState, STOPS, weekGoal, weekStart, weekState,
} from "../space/rules.mjs";

const DAY = 86400000;
const at = (day, hour = 18) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).getTime();
const watts = (...parts) => parts.flatMap(([minutes, power]) => Array.from({ length: minutes * 60 }, (_, i) => [i, power, 140, 90]));
const easyHour = { fuel: 120, alloy: 0 };
const ride = (day, extra = {}) => ({ id: "r" + day, day, start: at(day), seconds: 3600, minutes: 60, work: easyHour, ...extra });
/** A plan with these days, as planner.mjs makes it. */
const plan = (days, weekRole = "Build") => ({
  plans: Object.fromEntries(days.map((day) => [day, "w"])),
  planMeta: { dayMeta: Object.fromEntries(days.map((day) => [day, { phase: "Base", weekRole }])) },
});
const play = (book, rides, options = {}) => ({ ...book, ...settle(book, { rides, plans: {}, planMeta: null, ...options }) });
const start = { "start-2026-11-01": { at: at("2026-11-01") } };
const WEEK = ["2026-11-02", "2026-11-04", "2026-11-06", "2026-11-07"];
const after = { now: at("2026-11-08"), today: "2026-11-08" };
const parts = (...ids) => Object.fromEntries(ids.map((id) => ["part-plane-" + id, { at: at("2026-11-01"), paid: { fuel: 0, alloy: 0, crystal: 0 } }]));

describe("What riding pays", () => {
  test("the same workout pays every rider the same", () => {
    const paid = [120, 200, 340].map((ftp) => rideWork(watts([10, ftp * 0.55], [20, ftp * 0.9], [10, ftp * 0.5]), ftp));
    assert.deepEqual(paid[1], paid[0]);
    assert.deepEqual(paid[2], paid[0]);
    assert.equal(Math.round(paid[0].fuel), 40);
    assert.equal(Math.round(paid[0].alloy), 60);
  });

  test("riding harder than the workout pays nothing extra", () => {
    const pay = (part) => rideWork(watts([30, 200 * part]), 200);
    assert.deepEqual(pay(0.75), pay(0.5));
    for (const part of [0.95, 1.1, 1.6]) assert.deepEqual(pay(part), pay(0.8));
  });

  test("coasting pays nothing, and a ride without power counts as easy", () => {
    assert.deepEqual(rideWork(watts([30, 0]), 200), { fuel: 0, alloy: 0 });
    assert.equal(Math.round(rideWork(watts([30, null]), 200).fuel), 60);
  });

  test("one hard push isn't an effort", () => {
    const samples = watts([5, 120]);
    for (let i = 60; i < 300; i += 60) samples[i][1] = 400;
    assert.equal(rideWork(samples, 200).alloy, 0);
  });
});

describe("What the plan pays", () => {
  test("crystal is for the rides of the plan, not for more", () => {
    const four = play(start, WEEK.map((day) => ride(day)), { ...plan(WEEK), ...after });
    const five = play(start, [...WEEK, "2026-11-08"].map((day) => ride(day)), { ...plan(WEEK), now: at("2026-11-08", 22), today: "2026-11-08" });
    assert.equal(five["ride-r2026-11-08"].crystal, 0);
    assert.equal(five["ride-r2026-11-08"].fuel, 120);
    assert.equal(shipState(five, after.now).has.crystal, shipState(four, after.now).has.crystal);
  });

  test("a week pays as much crystal with three rides as with six", () => {
    const crystal = (days) => {
      const book = play(start, days.map((day) => ride(day)), { ...plan(days), ...after });
      return days.reduce((sum, day) => sum + book["ride-r" + day].crystal, 0);
    };
    const all = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07"];
    assert.ok(Math.abs(crystal(all) - crystal(all.slice(0, 3))) <= 3);
  });

  test("an easy week pays the whole bonus", () => {
    const week = (role) => play(start, WEEK.map((day) => ride(day)), { ...plan(WEEK, role), ...after })["week-2026-11-02"];
    const { easy, ...bonus } = week("Deload");
    assert.equal(easy, true);
    assert.deepEqual(bonus, week("Build"));
    assert.equal(bonus.full, true);
  });

  test("a ride that was cut short pays its riding, but no crystal", () => {
    const book = play(start, [ride(WEEK[0], { seconds: 1800, work: { fuel: 60, alloy: 0 } })], { ...plan(WEEK), ...after });
    assert.equal(book["ride-r2026-11-02"].fuel, 60);
    assert.equal(book["ride-r2026-11-02"].crystal, 0);
  });

  test("without a plan, three workouts are a week", () => {
    assert.deepEqual(weekGoal("2026-11-02", {}, null), { goal: 3, byPlan: false, easy: false });
    const state = (n) => weekState(play(start, WEEK.slice(0, n).map((day) => ride(day)), after), {}, null, "2026-11-08");
    assert.deepEqual([state(2).done, state(2).full], [2, false]);
    assert.deepEqual([state(3).done, state(3).full], [3, true]);
  });
});

describe("Rest", () => {
  test("costs nothing, however long", () => {
    const book = play(start, WEEK.map((day) => ride(day)), after);
    let before = shipState(book, after.now);
    for (let day = 1; day < 60; day++) {
      const now = after.now + day * DAY;
      const added = settle(book, { rides: [], plans: {}, planMeta: null, now, today: new Date(now).toISOString().slice(0, 10) });
      const state = shipState({ ...book, ...added }, now);
      assert.ok(state.has.alloy >= before.has.alloy && state.has.crystal >= before.has.crystal && state.far >= before.far);
      before = state;
    }
    assert.equal(before.has.fuel, 0);
    assert.equal(before.flying, false);
    assert.equal(before.days, null);
  });

  test("a ride's fuel burns evenly for a week", () => {
    const book = { "ride-a": { at: 0, week: "x", fuel: 140, alloy: 0, crystal: 0, far: 140 } };
    for (const day of [0, 1, 3.5, 7, 20]) {
      assert.ok(Math.abs(distance(book, day * DAY) - Math.min(7, day) * 20) < 1e-6);
      assert.equal(shipState(book, day * DAY).has.fuel, Math.round(140 - Math.min(7, day) * 20));
    }
  });
});

describe("The log book", () => {
  const rides = ["2026-11-02", "2026-11-04", "2026-11-06", "2026-11-09", "2026-11-11", "2026-11-13"].map((day) => ride(day));
  const end = { now: at("2026-11-30"), today: "2026-11-30" };

  test("pays nothing twice", () => {
    const book = play(start, rides, end);
    assert.deepEqual(settle(book, { rides, plans: {}, planMeta: null, ...end }), {});
  });

  test("is the same after one look as after many", () => {
    let daily = start;
    for (let now = at("2026-11-02", 23); now <= end.now; now += DAY)
      daily = play(daily, rides.filter((r) => r.start < now), { now, today: new Date(now).toISOString().slice(0, 10) });
    assert.deepEqual({ ...daily }, { ...play(start, rides, end) });
  });

  test("of two devices without a connection fits together", () => {
    const phone = play(start, rides.slice(0, 3), end);
    const tablet = play(start, rides.slice(3), end);
    const both = play({ ...phone, ...tablet }, rides, end);
    const one = play(start, rides, end);
    assert.deepEqual(Object.keys(both).sort(), Object.keys(one).sort());
    assert.deepEqual(shipState(both, end.now).has, shipState(one, end.now).has);
  });

  test("keeps what was paid when the plan or the ship changes", () => {
    const book = play(start, rides, end);
    const added = settle({ ...book, ...parts(...PARTS.map((p) => p.id)) }, { rides, ...plan(WEEK), ...end });
    assert.deepEqual(Object.keys(added).filter((id) => !id.startsWith("crate-")), []);
  });

  test("starts with the rides of the last two weeks", () => {
    const old = ride("2026-10-01");
    const book = play({}, [old, ride("2026-11-02")], after);
    assert.deepEqual(Object.keys(book).filter((id) => id.startsWith("start") || id.startsWith("ride")), ["start-2026-10-26", "ride-r2026-11-02"]);
  });

  test("goes through the account and a backup unchanged", () => {
    let book = play({ ...start, ...parts("comms") }, rides, { ...plan(WEEK, "Deload"), ...end });
    book = { ...book, "part-plane-tanks": { at: at("2026-11-20"), paid: price(0, 1) } };
    const local = { profile: {}, favorites: [], plans: {}, planMeta: null, workouts: {}, rides: {}, space: book };
    const items = Object.entries(toItems(local)).filter(([id]) => id.startsWith("space/"));
    assert.equal(items.length, Object.keys(book).length);
    for (const [id, value] of items) assert.deepEqual(readItem(id, JSON.parse(JSON.stringify(value))), value, id);
    assert.deepEqual(fromItems(Object.fromEntries(items), { ...local, space: {} }).space, book);
    assert.deepEqual(readSettings({ space: book }).space, book);
    assert.equal(readItem("space/ride-x", { at: "<b>", fuel: 1 }), undefined);
    assert.equal(readSettings({ space: [1] }).space, undefined);
  });
});

describe("Parts", () => {
  test("shield, comms and habitat do what they say", () => {
    const three = WEEK.slice(0, 3).map((day) => ride(day));
    const monday = { now: at("2026-11-09"), today: "2026-11-09" };
    const bonus = (ids, rides, options) => play({ ...start, ...parts(...ids) }, rides, { ...plan(WEEK), ...options });
    assert.equal(bonus([], three, monday)["week-2026-11-02"], undefined);
    assert.equal(bonus(["shield"], three, after)["week-2026-11-02"], undefined, "the week isn't over");
    assert.deepEqual([bonus(["shield"], three, monday)["week-2026-11-02"].alloy, bonus(["shield"], three, monday)["week-2026-11-02"].full], [10, undefined]);
    assert.equal(bonus(["shield"], three.slice(1), monday)["week-2026-11-02"], undefined, "two missed");
    const full = WEEK.map((day) => ride(day));
    assert.equal(bonus(["habitat"], full, after)["week-2026-11-02"].alloy, 46);
    assert.equal(bonus(["comms"], three.slice(2), after)["crate-2026-11-02"].alloy, 15);
    assert.equal(bonus(["comms"], [], monday)["crate-2026-11-02"], undefined);
  });

  test("engine, tanks and power raise what rides pay", () => {
    const work = { fuel: 100, alloy: 50 };
    const pay = (...ids) => {
      const { fuel, alloy, far } = play({ ...start, ...parts(...ids) }, [ride(WEEK[0], { work })], after)["ride-r2026-11-02"];
      return [fuel, alloy, far];
    };
    assert.deepEqual(pay(), [100, 50, 100]);
    assert.deepEqual(pay("engine"), [100, 50, 110]);
    assert.deepEqual(pay("tanks"), [110, 50, 110]);
    assert.deepEqual(pay("power"), [100, 55, 100]);
  });

  test("cost what the screen says, once, and open the next ship", () => {
    let book = { "week-x": { at: 0, alloy: 5000, crystal: 5000 } };
    assert.equal(blocked(shipState(book, 1), 1, 0), "locked");
    for (const part of PARTS.keys()) {
      const before = shipState(book, 1).has;
      book = { ...book, ...build(book, 0, part, 1) };
      assert.equal(before.alloy - shipState(book, 1).has.alloy, price(0, part).alloy);
      assert.deepEqual(build(book, 0, part, 1), {}, "built already");
    }
    const state = shipState(book, 1);
    assert.deepEqual([state.level, state.ships[0].built, state.ships[1].open, state.ships[2].open], [7, 63, true, false]);
    assert.equal(blocked(shipState({ "week-x": { at: 0, alloy: 99, crystal: 900 } }, 1), 0, 0), "short");
    for (const ship of SHIPS.keys()) if (ship) assert.ok(price(ship, 0).alloy > price(ship - 1, 0).alloy);
  });
});

describe("The trip", () => {
  test("a stop pays once, at the moment of the arrival", () => {
    const book = play(start, [ride("2026-11-02", { work: { fuel: 600, alloy: 0 } })], { now: at("2026-11-30"), today: "2026-11-30" });
    const arrived = book["stop-moon"].at;
    assert.ok(Math.abs(arrived - (at("2026-11-02", 19) + BURN / 2)) < 1000);
    assert.equal(shipState(book, at("2026-11-30")).next.id, "mars");
    assert.equal(shipState(book, at("2026-11-30")).has.alloy, STOPS[1].alloy);
  });

  test("a stop that is new on the way pays a rider who is already past it", () => {
    const before = play(start, [ride("2026-11-02", { work: { fuel: 32000, alloy: 0 } })], { now: at("2026-12-01"), today: "2026-12-01" });
    const { "stop-uranus": uranus, ...book } = before;
    assert.equal(shipState(book, at("2026-12-01")).next.id, "pluto");
    const added = settle(book, { rides: [], plans: {}, planMeta: null, now: at("2026-12-02"), today: "2026-12-02" });
    assert.deepEqual(added, { "stop-uranus": uranus });
    assert.ok(uranus.at < book["stop-neptune"].at);
  });

  test("ends at Alpha Centauri", () => {
    const book = play(start, [ride("2026-11-02", { work: { fuel: 50000, alloy: 0 } })], { now: at("2026-12-01"), today: "2026-12-01" });
    const state = shipState(book, at("2026-12-01"));
    assert.deepEqual([state.next, state.last.id, state.progress, state.days], [null, "centauri", 1, 0]);
    assert.equal(patches(book, []).find((p) => p.id === "centauri").at > 0, true);
  });
});

test("having seen the guide goes to every device, and pays nothing", () => {
  const book = play(start, WEEK.slice(0, 2).map((day) => ride(day)), after);
  const seen = { ...book, [GUIDE]: { at: at("2026-11-03") } };
  assert.deepEqual(shipState(seen, after.now), shipState(book, after.now));
  assert.deepEqual(settle(seen, { rides: [], plans: {}, planMeta: null, ...after }), {});
  assert.deepEqual(readItem("space/" + GUIDE, seen[GUIDE]), seen[GUIDE]);
});

test("patches also count rides from before the game", () => {
  const logs = Array.from({ length: 60 }, (_, i) => ({ start: i * DAY, seconds: 6300, ...(i === 3 && { rampCalculatedFtp: 210 }) }));
  const has = Object.fromEntries(patches({}, logs.toReversed()).map((p) => [p.id, p.at]));
  assert.equal(has.launch, 6300000);
  assert.equal(has.ramp, 3 * DAY + 6300000);
  assert.equal(has.hours, 57 * DAY + 6300000);
  assert.equal(has.moon, null);
});

test("weeks start on Monday, also when the clock changes", () => {
  assert.equal(weekStart("2026-11-01"), "2026-10-26");
  assert.equal(weekStart("2026-03-29"), "2026-03-23");
  assert.equal(weekStart("2027-01-01"), "2026-12-28");
});
