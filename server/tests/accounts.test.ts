import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { migrate } from "../database.ts";
import { CODE, pack, PASSWORD, start, type Aero } from "./aero.ts";

let aero: Aero;
before(async () => void (aero = await start()));
after(() => aero.stop());

const device = { name: "Pixel", platform: "android" };

test("a rider creates an account and signs in on another device", async () => {
  const phone = await aero.signUp("Rider@Example.com ");
  const computer = await aero.signIn(" RIDER@example.com");
  const { email, devices, used } = await aero.good("GET", "/v1/account", undefined, computer);
  assert.equal(email, "rider@example.com");
  assert.deepEqual(devices.map((d: any) => [d.platform, d.here]), [["desktop", true], ["android", false]]);
  assert.equal(used, 0);
  assert.notEqual(phone.key, computer);
});

test("an account needs the invite code, an email address and a good password", async () => {
  const body = { email: "new@example.com", password: PASSWORD, code: CODE, device };
  const post = async (change: object, ip: string) =>
    (await aero.call("POST", "/v1/accounts", { ...body, ...change }, undefined, ip)).status;
  assert.equal(await post({ code: "wrong" }, "10.9.0.1"), 403);
  assert.equal(await post({ code: undefined }, "10.9.0.1"), 403);
  assert.equal(await post({ email: "new" }, "10.9.0.1"), 400);
  assert.equal(await post({ email: 5 }, "10.9.0.1"), 400);
  assert.equal(await post({ password: "short" }, "10.9.0.1"), 400);
  assert.equal(await post({ device: { platform: "toaster" } }, "10.9.0.1"), 400);
  assert.equal((await aero.db.query("SELECT FROM accounts WHERE email = 'new@example.com'")).rowCount, 0);
  // The dash and the capitals are only there to read it.
  assert.equal(await post({ code: " TEST invite " }, "10.9.0.1"), 200);
  assert.equal(await post({}, "10.9.0.1"), 409);
});

test("without an invite code on the server, nobody can sign up", async () => {
  for (const signUpCode of [undefined, "", "-"]) {
    const closed = await start({ signUpCode });
    const body = { email: "new@example.com", password: PASSWORD, device };
    for (const code of ["undefined", "", "-", undefined])
      assert.equal((await closed.call("POST", "/v1/accounts", { ...body, code })).status, 403);
    await closed.stop();
  }
});

test("wrong passwords are refused, and soon not even checked", async () => {
  const { email } = await aero.signUp();
  const tries = (ip: string, password: string) =>
    aero.call("POST", "/v1/devices", { email, password, device }, undefined, ip);
  const wrong = await tries("10.9.0.2", "wrong password");
  const nobody = await aero.call(
    "POST", "/v1/devices", { email: "nobody@example.com", password: PASSWORD, device }, undefined, "10.9.0.2");
  assert.deepEqual([wrong.status, wrong.data], [401, { error: "Wrong email or password" }]);
  assert.deepEqual(nobody, wrong);
  const statuses = await Promise.all(Array.from({ length: 30 }, () => tries("10.9.0.2", "wrong password")));
  assert.equal(statuses.filter((r) => r.status === 429).length, 2);
  // Someone else at another address isn't affected.
  assert.equal((await tries("10.9.0.3", PASSWORD)).status, 200);
});

test("the database has no password and no key", async () => {
  const { key } = await aero.signUp();
  const { rows } = await aero.db.query(
    "SELECT string_agg(a::text, '') || (SELECT string_agg(d::text, '') FROM devices d) AS all FROM accounts a");
  assert.ok(rows[0].all.includes("rider"));
  assert.ok(!rows[0].all.includes(PASSWORD));
  assert.ok(!rows[0].all.includes(key));
  assert.ok(!rows[0].all.includes(Buffer.from(key).toString("hex")));
});

test("nothing works without a key, or with one that was signed out", async () => {
  const { email, key } = await aero.signUp();
  const other = await aero.signIn(email);
  const sync = (k?: string) => aero.call("POST", "/v1/sync", { since: 0, changes: [] }, k);
  assert.equal((await sync()).status, 401);
  assert.equal((await sync("x".repeat(43))).status, 401);
  assert.equal((await sync(other)).status, 200);
  await aero.good("DELETE", "/v1/devices/this", undefined, other);
  assert.equal((await sync(other)).status, 401);
  assert.equal((await sync(key)).status, 200);
});

