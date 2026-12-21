// A phone and its sensors for the Bluetooth tests. `room` is the number of
// connections it can hold, and a device in `asleep` never answers.
import { BIKE, CONTROL, CYCLING_POWER, FEATURE, FTMS, HEART, HEART_RATE, POWER } from "../mobile/protocol.ts";
import { PhoneBusy } from "../mobile/errors.ts";

export const devices = () => ({
  kickr: { uuids: [FTMS], chars: [BIKE, CONTROL, FEATURE] },
  other: { uuids: [FTMS], chars: [BIKE, CONTROL, FEATURE] },
  meter: { uuids: [CYCLING_POWER], chars: [POWER] },
  strap: { uuids: [HEART_RATE], chars: [HEART] },
  strap2: { uuids: [HEART_RATE], chars: [HEART] },
});

export const settle = async (turns = 1) => {
  for (let i = 0; i < turns; i++) await new Promise((resolve) => setImmediate(resolve));
};

export class FakePhone {
  devices = devices();
  room = Infinity;
  asleep = new Set();
  links = [];
  log = [];
  feature = 8;
  advert(address) {
    return { address, name: address, uuids: this.devices[address].uuids };
  }
  async scan() {
    return Object.keys(this.devices).map((address) => this.advert(address));
  }
  open() {
    return this.links.filter((l) => l.isConnected).map((l) => l.address);
  }
  link(address) {
    return this.links.findLast((l) => l.address === address);
  }
  async connect(address, lost, signal) {
    this.log.push("connect " + address);
    if (this.open().length >= this.room) throw new PhoneBusy("133");
    if (this.asleep.has(address))
      await new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason)),
      );
    const { chars } = this.devices[address];
    if (!chars.length) throw Error("no services");
    const phone = this;
    const link = {
      address,
      isConnected: true,
      services: [],
      listeners: {},
      frames: [],
      has: (c) => chars.includes(c),
      read: async () => Uint8Array.of(0, 0, 0, 0, phone.feature, 0, 0, 0),
      async write(c, data) {
        link.frames.push([...data]);
        phone.answer?.(Uint8Array.of(128, data[0], 1));
      },
      notify: async (c, fn) => void (link.listeners[c] = fn),
      async disconnect() {
        if (link.isConnected) phone.log.push("disconnect " + address);
        link.isConnected = false;
      },
      drop() {
        link.isConnected = false;
        lost();
      },
    };
    this.links.push(link);
    return link;
  }
}
