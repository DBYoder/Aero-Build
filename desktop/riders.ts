import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { riderStore } from "./profile";

export type Rider = { id: string; name: string };

/** Several people can ride on one computer. The first one's files are where they always were,
 * and the id is empty. The others have a folder each, here and beside the rides (storage.py). */
export function riderDir(store: string, id: string) {
  if (!/^([0-9a-f]{12})?$/.test(id) || id.length % 12) throw Error("Unknown rider");
  return id ? path.join(store, "riders", id) : store;
}

/** Who has finished the first start. The first rider is always there. */
export function riders(store: string): Rider[] {
  const others = ids(store)
    .map((id) => ({ id, profile: profileOf(store, id), since: fs.statSync(riderDir(store, id)).birthtimeMs }))
    .filter(({ profile }) => profile.welcomed)
    .sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
  return [{ id: "", profile: profileOf(store, "") }, ...others].map(({ id, profile }) => ({
    id,
    name: String(profile.name || "Rider"),
  }));
}

/** A folder for one more rider. One who never finished the first start is taken again. */
export function addRider(store: string) {
  const id = ids(store).find((id) => !profileOf(store, id).welcomed) ?? randomBytes(6).toString("hex");
  fs.mkdirSync(riderDir(store, id), { recursive: true, mode: 0o700 });
  return id;
}

/** All that this computer has of a rider, but for the FIT files in the documents. */
export function removeRider(folders: string[], id: string) {
  if (!id) throw Error("Unknown rider");
  for (const folder of new Set(folders)) fs.rmSync(riderDir(folder, id), { recursive: true, force: true });
}

function ids(store: string) {
  try {
    return fs.readdirSync(path.join(store, "riders")).filter((id) => /^[0-9a-f]{12}$/.test(id));
  } catch {
    return [];
  }
}
const profileOf = (store: string, id: string) =>
  (riderStore(riderDir(store, id)).read().profile ?? {}) as { name?: string; welcomed?: boolean };