test("a rider can sign out a lost device, but not somebody else's", async () => {
  const [me, stranger] = [await aero.signUp(), await aero.signUp()];
  const lost = await aero.signIn(me.email);
  const { devices } = await aero.good("GET", "/v1/account", undefined, me.key);
  const id = devices.find((d: any) => !d.here).id;
  await aero.good("DELETE", "/v1/devices/" + id, undefined, stranger.key);
  assert.equal((await aero.call("GET", "/v1/account", undefined, lost)).status, 200);
  await aero.good("DELETE", "/v1/devices/" + id, undefined, me.key);
  assert.equal((await aero.call("GET", "/v1/account", undefined, lost)).status, 401);
});

test("a new password signs out the other devices", async () => {
  const { email, key } = await aero.signUp();
  const other = await aero.signIn(email);
  assert.equal((await aero.call("PUT", "/v1/account/password", { password: "short" }, key)).status, 400);
  await aero.good("PUT", "/v1/account/password", { password: "another good one" }, key);
  assert.equal((await aero.call("GET", "/v1/account", undefined, other)).status, 401);
  assert.equal((await aero.call("GET", "/v1/account", undefined, key)).status, 200);
  const signIn = async (password: string) =>
    (await aero.call("POST", "/v1/devices", { email, password, device }, undefined, "10.9.0.4")).status;
  assert.equal(await signIn(PASSWORD), 401);
  assert.equal(await signIn("another good one"), 200);
});

test("closing an account deletes everything in it, and only that", async () => {
  const [me, other] = [await aero.signUp(), await aero.signUp()];
  for (const { key } of [me, other]) {
    await aero.good("PUT", "/v1/recordings/r1", pack({ samples: [] }), key);
    const changes = [{ kind: "ride", id: "r1", value: { id: "r1" }, base: 0, age: 0 }];
    await aero.good("POST", "/v1/sync", { since: 0, changes }, key);
  }
  const count = async () => {
    const tables = ["accounts", "devices", "items", "recordings"];
    const rows = tables.map((t) => aero.db.query(`SELECT count(*) AS n FROM ${t}`));
    return (await Promise.all(rows)).map((r) => r.rows[0].n);
  };
  const before = await count();
  assert.equal((await aero.call("POST", "/v1/account/delete", { password: "wrong" }, me.key)).status, 403);
  assert.deepEqual(await count(), before);
  await aero.good("POST", "/v1/account/delete", { password: PASSWORD }, me.key);
  assert.deepEqual(await count(), before.map((n) => n - 1));
  assert.equal((await aero.call("GET", "/v1/account", undefined, me.key)).status, 401);
  assert.equal((await aero.good("GET", "/v1/account", undefined, other.key)).email, other.email);
});

test("unreadable requests get a short answer and don't reach the log", async () => {
  const { key } = await aero.signUp();
  const status = async (...args: Parameters<Aero["call"]>) => (await aero.call(...args)).status;
  const change = { kind: "day", id: "2026-12-24", value: 1, base: 0, age: 0 };
  const sync = (body: unknown) => status("POST", "/v1/sync", body, key);
  for (const wrong of [
    null, [], {}, { since: -1, changes: [] }, { since: 0 }, { since: 0, changes: {} },
    { since: 0, changes: [null] }, { since: 0, changes: [{ ...change, kind: "Day" }] },
    { since: 0, changes: [{ ...change, id: "" }] }, { since: 0, changes: [{ ...change, id: "a b" }] },
    { since: 0, changes: [{ ...change, base: 1.5 }] }, { since: 0, changes: [{ ...change, age: "1" }] },
    { since: 0, changes: [{ ...change, value: undefined }] }, { since: 0, changes: [change, change] },
    { since: 0, changes: Array.from({ length: 1001 }, (_, i) => ({ ...change, id: "d" + i })) },
  ])
    assert.equal(await sync(wrong), 400, JSON.stringify(wrong)?.slice(0, 80));
  assert.equal(await status("POST", "/v1/sync", new TextEncoder().encode("{"), key), 400);
  assert.equal(await status("PUT", "/v1/recordings/r1", new TextEncoder().encode("text"), key), 400);
  assert.equal(await status("GET", "/v1/recordings/none", undefined, key), 404);
  assert.equal(await status("GET", "/v1/recordings/..%2f", undefined, key), 404);
  assert.equal(await status("GET", "/v1/other", undefined, key), 404);
  assert.equal(await status("GET", "/health"), 200);
  assert.equal(await status("POST", "/v1/devices", { email: "a".repeat(5000) }), 413);
  assert.deepEqual(aero.errors, []);
});

test("the database is set up only once", async () => {
  assert.deepEqual(await migrate(aero.db), []);
  assert.deepEqual(await Promise.all([migrate(aero.db), migrate(aero.db)]), [[], []]);
});
