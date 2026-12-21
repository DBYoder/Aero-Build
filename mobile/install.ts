// Entry for the Android build (vite --mode mobile). Replaces the desktop's local
// HTTP service with the in-app service before the UI starts.
import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import { installBridge, type KeyVault } from "./bridge.ts";
import { CapacitorRadio } from "./capacitor-radio.ts";
import { createCatalog } from "./catalog.ts";
import { createIntervals } from "./intervals.ts";
import { createRecords, migrateRecords } from "./records.ts";
import { createService } from "./service.ts";
import { openStore } from "./store.ts";
import { Trainer } from "./trainer.ts";

const trainer = new Trainer(new CapacitorRadio());
const store = openStore();
// Ask Android not to clear the rides when the phone runs low on space.
void navigator.storage?.persist?.();
await migrateRecords(store, localStorage).catch((e) =>
  console.error("Could not move saved rides", e),
);
const service = createService(trainer, {
  record: createRecords(store),
  intervals: createIntervals((request) => CapacitorHttp.request(request)),
  catalog: createCatalog(store, { riding: () => trainer.owner !== null }),
});
setInterval(() => void trainer.watchdog(), 500);
setInterval(() => void trainer.maintain(), 5000);

const scope = globalThis as unknown as Record<string, unknown>;
scope.__aeroService = service;
installBridge(
  scope,
  Capacitor.getPlatform() === "android"
    ? registerPlugin<KeyVault>("KeyVault")
    : null,
);
