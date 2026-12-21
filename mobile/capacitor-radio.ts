// The phone's Bluetooth through @capacitor-community/bluetooth-le.
import { BleClient, type ScanResult } from "@capacitor-community/bluetooth-le";
import type { Advert, Link, Radio } from "./trainer.ts";

const bytes = (v: DataView) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);

class CapacitorLink implements Link {
  address: string;
  isConnected = true;
  services = new Map<string, string>();

  constructor(address: string) {
    this.address = address;
  }

  has(characteristic: string) {
    return this.services.has(characteristic);
  }

  service(characteristic: string) {
    const service = this.services.get(characteristic);
    if (!service) throw Error(`Missing characteristic ${characteristic}`);
    return service;
  }

  async read(characteristic: string) {
    return bytes(
      await BleClient.read(this.address, this.service(characteristic), characteristic, {
        timeout: 5000,
      }),
    );
  }

  async write(characteristic: string, data: Uint8Array) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    await BleClient.write(this.address, this.service(characteristic), characteristic, view, {
      timeout: 3000,
    });
  }

  async notify(characteristic: string, listener: (data: Uint8Array) => void) {
    await BleClient.startNotifications(
      this.address,
      this.service(characteristic),
      characteristic,
      (value) => listener(bytes(value)),
    );
  }

  async disconnect() {
    this.isConnected = false;
    await BleClient.disconnect(this.address);
  }
}

export class CapacitorRadio implements Radio {
  ready: Promise<void> | null = null;
  scanning: Promise<Advert[]> | null = null;

  init() {
    // Android 12+: scan without location permission (see AndroidManifest.xml).
    return (this.ready ??= BleClient.initialize({ androidNeverForLocation: true }));
  }

  scan(seconds: number) {
    return (this.scanning ??= this.collect(seconds).finally(() => (this.scanning = null)));
  }

  async collect(seconds: number) {
    await this.init();
    const found = new Map<string, Advert>();
    await BleClient.requestLEScan({}, (r: ScanResult) => {
      const id = r.device.deviceId;
      const before = found.get(id);
      found.set(id, {
        address: id,
        name: r.localName || r.device.name || before?.name,
        uuids: [...new Set([...(before?.uuids ?? []), ...(r.uuids ?? [])])].map((u) =>
          u.toLowerCase(),
        ),
        rssi: r.rssi,
      });
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    } finally {
      await BleClient.stopLEScan();
    }
    return [...found.values()];
  }

  async connect(address: string, lost: () => void) {
    await this.init();
    const link = new CapacitorLink(address);
    await BleClient.connect(
      address,
      () => {
        link.isConnected = false;
        lost();
      },
      { timeout: 30000 },
    );
    try {
      for (const service of await BleClient.getServices(address))
        for (const c of service.characteristics)
          link.services.set(c.uuid.toLowerCase(), service.uuid.toLowerCase());
      return link;
    } catch (e) {
      await link.disconnect().catch(() => {});
      throw e;
    }
  }
}
