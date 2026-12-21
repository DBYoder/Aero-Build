"""Synthetic trainer dynamics and time-stamped streams. No physical devices."""

import unittest
from itertools import pairwise
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from sensors import PowerBuffer, PowerMatch
from trainer import Trainer


class PowerTiming(unittest.TestCase):
    def test_uneven_notifications_include_intermediate_values(self):
        b = PowerBuffer()
        for t, watts in [(0, 100), (0.25, 300), (0.75, 100), (1, 0)]:
            b.add(t, watts)
        self.assertEqual(b.average(0, 1), 125)
        self.assertEqual(b.average(0.125, 0.625), 150)
        self.assertEqual(b.frame(0, 1)["events"], [[-750, 300], [-250, 100], [0, 0]])
        self.assertEqual(b.frame(1, 1.4), {"mean": 0, "events": []})
        self.assertIsNone(b.average(-1, 0))
        b.add(4, 200)
        self.assertIsNone(b.average(3, 4))
        self.assertIsNone(b.average(4, 6))
        b.add(15, 300)
        self.assertEqual(len(b.points), 1)

    def test_time_alignment_clips_newer_stream_at_older_endpoint(self):
        t = Trainer()
        t.configure({"mode": "match", "watts": "powerB"})
        with patch("trainer.time.monotonic") as clock:
            for instant, role, watts in [
                (0, "trainer", 150),
                (0, "powerB", 150),
                (0.5, "powerB", 120),
                (1, "trainer", 190),
                (1.5, "powerB", 240),
                (1.5, "power", 500),
            ]:
                clock.return_value = instant
                t.store(role, {"watts": watts})
        state = {
            "watts": 240,
            "raw": {"trainer": {"watts": 190}, "powerB": {"watts": 240}},
        }
        with patch.object(t.match, "correct", return_value=190) as mock:
            t.matched_target(190, state, 1.5)
            self.assertEqual(mock.call_args.args, (190, 190, 180, 1.5))
            self.assertTrue(mock.call_args.kwargs["aligned"])
        t.clear_samples("powerB")
        self.assertNotIn("powerB", t.power_buffers)
        self.assertIn("power", t.power_buffers)


class Response(unittest.TestCase):
    def test_closed_loop_converges_with_delayed_trainer_both_directions(self):
        for gap in [-20, 20]:
            elapsed = []
            for profile in ["smooth", "balanced", "responsive"]:
                m = PowerMatch(profile)
                value = 250
                power = 250
                corrections = []
                for i in range(100):
                    power += (value - power) * 0.55
                    new = m.correct(250, power, power - gap, i, cadence=90)
                    if new != value:
                        corrections.append(i)
                        self.assertLessEqual(abs(new - value), m.step)
                        self.assertGreater((new - value) * gap, 0)
                    self.assertLessEqual(abs(new - 250), 20)
                    value = new
                self.assertLessEqual(abs(value - gap - 250), 4)
                self.assertTrue(
                    all(b - a >= m.period for a, b in pairwise(corrections))
                )
                elapsed.append(corrections[-1])
            self.assertGreater(elapsed[0], elapsed[1])
            self.assertGreater(elapsed[1], elapsed[2])

    def test_learned_bias_needs_fresh_confirmation_and_expires(self):
        for target, gap, age, expected in [
            (220, 10, 1, 222),
            (220, -10, 1, 220),
            (300, 10, 1, 300),
            (220, 10, 130, 220),
        ]:
            m = PowerMatch()
            v = 200
            for t in range(35):
                v = m.correct(200, v, v - 10, t, cadence=90)
            self.assertIsNotNone(m.learned)
            for t in range(10):
                v = m.correct(target, target, target - gap, 34 + age + t, cadence=90)
                if t == 0:
                    self.assertEqual(v, target)
            self.assertEqual(v, expected)

    def test_missing_coverage_unsettled_trainer_and_changes_in_cadence(self):
        for profile in PowerMatch.profiles:
            for case in ["gap", "trainer", "cadence", "stale", "burst"]:
                m = PowerMatch(profile)
                for i in range(50):
                    v = 230 if case == "trainer" else 200
                    result = m.correct(
                        200,
                        v,
                        v - (20 if case != "burst" or i in [15, 16, 17] else 0),
                        i,
                        aligned=case != "gap",
                        stamps=(i - 2, i - 2) if case == "stale" else None,
                        cadence=90 + int(case == "cadence" and i % 2) * 7,
                    )
                    self.assertEqual(result, 200, (profile, case, i))

    def test_noisy_but_repeatable_five_second_bias(self):
        for bias in (0, 12, -12):
            m = PowerMatch()
            value = 200
            for i in range(80):
                meter = value - bias + [25, -25, 25, -25, 0][i % 5]
                value = m.correct(200, value, meter, i, cadence=90)
                if i < 19 or not bias:
                    self.assertEqual(value, 200)
            self.assertLessEqual(abs(value - 200 - bias), 3)

    def test_no_resistance_above_protocol_limit(self):
        for target in [1, 1999, 2000]:
            m = PowerMatch("responsive")
            for t in range(40):
                v = m.correct(target, target, max(0, target - 40), t)
                self.assertTrue(1 <= v <= 2000)


class SimulatedRide(unittest.IsolatedAsyncioTestCase):
    async def test_profile_buffering_and_stop(self):
        t = Trainer()
        t.command = AsyncMock()
        for k in ["trainer", "power", "powerB"]:
            t.clients[k] = SimpleNamespace(address=k, is_connected=True)
        with self.assertRaises(ValueError):
            t.configure({"sensitivity": "unbounded"})
        t.configure({"mode": "match", "watts": "powerB", "sensitivity": "responsive"})
        with patch("trainer.time", monotonic=lambda: clock):
            v = 200
            for clock in range(40):
                t.store("trainer", {"watts": v})
                t.store("power", {"watts": 500})
                t.store("powerB", {"watts": v - 12, "rpm": 91})
                frame = await t.control("test", 200, start=clock == 0)
                if clock == 0:
                    self.assertIsNone(frame)
                else:
                    self.assertEqual(frame["powerB"]["mean"], v - 12)
                    self.assertEqual(frame["power"]["events"], [[0, 500]])
                v = t.target
            self.assertGreater(v, 208)
            self.assertIsNotNone(t.match.learned)
            with self.assertRaises(ValueError):
                t.configure({"sensitivity": "smooth"})
            await t.control("test", None)
            self.assertIsNone(t.match.learned)
            self.assertEqual(t.match.step, 3)
            self.assertIsNone(t.frame_start)
            self.assertIsNone(await t.control("test", 200, start=True))
            self.assertEqual(t.target, 200)
            await t.control("test", None)
