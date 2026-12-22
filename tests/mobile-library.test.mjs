// The Android workout library and ride storage. Vectors come from the desktop
// code (tests/test_vectors.py).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { strToU8, zipSync } from "fflate";
import { createCatalog, download, parseCourse, parseZwo } from "../mobile/catalog.ts";
import { createRecords, migrateRecords } from "../mobile/records.ts";
import { createService } from "../mobile/service.ts";
import { memoryStore } from "./memory-store.mjs";

const vectors = JSON.parse(
  readFileSync(new URL("vectors/catalog.json", import.meta.url), "utf8"),
);
const parse = (text) =>
  new DOMParser({
    onError(level, message) {
      if (level !== "warning") throw Error(message);
    },
  }).parseFromString(text, "application/xml");
const attempt = (run) => {
  try {
    return run();
  } catch {
    return null;
  }
};

const ZWO = `<workout_file><name>Easy</name><workout>
  <SteadyState Duration="60" Power="0.5"/></workout></workout_file>`;

/** An archive as GitHub builds it, with the commit in the closing comment. */
function archive(files, comment = "7c8d54f6e3df0000") {
  const data = zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, text]) => [
        "domestique-clean-main/" + name,
        typeof text === "string" ? strToU8(text) : text,
      ]),
    ),
  );
  data[data.length - 2] = comment.length;
  return new Uint8Array([...data, ...strToU8(comment)]);
}
const catalogWith = (data, options = {}, store = memoryStore()) =>
  createCatalog(store, { parse, fetchArchive: async () => data, ...options });

describe("workout files read like catalog.py", () => {
  test("ZWO", () => {
    vectors.zwo.forEach(([text, expected], i) => {
      const row = attempt(() => parseZwo(text, `Folder/${i}.zwo`, "Domestique", parse));
      assert.deepEqual(row, expected, text.slice(0, 400));
    });
  });

  test("ERG and MRC", () => {
    for (const [text, name, ftp, expected] of vectors.courses)
      assert.deepEqual(attempt(() => parseCourse(text, name, ftp)), expected, name);
  });

  test("files chosen on the phone", async () => {
    const call = catalogWith(null);
    for (const [body, expected] of vectors.imports)
      assert.deepEqual(await call("import-files", body), expected);
    const big = { name: "Big.zwo", text: ZWO + " ".repeat(500000) };
    assert.deepEqual((await call("import-files", { files: [big] })).skipped, ["Big.zwo"]);
    const files = Array(51).fill({ name: "a.zwo", text: ZWO });
    await assert.rejects(call("import-files", { files }), /up to 50 files/);
  });
});

