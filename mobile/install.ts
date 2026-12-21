// Entry for the Android build (vite --mode mobile). Replaces the desktop's local
// HTTP service with the in-app service before the UI starts.
import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import { installBridge, type KeyVault } from "./bridge.ts";
import { CapacitorRadio } from "./capacitor-radio.ts";
import { createIntervals } from "./intervals.ts";
import { createRecords } from "./records.ts";
import { createService } from "./service.ts";
import { Trainer } from "./trainer.ts";

const trainer = new Trainer(new CapacitorRadio());
const service = createService(
  trainer,
  createRecords(localStorage),
  createIntervals((request) => CapacitorHttp.request(request)),
);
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
