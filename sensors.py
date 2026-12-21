import struct
import sys
import time
from statistics import median

from bleak import BLEDevice
from bleak.uuids import normalize_uuid_16 as uuid

from inputs import ZAP, ZWIFT_RIDE_SVC

# First slot retains the original preference and diagnostic keys.
METER_ROLES = ("power", "powerB", "powerC")


def sensor_profile(role):
    return "power" if role in METER_ROLES else role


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
    """Estimate a stable difference between two meters, never chase individual strokes.

    The trainer already runs its own ERG controller. This outer loop learns only
    a bounded bias from independent, fresh, near-simultaneous measurement pairs.

    Meter disagreement belongs to the equipment, not to one interval, so the
    learned bias is kept as a fraction of the target. A new target, a coast or a
    pause starts from that correction instead of from zero. Learning still waits
    for a settled, steady segment. Create a new instance when the devices change.
    """

    def __init__(self):
        self.ratio = 0.0
        self.pause()

    def pause(self):
        """Forget the current segment and keep the learned ratio."""
        self.plan = None
        self.offset = 0
        self.window = []
        self.previous = None
        self.cadence = None
        self.settle = self.review = 0
        self.phase = "settling"

    @staticmethod
    def limit(target):
        return min(20, round(target * 0.08))

    def carried(self, target):
        limit = self.limit(target)
        return max(-limit, min(limit, 2000 - target, round(self.ratio * target)))

    def correct(self, target, trainer, meter, now, *, stamps=None, cadence=None):
        if target != self.plan:
            self.pause()
            self.plan = target
            self.offset = self.carried(target)
            self.settle = now + 7
            return target + self.offset
        if min(trainer, meter) < 30:
            # Coasting or a dropout: stop sampling, keep the learned correction.
            self.window.clear()
            self.previous = None
            self.settle = max(self.settle, now + 7)
            self.phase = "settling"
            return target + self.offset

        times = stamps or (now, now)
        if (
            now - min(times) > 1.8
            or abs(times[0] - times[1]) > 1.2
            or (self.previous and any(a <= b for a, b in zip(times, self.previous)))
        ):
            if now >= self.settle:
                self.phase = "holding"
            return target + self.offset

        self.previous = times
        jump = (
            cadence is not None
            and self.cadence is not None
            and abs(cadence - self.cadence) > 8
        )
        self.cadence = cadence
        if jump or (cadence is not None and cadence < 40):
            self.settle = max(self.settle, now + 5)
            self.window.clear()
        if now < self.settle:
            self.phase = "settling"
            return target + self.offset

        self.window = [p for p in self.window if now - p[0] <= 15]
        self.window.append((now, trainer - meter, trainer))
        self.phase = "sampling"
        if now < self.review or len(self.window) < 10 or now - self.window[0][0] < 9:
            return target + self.offset

        self.review = now + 8
        errors = [p[1] for p in self.window]
        bias = median(errors)
        spread = median(abs(v - bias) for v in errors)
        tracker = median(p[2] for p in self.window)
        # A burst of high or low strokes can skew a whole review. Require
        # sustained error in both halves before moving the ERG setpoint.
        middle = len(errors) // 2
        deadband = max(2, target * 0.015)
        direction = 1 if bias > self.offset else -1
        agrees = all(
            (median(half) - self.offset) * direction > deadband
            for half in (errors[:middle], errors[middle:])
        )
        # Reject unsettled ERG, implausible discrepancies and erratic pairs.
        if (
            spread > max(9, target * 0.065)
            or abs(bias) > max(40, target * 0.22)
            or abs(tracker - target - self.offset) > max(12, target * 0.08)
        ):
            self.phase = "holding"
        elif abs(bias - self.offset) <= deadband:
            self.phase = "steady"
        elif not agrees:
            self.phase = "holding"
        else:
            limit = self.limit(target)
            step = max(-2, min(2, round((bias - self.offset) * 0.4)))
            self.offset = max(-limit, min(limit, 2000 - target, self.offset + step))
            self.ratio = self.offset / target
            self.phase = "adjusting"
        return target + self.offset