describe("Domestique", () => {
  const source = { source: "Domestique" };

  test("imports once, then stays on the phone", async () => {
    const store = memoryStore();
    const call = catalogWith(
      archive({
        "src/workouts/Base/Easy.zwo": ZWO,
        "src/workouts/Base/Free.zwo": ZWO.replace("SteadyState", "FreeRide"),
        "src/workouts/Base/Latin.ZWO": new Uint8Array([...strToU8(ZWO), 0xff]),
        "src/workouts/Base/notes.txt": "x",
        "src/other/Else.zwo": ZWO,
        "setup.py": "x",
      }),
      {},
      store,
    );
    assert.deepEqual(await call("library", source), { rows: [] });
    const result = await call("import", source);
    assert.deepEqual(result, {
      rows: [
        {
          id: "Domestique:Base/Easy.zwo",
          source: "Domestique",
          name: "Easy",
          description: "",
          blocks: [["Steady", 60, 50, null]],
        },
      ],
      skipped: 2,
      revision: "7c8d54f6e3df",
    });
    assert.deepEqual(await catalogWith(null, {}, store)("library", source), result);
  });

  test("a failed import keeps the saved library", async () => {
    const store = memoryStore();
    const good = archive({ "src/workouts/Easy.zwo": ZWO });
    await catalogWith(good, {}, store)("import", source);
    for (const [data, reason] of [
      [good.slice(0, good.length / 2), /download was damaged/],
      [archive({ "src/workouts/Free.zwo": "<x/>" }), /No compatible/],
      [archive({ "src/workouts/Big.zwo": " ".repeat(500001) }), /exceeds limits/],
    ])
      await assert.rejects(catalogWith(data, {}, store)("import", source), reason);
    const riding = catalogWith(good, { riding: () => true, check: 5 }, store);
    await assert.rejects(riding("import", { source: "toString" }), /Unknown workout source/);
    assert.equal((await riding("library", source)).rows.length, 1);
  });

  test("an import waits for the ride, and a second request joins it", async () => {
    let riding = true;
    let downloads = 0;
    const store = memoryStore();
    const catalog = createCatalog(store, {
      riding: () => riding,
      check: 5,
      parse,
      fetchArchive: async () => {
        downloads++;
        return archive({ "src/workouts/Easy.zwo": ZWO });
      },
    });
    const first = catalog("import", source);
    const second = catalog("import", source);
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(downloads, 0);
    riding = false;
    assert.equal((await first).rows.length, 1);
    assert.equal(await second, await first);
    assert.equal(downloads, 1);
    await catalog("import", source);
    assert.equal(downloads, 2);
  });

  test("a slow download goes on, and a stalled one ends", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let stream;
    t.mock.method(globalThis, "fetch", async (_, { signal }) => {
      signal.addEventListener("abort", () => stream.error(signal.reason));
      return new Response(new ReadableStream({ start: (c) => void (stream = c) }));
    });
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const slow = download("https://x");
    for (let i = 0; i < 10; i++) {
      await settle();
      t.mock.timers.tick(29_000);
      stream.enqueue(Uint8Array.of(i));
    }
    await settle();
    stream.close();
    assert.equal((await slow).length, 10);
    const stalled = download("https://x");
    await settle();
    t.mock.timers.tick(30_000);
    await assert.rejects(stalled, { name: "TimeoutError" });
  });

  test("download reports what went wrong", async (t) => {
    const answer = (reply) => t.mock.method(globalThis, "fetch", reply);
    answer(async () => new Response(Uint8Array.of(1, 2, 3)));
    assert.deepEqual(await download("https://x"), Uint8Array.of(1, 2, 3));
    answer(async () => new Response("", { status: 503 }));
    await assert.rejects(download("https://x"), /HTTP 503/);
    answer(async () => {
      throw TypeError("Failed to fetch");
    });
    await assert.rejects(download("https://x"), /Check your internet connection/);
    let sent = 0;
    const chunk = new Uint8Array(30_000_000);
    const endless = { pull: (c) => (sent++, c.enqueue(chunk)) };
    answer(async () => new Response(new ReadableStream(endless)));
    await assert.rejects(download("https://x"), /Archive too large/);
    assert.ok(sent < 7);
    answer(async () => {
      throw new DOMException("signal timed out", "TimeoutError");
    });
    const service = createService({}, { catalog: () => download("https://x") });
    await assert.rejects(service.call("import"), /Connection timed out/);
  });
});

test("rides move out of localStorage once, and none is lost", async () => {
  const ride = (start) => ({ samples: [start], log: { start } });
  const old = {
    "aero:record:a": JSON.stringify({ updated: 1, data: ride(1) }),
    "aero:record:bad": "{",
    "aero:record:pending": JSON.stringify({ updated: 3, data: ride(3) }),
    "aero:record:z": JSON.stringify({ updated: 2, data: ride(2) }),
    "aero:profile": "{}",
  };
  const area = Object.defineProperties(old, {
    getItem: { value: (k) => old[k] ?? null },
    removeItem: { value: (k) => delete old[k] },
  });
  const full = { ...memoryStore(), write: () => Promise.reject(Error("full")) };
  await assert.rejects(migrateRecords(full, area));
  assert.equal(Object.keys(old).length, 5);

  const store = memoryStore();
  await migrateRecords(store, area);
  assert.deepEqual(Object.keys(old), ["aero:record:bad", "aero:profile"]);
  const record = createRecords(store);
  assert.deepEqual(await record({ action: "logs" }), [{ start: 2 }, { start: 1 }]);
  assert.deepEqual(await record({ action: "get", id: "pending" }), ride(3));
  assert.deepEqual(await record({ action: "get", id: "a" }), ride(1));
});
