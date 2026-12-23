import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import trainer
from bleak.exc import (
    BleakBluetoothNotAvailableError,
    BleakBluetoothNotAvailableReason,
)
from trainer import Trainer

from tests.test_ble_rescan import client, no_cache, snapshot


class Air:
    """Bluetooth passes that take no time, unless a test holds one."""

    def __init__(self, *passes):
        self.passes = list(passes)
        self.started = 0
        self.ended = 0
        self.hold = None

    async def discover(self, **_):
        self.started += 1
        rows = self.passes.pop(0) if len(self.passes) > 1 else self.passes[0]
        try:
            if self.hold:
                await self.hold.wait()
            await asyncio.sleep(0.01)
        finally:
            self.ended += 1
        return rows


async def until(check):
    async with asyncio.timeout(3):
        while not check():
            await asyncio.sleep(0.01)


class ScanFailureTests(unittest.TestCase):
    def test_a_refused_permission_says_where_to_allow_it(self):
        why = BleakBluetoothNotAvailableReason
        refused = BleakBluetoothNotAvailableError("Denied", why.DENIED_BY_USER)
        self.assertIn("System Settings", trainer.scan_failure(refused))
        off = BleakBluetoothNotAvailableError("Bluetooth is off", why.POWERED_OFF)
        self.assertEqual(trainer.scan_failure(off), "Bluetooth scan: Bluetooth is off")
        self.assertEqual(trainer.scan_failure(OSError("x")), "Bluetooth scan: x")


class LiveScanTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.file = Path(folder.name) / "sensors.json"

    def air(self, *passes):
        air = Air(*passes)
        for name, value in (
            ("known", no_cache),
            ("BleakScanner", SimpleNamespace(discover=air.discover, find_device_by_address=AsyncMock(return_value=None))),
            ("BleakClient", lambda d, **_: client(d.address)),
        ):
            p = patch.object(trainer, name, value)
            p.start()
            self.addCleanup(p.stop)
        return air

    async def scanning(self, t):
        await t.listen(True)
        self.addAsyncCleanup(t.listen, False)

    async def test_a_sensor_that_wakes_late_joins_the_list(self):
        air, t = self.air(snapshot("kickr"), snapshot("strap")), Trainer()
        await self.scanning(t)
        self.assertTrue(t.status()["scanning"])
        await until(lambda: "strap" in t.found)
        self.assertEqual(set(t.status()["found"]), {"kickr", "strap"})
        # The first one can still be connected, though later passes missed it.
        await until(lambda: air.started > 3)
        self.assertEqual({"kickr", "strap"} - set(t.devices), set())
        await t.listen(False)
        self.assertEqual(air.started, air.ended)
        self.assertFalse(t.status()["scanning"])
        self.assertEqual(set(t.status()["found"]), {"kickr", "strap"})
        t.found_until = 0
        self.assertEqual(t.status()["found"], {})
        # A new scan starts with an empty list.
        air.passes = [snapshot("strap")]
        await self.scanning(t)
        await until(lambda: "strap" in t.found)
        self.assertEqual(set(t.found), {"strap"})
        self.assertNotIn("kickr", t.devices)

    async def test_connecting_does_not_wait_for_the_scan(self):
        air, t = self.air(snapshot("kickr", "strap")), Trainer()
        await self.scanning(t)
        await until(lambda: "strap" in t.found)
        air.hold = asyncio.Event()
        await until(lambda: air.started > air.ended)
        await asyncio.wait_for(t.connect("trainer", "kickr"), 1)
        await asyncio.wait_for(t.connect("belt", "strap"), 1)
        self.assertEqual(set(t.status()["devices"]), {"trainer", "belt"})
        # The scan goes on for the next sensor.
        self.assertTrue(t.status()["scanning"])
        air.hold.set()
        before = air.ended
        await until(lambda: air.ended > before + 1)

    async def test_it_ends_by_itself_and_when_the_ride_starts(self):
        air, t = self.air(snapshot("kickr")), Trainer()
        with patch.object(trainer, "LIVE_SCAN", 0.1):
            await self.scanning(t)
            await until(lambda: not t.status()["scanning"])
        await self.scanning(t)
        air.hold = asyncio.Event()
        await until(lambda: air.started > air.ended)
        with self.assertRaisesRegex(ValueError, "signal|Connect|trainer"):
            await t.control("me", 100, start=True)
        await until(lambda: not t.status()["scanning"])
        self.assertEqual(air.started, air.ended)
        t.owner = "me"
        with self.assertRaisesRegex(ValueError, "Pause"):
            await t.listen(True)
        t.owner = None

    async def test_a_radio_problem_is_shown_and_ends_the_scan(self):
        self.air({})
        t = Trainer()
        with patch.object(trainer.BleakScanner, "discover", AsyncMock(side_effect=OSError("Bluetooth is off"))):
            await self.scanning(t)
            await until(lambda: not t.status()["scanning"])
        self.assertIn("Bluetooth is off", t.status()["alert"])
        await self.scanning(t)
        await until(lambda: not t.alert)

    async def test_sensors_return_after_a_restart(self):
        self.air(snapshot("kickr", "strap"))
        first = Trainer()
        first.remember(self.file)
        await first.scan()
        await first.connect("trainer", "kickr")
        await first.connect("belt", "strap")

        t = Trainer()
        t.remember(self.file)
        self.assertEqual(t.wanted, {"trainer": "kickr", "belt": "strap"})
        self.assertEqual(t.status()["names"]["belt"], first.listing["strap"]["name"])
        self.assertEqual(t.status()["devices"], {})
        # Asleep. Then one is heard by Aero's own check, the other by a scan.
        await t.maintain_links()
        self.assertEqual(t.status()["devices"], {})
        t.next_retry.clear()
        found = snapshot("kickr")["kickr"][0]
        with patch.object(trainer.BleakScanner, "find_device_by_address", AsyncMock(side_effect=lambda a, **_: found if a == "kickr" else None)):
            await t.maintain_links()
            await t.maintain_links()
        self.assertEqual(set(t.status()["devices"]), {"trainer"})
        await self.scanning(t)
        await until(lambda: "strap" in t.found)
        await t.maintain_links()
        self.assertEqual(set(t.status()["devices"]), {"trainer", "belt"})
        self.assertIsNone(t.owner)

        await t.connect("belt", "")
        self.assertEqual(list(json.loads(self.file.read_text())), ["trainer"])

    def test_a_damaged_file_is_ignored(self):
        for text in ("", "[]", "{", '{"trainer": 5}', '{"trainer": {"address": 5}}', '{"other": {"address": "a", "name": "a", "roles": []}}'):
            self.file.write_text(text)
            t = Trainer()
            t.remember(self.file)
            self.assertEqual(t.wanted, {}, text)


if __name__ == "__main__":
    unittest.main()
