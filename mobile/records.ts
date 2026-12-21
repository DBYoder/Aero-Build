// Ride recordings, as record() in storage.py, kept in WebView storage.
// Spike limitation: localStorage holds a few MB. Move to the filesystem or
// SQLite before real use.
import { Refusal } from "./trainer.ts";

export interface KeyValue {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const PREFIX = "aero:record:";

type Stored = { updated: number; data: Record<string, any> };

export function createRecords(store: KeyValue, now: () => number = Date.now) {
  let sequence = 0;
  const read = (id: string): Stored | null => {
    const text = store.getItem(PREFIX + id);
    return text ? JSON.parse(text) : null;
  };
  return function record(body: Record<string, any>) {
    const id: string = body.id ?? "";
    const action = body.action;
    if (action === "put" || action === "finish") {
      // Same-millisecond writes still sort in order.
      store.setItem(
        PREFIX + id,
        JSON.stringify({ updated: now() * 1000 + (sequence++ % 1000), data: body.data }),
      );
      if (action === "finish" && id !== "pending" && body.data?.log)
        store.removeItem(PREFIX + "pending");
    } else if (action === "delete") {
      store.removeItem(PREFIX + id);
    } else if (action === "get") {
      return read(id)?.data ?? null;
    } else if (action === "logs") {
      const rows: Stored[] = [];
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (!key?.startsWith(PREFIX) || key === PREFIX + "pending") continue;
        const row = read(key.slice(PREFIX.length));
        if (row?.data?.log) rows.push(row);
      }
      rows.sort((a, b) => b.updated - a.updated);
      return rows
        .map((r) => r.data.log)
        .sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0));
    } else {
      throw new Refusal("Invalid recording operation");
    }
    return true;
  };
}
