// Entry for the Android build (vite --mode mobile). Replaces the desktop's local
// HTTP service with the in-app service before the UI starts.
import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { BleClient, BluetoothLe } from "@capacitor-community/bluetooth-le";
import { installBridge, type Device, type KeyVault } from "./bridge.ts";
import { CapacitorRadio } from "./capacitor-radio.ts";
import { createCatalog } from "./catalog.ts";
import { watchGamepads } from "./gamepads.ts";
import { createIntervals } from "./intervals.ts";
import { createPads } from "./pads.ts";
import { createPairing } from "./pairing.ts";
import { createRecords, migrateRecords } from "./records.ts";
import { createService } from "./service.ts";
import { openStore } from "./store.ts";
import { Trainer } from "./trainer.ts";

const radio = new CapacitorRadio();
const trainer = new Trainer(radio);
const visible = () => !document.hidden;
const pads = createPads(localStorage, visible);
trainer.pads.report = pads.update;
watchGamepads(trainer.pads, visible);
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
  pairing: createPairing({
    isEnabled: () => BleClient.isEnabled(),
    requestEnable: () => BleClient.requestEnable(),
    isLocationEnabled: () => BleClient.isLocationEnabled(),
    openLocationSettings: () => BleClient.openLocationSettings(),
    openAppSettings: () => BleClient.openAppSettings(),
    // Every Capacitor plugin has this method. This one leaves it out of its types.
    permissions: () => (BluetoothLe as any).checkPermissions(),
    init: () => radio.init(),
  }),
});
setInterval(() => void trainer.watchdog(), 500);
setInterval(() => void trainer.maintain(), 5000);

const scope = globalThis as unknown as Record<string, unknown>;
scope.__aeroService = service;
const android = Capacitor.getPlatform() === "android";
installBridge(
  scope,
  android ? registerPlugin<KeyVault>("KeyVault") : null,
  android ? registerPlugin<Device>("AeroDevice") : null,
  pads,
);
// back.mjs takes the press while a ride, a sheet or an inner screen is open.
void App.addListener("backButton", () => {
  if (window.dispatchEvent(new Event("aero:back", { cancelable: true })))
    void App.minimizeApp();
});
document.documentElement.dataset.android = "";
