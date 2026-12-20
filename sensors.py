import struct
import sys
import time

from bleak import BLEDevice
from bleak.uuids import normalize_uuid_16 as uuid

from inputs import ZAP, ZWIFT_RIDE_SVC

POWER = uuid(0x2A63)
CSC = uuid(0x2A5B)
ROLES = {
    uuid(0x1826): "trainer",
    uuid(0x1818): "power",
    uuid(0x180D): "belt",
    uuid(0x1816): "combined",
    ZAP: "play",
    ZWIFT_RIDE_SVC: "play",
}


async def known():
    if sys.platform.startswith("linux"):
        # Bleak 3.1 BlueZ manager retains connected devices even after adverts stop.
        from bleak.backends.bluezdbus.manager import get_global_bluez_manager

        manager = await get_global_bluez_manager()
        for path, p in manager._iter_device_props():
            if (
                p.get("Paired")
                or p.get("Connected")
                or set(p.get("UUIDs", [])) & ROLES.keys()
            ):
                yield (
                    BLEDevice(p["Address"], p.get("Name"), {"path": path, "props": p}),
                    p.get("UUIDs", []),
                    "OS connected"
                    if p.get("Connected")
                    else "Paired"
                    if p.get("Paired")
                    else "Remembered",
                )
    elif sys.platform == "win32":
        from winrt.windows.devices.bluetooth import BluetoothLEDevice
        from winrt.windows.devices.enumeration import DeviceInformation

        selector = BluetoothLEDevice.get_device_selector_from_pairing_state(True)
        for info in await DeviceInformation.find_all_async_aqs_filter(selector):
            addr = info.id[-17:].upper()
            if addr.count(":") == 5:
                yield BLEDevice(addr, info.name, {}), [], "Paired"


class Revolutions:
    def __init__(self):
        self.previous = {}

    def parse(self, data, power, wheel):
        result = {}
        if power:
            flags, watts = struct.unpack_from("<Hh", data)
            result["watts"] = max(0, watts)
            i = 4 + int(bool(flags & 1)) + 2 * int(bool(flags & 4))
            flags = (flags >> 4) & 3
        else:
            flags = data[0]
            i = 1
        for bit, key, size, ticks in [
            (1, "kph", 4, 2048 if power else 1024),
            (2, "rpm", 2, 1024),
        ]:
            if not flags & bit:
                continue
            turns = int.from_bytes(data[i : i + size], "little")
            (event,) = struct.unpack_from("<H", data, i + size)
            i += size + 2
            now = time.monotonic()
            last = self.previous.get(key)
            if last and now - last[2] < 60:
                delta = (event - last[1]) & 65535
                change = (turns - last[0]) % (1 << (size * 8))
                if not delta or not change:
                    if now - last[2] >= 3:
                        result[key] = 0
                    continue
                rate = change * ticks / delta * (60 if bit == 2 else wheel * 3.6)
                if rate <= (260 if bit == 2 else 160):
                    result[key] = round(rate, 1) if bit == 1 else round(rate)
            self.previous[key] = (turns, event, now)
        return result


class PowerMatch:
    """Slow, bounded offset adjustment. Never chase coasting or an interval transition."""

    def __init__(self):
        self.plan = None
        self.offset = 0
        self.errors = []
        self.last = 0

    def correct(self, target, trainer, meter, now):
        if target != self.plan or min(trainer, meter) < 30:
            self.plan = target
            self.errors = []
            self.offset = 0
            self.last = now
        if now - self.last >= 1:
            self.last = now
            self.errors.append(trainer - meter)
            if len(self.errors) >= 5:
                avg = sum(self.errors) / len(self.errors)
                limit = min(30, round(target * 0.12))
                self.offset = max(
                    -limit,
                    min(limit, self.offset + round(max(-4, min(4, avg - self.offset)))),
                )
                self.errors = []
        return max(1, min(2000, target + self.offset))
