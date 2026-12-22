import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Connection, Database } from "./database.ts";
import { transaction } from "./database.ts";
import { Refused } from "./refused.ts";
import { used } from "./sync.ts";

// 32 MB and about 0.1 s for each guess. The numbers are in the hash, so that they
// can go up later.
const COST = { N: 2 ** 15, r: 8, p: 3 };

const derive = (password: string, salt: Buffer, cost: typeof COST) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, { ...cost, maxmem: 2 ** 26 }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

async function hash(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return [COST.N, COST.r, COST.p, salt.toString("base64"), key.toString("base64")].join("$");
}

async function matches(password: string, saved: string) {
  const [N, r, p, salt, key] = saved.split("$");
  const cost = { N: Number(N), r: Number(r), p: Number(p) };
  const given = await derive(password, Buffer.from(salt!, "base64"), cost);
  return timingSafeEqual(given, Buffer.from(key!, "base64"));
}
// Checked when there is no such account, so that the answer takes as long.
const nobody = hash(randomBytes(16).toString("hex"));

const sha256 = (text: string) => createHash("sha256").update(text).digest();

function readEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@\0]+@[^\s@\0]+\.[^\s@\0]+$/.test(email))
    throw new Refused(400, "Check your email address");
  return email;
}

function readPassword(value: unknown) {
  if (typeof value !== "string" || value.length < 10 || value.length > 200)
    throw new Refused(400, "Use a password of at least 10 characters");
  return value;
}

/** Signs a device in. Its key is shown once; the database has only the hash. */
async function addDevice(c: Pick<Connection, "query">, account: string, device: any) {
  const platform = device?.platform;
  if (platform !== "android" && platform !== "desktop")
    throw new Refused(400, "Unreadable request");
  const name = String(device.name ?? "").replace(/[^\p{L}\p{N} .()'’+-]/gu, "").trim().slice(0, 60);
  const key = randomBytes(32).toString("base64url");
  const { rows } = await c.query(
    "INSERT INTO devices (account_id, name, platform, key_hash) VALUES ($1, $2, $3, $4) RETURNING id",
    [account, name || (platform === "android" ? "Phone" : "Computer"), platform, sha256(key)],
  );
  return { key, device: rows[0].id as string, account };
}

export type Who = { account: string; device: string };

/** Riders type it on a phone, so only its letters and digits count. */
const plain = (code: unknown) => String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** `code` keeps strangers out while the server is private. Without one, nobody can
 * create an account. */
export async function signUp(db: Database, body: any, code: string | undefined) {
  if (!plain(code)) throw new Refused(403, "New accounts are closed");
  if (!timingSafeEqual(sha256(plain(body?.code)), sha256(plain(code))))
    throw new Refused(403, "That invite code isn’t right");
  const email = readEmail(body?.email);
  const password = await hash(readPassword(body?.password));
  return transaction(db, async (c) => {
    const { rows } = await c.query(
      "INSERT INTO accounts (email, password) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id",
      [email, password],
    );
    if (!rows.length) throw new Refused(409, "This email has an account. Sign in instead.");
    return addDevice(c, rows[0].id, body?.device);
  });
}

export async function signIn(db: Database, body: any) {
  const email = readEmail(body?.email);
  const { rows } = await db.query("SELECT id, password FROM accounts WHERE email = $1", [email]);
  const good = await matches(String(body?.password ?? "").slice(0, 200), rows[0]?.password ?? (await nobody));
  if (!rows.length || !good) throw new Refused(401, "Wrong email or password");
  return addDevice(db, rows[0].id, body?.device);
}

/** The device that has this key. */
export async function known(db: Database, key: string): Promise<Who> {
  const { rows } = await db.query(
    "UPDATE devices SET seen_at = now() WHERE key_hash = $1 RETURNING id AS device, account_id AS account",
    [sha256(key)],
  );
  if (!rows.length) throw new Refused(401, "Sign in again");
  return rows[0];
}

export async function overview(db: Database, { account, device }: Who, quota: number) {
  const [{ rows: accounts }, { rows: devices }, { bytes }] = await Promise.all([
    db.query("SELECT email FROM accounts WHERE id = $1", [account]),
    db.query(
      `SELECT id, name, platform, seen_at AS seen, id = $2 AS here
       FROM devices WHERE account_id = $1 ORDER BY seen_at DESC`,
      [account, device],
    ),
    used(db, account),
  ]);
  if (!accounts.length) throw new Refused(401, "Sign in again");
  return { email: accounts[0].email, devices, used: bytes, quota };
}

export const signOut = (db: Database, { account }: Who, device: string) =>
  db.query("DELETE FROM devices WHERE account_id = $1 AND id::text = $2", [account, device]);

/** Aero sends no email, so a device that is signed in is the way back in for a rider
 * who forgot the password. The other devices are signed out. */
export async function changePassword(db: Database, { account, device }: Who, body: any) {
  const password = await hash(readPassword(body?.password));
  await transaction(db, async (c) => {
    await c.query("UPDATE accounts SET password = $2 WHERE id = $1", [account, password]);
    await c.query("DELETE FROM devices WHERE account_id = $1 AND id <> $2", [account, device]);
  });
}

/** Deletes the account and all its data. */
export async function close(db: Database, { account }: Who, body: any) {
  const { rows } = await db.query("SELECT password FROM accounts WHERE id = $1", [account]);
  if (!rows.length || !(await matches(String(body?.password ?? "").slice(0, 200), rows[0].password)))
    throw new Refused(403, "Wrong password");
  await db.query("DELETE FROM accounts WHERE id = $1", [account]);
}
