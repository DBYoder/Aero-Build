// The API that Aero on Android and on the desktop talks to. Their native side makes
// the requests, so web pages have no access: there are no CORS headers and no cookies.
import { createServer, type IncomingMessage } from "node:http";
import { changePassword, close, known, overview, signIn, signOut, signUp } from "./accounts.ts";
import type { Database } from "./database.ts";
import { createLimiter } from "./limiter.ts";
import { Refused } from "./refused.ts";
import { loadRecording, RIDE, saveRecording, sync } from "./sync.ts";

export type Options = {
  /** Riders need it to create an account. */
  signUpCode?: string | undefined;
  /** Bytes for each account. */
  quota?: number;
  log?: (message: string, error: unknown) => void;
  now?: () => number;
};

/** Without the details of a database error, which can have the rider's data in them. */
const logError = (message: string, error: unknown) =>
  console.error(message, error instanceof Error ? error.stack : error);

const MAX_JSON = 8_000_000;
const MAX_RECORDING = 16_000_000; // As in sync.py. A 12-hour ride has about 2 MB.

async function read(req: IncomingMessage, most: number) {
  const tooLarge = new Refused(413, "Too large");
  if (Number(req.headers["content-length"] ?? 0) > most) throw tooLarge;
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > most) throw tooLarge;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function json(req: IncomingMessage, most = 4096) {
  try {
    return JSON.parse((await read(req, most)).toString("utf8"));
  } catch (e) {
    throw e instanceof SyntaxError ? new Refused(400, "Unreadable request") : e;
  }
}

export function createApp(
  db: Database,
  { signUpCode, quota = 500_000_000, log = logError, now = Date.now }: Options = {},
) {
  const count = createLimiter(now);

  async function answer(req: IncomingMessage): Promise<unknown> {
    const { pathname } = new URL(req.url ?? "/", "http://aero");
    const route = `${req.method} ${pathname}`;
    if (route === "GET /health") {
      await db.query("SELECT 1");
      return {};
    }
    // Railway sets this header itself. A client can't choose it.
    const from = String(req.headers["x-real-ip"] ?? req.socket.remoteAddress);
    if (route === "POST /v1/accounts") {
      count("from " + from, 30);
      return signUp(db, await json(req), signUpCode);
    }
    if (route === "POST /v1/devices") {
      count("from " + from, 30);
      const body = await json(req);
      count("email " + String(body?.email).trim().toLowerCase(), 100);
      return signIn(db, body);
    }

    const key = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? "")?.[1];
    if (!key) throw new Refused(401, "Sign in again");
    const who = await known(db, key);
    if (route === "POST /v1/sync")
      return sync(db, who.account, await json(req, MAX_JSON), { quota, now });
    if (route === "GET /v1/account") return overview(db, who, quota);
    if (route === "PUT /v1/account/password") return changePassword(db, who, await json(req));
    if (route === "POST /v1/account/delete") {
      count("delete " + who.account, 10);
      return close(db, who, await json(req));
    }
    const [, folder, id = ""] = /^\/v1\/(recordings|devices)\/([\w-]+)$/.exec(pathname) ?? [];
    if (folder === "devices" && req.method === "DELETE")
      return signOut(db, who, id === "this" ? who.device : id);
    if (folder === "recordings" && RIDE.test(id)) {
      if (req.method === "GET") return loadRecording(db, who.account, id);
      if (req.method === "PUT")
        return saveRecording(db, who.account, id, await read(req, MAX_RECORDING), quota);
    }
    throw new Refused(404, "Update Aero, then try again");
  }

  const server = createServer(async (req, res) => {
    let status = 200;
    let reply: unknown;
    try {
      reply = await answer(req);
    } catch (e) {
      if (e instanceof Refused) {
        status = e.status;
        reply = { error: e.message };
      } else {
        if (!req.destroyed) log(`${req.method} ${req.url?.split("/").slice(0, 3).join("/")}`, e);
        status = 500;
        reply = { error: "Something went wrong. Try again later." };
      }
    }
    if (res.destroyed) return;
    const binary = Buffer.isBuffer(reply);
    const body = binary ? (reply as Buffer) : Buffer.from(JSON.stringify(isPlain(reply) ? reply : {}));
    res.writeHead(status, {
      "Content-Type": binary ? "application/gzip" : "application/json",
      "Content-Length": body.length,
      "Cache-Control": "no-store",
      // The rest of a request that was too large isn't read.
      ...(req.complete ? {} : { Connection: "close" }),
    });
    res.end(body);
  });
  server.requestTimeout = 120_000;
  return server;
}
const isPlain = (v: unknown) => Object.getPrototypeOf(v ?? 0) === Object.prototype;
