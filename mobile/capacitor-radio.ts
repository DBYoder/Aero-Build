// The phone's Bluetooth through @capacitor-community/bluetooth-le.
import { BleClient, type ScanResult } from "@capacitor-community/bluetooth-le";
import { Mutex, unless } from "./async.ts";
import { PhoneBusy } from "./errors.ts";
import type { Advert, Link, Radio, Service } from "./trainer.ts";

type Ble = typeof BleClient;

const bytes = (v: DataView) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);

class CapacitorLink implements Link {
  ble: Ble;
  address: string;
  isConnected = true;
  services: Service[] = [];
  /** Android runs one operation at a time per connection, so each has a queue. */
  queue = new Mutex();

  constructor(ble: Ble, address: string) {
    this.ble = ble;
    this.address = address;
  }

  async discover() {
    this.services = (await this.ble.getServices(this.address)).map((s) => ({
      uuid: s.uuid.toLowerCase(),
      characteristics: s.characteristics.map(({ uuid, properties }) => ({
        uuid: uuid.toLowerCase(),
        properties,
      })),
    }));
  }

  find(characteristic: string) {
    return this.services.find((s) => s.characteristics.some((c) => c.uuid === characteristic));
  }

  has(characteristic: string) {
    return Boolean(this.find(characteristic));
  }

  service(characteristic: string) {
    const service = this.find(characteristic);
    if (!service) throw Error(`Missing characteristic ${characteristic}`);
    return service.uuid;
  }

  read(characteristic: string) {
    return this.queue.run(async () =>
      bytes(
        await this.ble.read(this.address, this.service(characteristic), characteristic, {
          timeout: 5000,
        }),
      ),
    );
  }

  write(characteristic: string, data: Uint8Array, response = true) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return this.queue.run(() =>
      this.ble[response ? "write" : "writeWithoutResponse"](
        this.address,
        this.service(characteristic),
        characteristic,
        view,
        { timeout: 3000 },
      ),
    );
  }

  notify(characteristic: string, listener: (data: Uint8Array) => void) {
    return this.queue.run(() =>
      this.ble.startNotifications(
        this.address,
        this.service(characteristic),
        characteristic,
        (value) => listener(bytes(value)),
      ),
    );
  }

  async disconnect() {
    this.isConnected = false;
    await this.ble.disconnect(this.address);
  }
}

/** Android's own failures: a general error (133), no link (62) and no free
 * client (257). They often pass within a second. A sensor that is asleep or out
 * of range fails with 133 too, but only after half a minute. */
const HICCUP = /\b(133|62|257)\b/;
const QUICK = 10_000;
const PAUSES = [500, 1000];

export class CapacitorRadio implements Radio {
  ble: Ble;
  ready: Promise<void> | null = null;
  scanning: Promise<Advert[]> | null = null;

  constructor(ble: Ble = BleClient) {
    this.ble = ble;
    // The plugin's single queue would hold every command to the trainer until a
    // sleeping sensor gives up. Each link has its own queue instead.
    ble.disableQueue();
  }

  /** Asks for the Bluetooth permission if Android hasn't given it yet. */
  init() {
    // Android 12+: scan without location permission (see AndroidManifest.xml).
    return (this.ready ??= this.ble
      .initialize({ androidNeverForLocation: true })
      .catch((e) => {
        this.ready = null;
        throw e;
      }));
  }

  scan(seconds: number) {
    return (this.scanning ??= this.collect(seconds).finally(() => (this.scanning = null)));
  }

  async collect(seconds: number) {
    await this.init();
    const found = new Map<string, Advert>();
    await this.ble.requestLEScan({}, (r: ScanResult) => {
      const id = r.device.deviceId;
      const before = found.get(id);
      const manufacturer = { ...before?.manufacturer };
      for (const [company, data] of Object.entries(r.manufacturerData ?? {}))
        manufacturer[company] = bytes(data);
      found.set(id, {
        address: id,
        name: r.localName || r.device.name || before?.name,
        uuids: [...new Set([...(before?.uuids ?? []), ...(r.uuids ?? [])])].map((u) =>
          u.toLowerCase(),
        ),
        rssi: r.rssi,
        manufacturer,
      });
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    } finally {
      await this.ble.stopLEScan();
    }
    return [...found.values()];
  }

  async connect(address: string, lost: () => void, signal: AbortSignal) {
    await this.init();
    // Without this, Android lets the attempt run into its timeout.
    if (!(await this.ble.isEnabled())) throw Error("Bluetooth is off");
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      const began = performance.now();
      try {
        return await this.attempt(address, lost, signal);
      } catch (e) {
        const { message } = e as Error;
        if (signal.aborted || !HICCUP.test(message) || performance.now() - began > QUICK) throw e;
        if (attempt === PAUSES.length) throw new PhoneBusy(message);
        await new Promise((resolve) => setTimeout(resolve, PAUSES[attempt]));
      }
    }
  }

  private async attempt(address: string, lost: () => void, signal: AbortSignal) {
    const link = new CapacitorLink(this.ble, address);
    const onLost = () => {
      link.isConnected = false;
      lost();
    };
    let connected = false;
    try {
      await unless(signal, this.ble.connect(address, onLost, { timeout: 30000 }));
      connected = true;
      await unless(signal, link.discover());
      return link;
    } catch (e) {
      const closed = link.disconnect().catch(() => {});
      // Android doesn't confirm the end of a connection that never came up.
      if (connected) await closed;
      throw e;
    }
  }
}
