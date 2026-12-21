"""Shared test vectors for ports of the hardware service (mobile/*.ts).

The JSON files hold outputs of the Python code for deterministic inputs. The
TypeScript tests replay them. This test fails when the Python behaviour and the
stored vectors disagree. Regenerate after an intended change:

    python tests/test_vectors.py
"""

import asyncio
import base64
import json
import random
import struct
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import catalog  # noqa: E402
from aero import athlete_profile  # noqa: E402
from sensors import PowerBuffer, PowerMatch, Revolutions  # noqa: E402
from storage import fit_bytes, fit_filename  # noqa: E402
from trainer import Trainer, bike_data  # noqa: E402

VECTORS = Path(__file__).resolve().parent / "vectors"


def powermatch_vectors():
    """Rides per response profile, from smooth to very uneven pedalling."""
    rng = random.Random(20261221)
    rides = []
    for ride in range(12):
        profile = list(PowerMatch.profiles)[ride % 3]
        noise = [2, 5, 14, 9][ride // 3]
        match = PowerMatch(profile)
        steps = []
        now = 100.0
        scale = rng.uniform(-0.06, 0.06)
        fixed = rng.choice([-1, 1]) * rng.uniform(2, 14)
        if ride in (4, 5):
            # Too far apart to be calibration. PowerMatch must not follow it.
            fixed = 95
        command = None
        stamps_before = None
        for segment in range(6):
            target = rng.randint(100, 380) if segment != 4 else rng.choice([20, 1995])
            for _ in range(rng.choice([5, 15, 30, 45, 60])):
                now = round(now + rng.uniform(0.9, 1.1), 3)
                event = rng.random()
                trainer = round((command or target) + rng.gauss(0, 2), 1)
                meter = round(trainer - fixed - scale * trainer + rng.gauss(0, noise), 1)
                cadence = round(88 + rng.gauss(0, 1))
                aligned = True
                stamps = [
                    round(now - rng.uniform(0.05, 0.9), 3),
                    round(now - rng.uniform(0.05, 0.9), 3),
                ]
                if event < 0.01:
                    meter, cadence = rng.randint(0, 25), rng.randint(0, 30)
                elif event < 0.02 and stamps_before:
                    stamps = list(stamps_before)
                elif event < 0.03:
                    stamps = [round(now - 0.1, 3), round(now - 1.6, 3)]
                elif event < 0.04:
                    stamps = [round(now - 2.5, 3), round(now - 2.4, 3)]
                elif event < 0.05:
                    cadence += 15
                elif event < 0.07:
                    cadence = None
                elif event < 0.08:
                    stamps = None
                elif event < 0.10:
                    meter += 90
                elif event < 0.12:
                    aligned = False
                elif event < 0.13:
                    trainer += 60
                out = match.correct(
                    target,
                    trainer,
                    meter,
                    now,
                    stamps=tuple(stamps) if stamps else None,
                    cadence=cadence,
                    aligned=aligned,
                )
                steps.append(
                    [
                        *(target, trainer, meter, now, stamps, cadence, aligned),
                        *(out, match.phase),
                    ]
                )
                stamps_before = stamps or stamps_before
                command = out
            if rng.random() < 0.3:
                match.pause()
                steps.append("pause")
            if segment == 2:
                # Alternate a short break with one that expires the correction.
                now += 60 if ride % 2 else 130
        rides.append(
            {
                "profile": profile,
                "steps": steps,
                "ratio": match.ratio,
                "learned": match.learned,
            }
        )
    return rides


def buffer_vectors():
    rng = random.Random(5)
    runs = []
    for _ in range(12):
        buffer = PowerBuffer()
        now = 10.0
        steps = []
        for _ in range(40):
            now = round(now + rng.choice([0.25, 0.5, 0.98, 1.02, 1.7, 2.1]), 3)
            watts = rng.randint(0, 600)
            buffer.add(now, watts)
            end = round(now + rng.uniform(-1.5, 2), 3)
            start = round(end - rng.choice([0, 0.5, 1, 1, 2]), 3)
            steps.append(
                [now, watts, start, end, buffer.average(start, end), buffer.frame(start, end)]
            )
        runs.append(steps)
    return runs


async def control_ride(seed, profile, bias):
    """A whole ride through Trainer.store and Trainer.control, one meter slow."""
    rng = random.Random(seed)
    t = Trainer()
    t.command = AsyncMock()
    for role in ("trainer", "power", "powerB"):
        t.clients[role] = SimpleNamespace(address=role, is_connected=True)
    t.configure({"mode": "match", "watts": "powerB", "sensitivity": profile})
    steps = []
    clock = SimpleNamespace(now=500.0)
    due = {"trainer": 500.0, "power": 500.1, "powerB": 500.2}
    period = {"trainer": 0.5, "power": 1.0, "powerB": 0.98}
    with (
        patch("trainer.time", monotonic=lambda: clock.now),
        patch("trainer.report"),
    ):
        for beat in range(150):
            heartbeat = 501.0 + beat
            while min(due.values()) <= heartbeat:
                role = min(due, key=due.get)
                clock.now = round(due[role], 3)
                due[role] += period[role] + rng.uniform(-0.05, 0.05)
                if role == "powerB" and 60 <= beat < 62:
                    continue
                power = (t.target or 200) + rng.uniform(-3, 3)
                values = {"watts": round(power - (bias if role == "powerB" else 0))}
                if role != "trainer":
                    values["rpm"] = 90
                t.store(role, values)
                steps.append(["store", clock.now, role, values])
            clock.now = heartbeat
            watts = None if beat == 90 else 240 if 45 <= beat < 100 else 200
            start = beat in (0, 91)
            owner = "first" if beat < 120 else "second"
            if beat == 120:
                await t.control("first", None)
                steps.append(["control", clock.now, "first", None, False, *[None] * 4])
                start = True
            frame = await t.control(owner, watts, start=start)
            steps.append(
                [
                    *("control", clock.now, owner, watts, start),
                    *(t.target, t.match.phase, t.match_pair, frame),
                ]
            )
    return {"profile": profile, "steps": steps}


def control_vectors():
    return [
        asyncio.run(control_ride(seed, profile, bias))
        for seed, profile, bias in [
            (1, "smooth", 9),
            (2, "balanced", -12),
            (3, "responsive", 16),
        ]
    ]


def bike_vectors():
    rng = random.Random(7)
    rows = []
    for _ in range(300):
        flags = rng.getrandbits(10)
        body = bytes(rng.getrandbits(8) for _ in range(rng.randint(0, 22)))
        data = struct.pack("<H", flags) + body
        if rng.random() < 0.1:
            data = data[: rng.randint(0, len(data))]
        try:
            values = bike_data(data)
            if not data[0] & 1:
                values["kph"] = struct.unpack_from("<H", data, 2)[0] / 100
        except (ValueError, IndexError, struct.error):
            values = None
        rows.append([data.hex(), values])
    return rows


def revolution_vectors():
    rng = random.Random(11)
    runs = []
    for run in range(24):
        power = run % 3 != 0
        wheel = rng.choice([2.096, 2.105, 2.136])
        counter = Revolutions()
        crank = rng.getrandbits(16)
        crank_event = rng.getrandbits(16)
        turns = rng.getrandbits(32 if run % 4 == 0 else 20)
        wheel_event = rng.getrandbits(16)
        now = 50.0
        packets = []
        for _ in range(40):
            now = round(now + rng.choice([0.25, 0.5, 1.0, 1.0, 2.0, 3.5]), 3)
            if rng.random() < 0.85:
                crank = (crank + rng.randint(0, 3)) & 0xFFFF
                crank_event = (crank_event + rng.randint(0, 1400)) & 0xFFFF
            if rng.random() < 0.85:
                turns = (turns + rng.randint(0, 6)) & 0xFFFFFFFF
                wheel_event = (wheel_event + rng.randint(0, 2800)) & 0xFFFF
            if power:
                raw = rng.choice([0x30, 0x20, 0x10, 0x31, 0x34, 0x35, 0x00])
                data = struct.pack("<Hh", raw, rng.randint(-20, 900))
                data += bytes(int(bool(raw & 1))) + bytes(2 * int(bool(raw & 4)))
                if raw & 0x10:
                    data += struct.pack("<IH", turns, wheel_event)
                if raw & 0x20:
                    data += struct.pack("<HH", crank, crank_event)
            else:
                raw = rng.choice([1, 2, 3, 3])
                data = bytes([raw])
                if raw & 1:
                    data += struct.pack("<IH", turns, wheel_event)
                if raw & 2:
                    data += struct.pack("<HH", crank, crank_event)
            if rng.random() < 0.05:
                data = data[: rng.randint(0, len(data) - 1)]
            with patch("sensors.time.monotonic", return_value=now):
                try:
                    result = counter.parse(data, power, wheel)
                except (IndexError, struct.error):
                    result = None
            packets.append([data.hex(), now, result])
        runs.append({"power": power, "wheel": wheel, "packets": packets})
    return runs


def heart_vectors():
    rng = random.Random(3)
    rows = []
    for _ in range(40):
        data = bytes(rng.getrandbits(8) for _ in range(rng.randint(1, 4)))
        t = Trainer()
        t.pulse(None, data)
        rows.append([data.hex(), t.samples.get("belt", (None,))[0]])
    return rows


def athlete_vectors():
    """Intervals.icu athletes with missing, odd and out-of-range fields."""
    rng = random.Random(13)
    numbers = [None, "240", True, 0, 24, 52, 71.5, 80.0, 95, 171, 183.0, 224, 245]
    numbers += [262.4, 305, 599, 601, 20000, 250000]
    names = [None, 7, "", "  ", " Test Rider ", "Zoë 🚴", "x" * 60, "🚴" * 45]

    def sport():
        row = {
            k: rng.choice(numbers)
            for k in ("indoor_ftp", "ftp", "max_hr", "lthr")
            if rng.random() < 0.7
        }
        kinds = ["Run", "Ride", "VirtualRide", "GravelRide", "MountainBikeRide"]
        row["types"] = rng.choice([None, "Ride", rng.sample(kinds, 2), rng.sample(kinds, 1)])
        if rng.random() < 0.6:
            model = {"ftp": rng.choice(numbers), "wPrime": rng.choice(numbers)}
            row["mmp_model"] = rng.choice([None, model, model, "FFT"])
        return row

    rows = []
    for _ in range(80):
        data = {
            k: rng.choice(names) for k in ("name", "firstname", "lastname") if rng.random() < 0.6
        }
        for k in ("icu_weight", "weight", "icu_resting_hr", "icu_ftp"):
            if rng.random() < 0.6:
                data[k] = rng.choice(numbers)
        sports = [rng.choice([None, sport(), sport(), sport()]) for _ in range(rng.randint(0, 4))]
        data["sportSettings"] = rng.choice([None, sports, sports, sports])
        rows.append([data, athlete_profile(data)])
    return rows


def refused(parse, *args):
    """The parsed workout, or None for a file that counts as skipped."""
    try:
        return parse(*args)
    except (catalog.ET.ParseError, TypeError, ValueError, KeyError, OverflowError):
        return None


def zwo(steps, head="<name>Test</name><sportType>bike</sportType>"):
    return f"<workout_file>{head}<workout>{steps}</workout></workout_file>"


def zwo_vectors():
    rng = random.Random(4063)
    steady = '<SteadyState Duration="60" Power="0.5"/>'
    # 1,500 blocks, the most a workout can have.
    many = "".join(
        f'<IntervalsT Repeat="{n}" OnDuration="9" OffDuration="9" OnPower="1"'
        ' OffPower="0.5"/>'
        for n in (500, 250)
    )
    files = [
        zwo(steady),
        zwo('<SteadyState Duration="60" Power="0.5" Cadence="90"/>', ""),
        zwo('<SteadyState Duration="300" PowerLow="0.5" PowerHigh="0.6"/>'),
        # Exact halves round to even.
        zwo('<SteadyState Duration="60.5" Power="0.50125"/>'),
        zwo('<SteadyState Duration="61.5" Power="0.6240625"/>'),
        zwo('<SteadyState Duration="0" Power="0.5"/>' + steady),
        zwo('<SteadyState Duration=" 1e2 " Power="+.5"/>'),
        zwo('<SteadyState Duration="0" Power="0.5"/>'),
        zwo(
            '<IntervalsT Repeat="2" OnDuration="30" OffDuration="15" OnPower="1.2"'
            ' OffPower="0.4" Cadence="100" CadenceResting="80"/>'
        ),
        zwo('<IntervalsT Repeat="2" OnDuration="30" OffDuration="0" OnPower="1.2"/>'),
        zwo('<IntervalsT Repeat="2" OnDuration="30" OnPower="1.2"/>'),
        *(
            zwo(
                f'<IntervalsT Repeat="{n}" OnDuration="9" OffDuration="9"'
                ' OnPower="1" OffPower="0.5"/>'
            )
            for n in ("0", "1", "2.0", "500", "501", "")
        ),
        zwo('<FreeRide Duration="60"/>'),
        zwo('<SteadyState Duration="60"/>'),
        zwo('<SteadyState Duration="" Power="0.5"/>'),
        zwo('<SteadyState Duration="nan" Power="0.5"/>'),
        zwo('<SteadyState Duration="60" Power="inf"/>'),
        zwo('<SteadyState Duration="60" Power="0"/>'),
        zwo('<SteadyState Duration="60" Power="4"/>'),
        zwo('<SteadyState Duration="60" Power="4.001"/>'),
        zwo('<SteadyState Duration="-60" Power="0.5"/>'),
        zwo('<SteadyState Duration="43200" Power="0.5"/>'),
        zwo('<SteadyState Duration="43200" Power="0.5"/>' + steady),
        zwo(many),
        zwo(many + steady),
        zwo(""),
        "<workout_file><name>No steps</name></workout_file>",
        zwo(steady, "<sportType>run</sportType>"),
        zwo(steady, "<sportType>BIKE</sportType>"),
        zwo(steady, "<sportType/>"),
        zwo(steady, "<name/><description/>"),
        zwo(steady, "<name>Sweet &amp; <b>bold</b> spot</name>"),
        zwo(steady, "<name><![CDATA[1 < 2]]></name>"),
        zwo(steady, f"<name>{'🚴é' * 100}</name><description>{'ü🚴' * 600}</description>"),
        "<!-- by a coach -->" + zwo("<!-- easy -->" + steady),
        '<?xml version="1.0" encoding="UTF-8"?>\n' + zwo(steady),
        '<!DOCTYPE x [<!ENTITY e "boom">]>' + zwo(steady, "<name>&e;</name>"),
        zwo(steady).replace("<workout_file>", '<workout_file xmlns="urn:x">'),
        zwo(steady)[:-5],
        "",
    ]
    for _ in range(40):
        steps = ""
        for _ in range(rng.randint(1, 4)):
            tag = rng.choice(["Warmup", "Cooldown", "Ramp", "SteadyState"])
            low, high = rng.uniform(0.3, 1.3), rng.uniform(0.3, 1.3)
            seconds = rng.choice([rng.randint(1, 1200), rng.randint(1, 90) + 0.5])
            steps += (
                f'<{tag} Duration="{seconds}" PowerLow="{low:.7g}"'
                f' PowerHigh="{high:.7g}"/>'
            )
        files.append(zwo(steps))
    return [
        [text, refused(catalog.parse_zwo, text.encode(), f"Folder/{i}.zwo")]
        for i, text in enumerate(files)
    ]


def course(points, unit="MINUTES PERCENT", head="DESCRIPTION = Over = under\n"):
    lines = "\n".join(f"{t}\t{p}" for t, p in points)
    return (
        f"[COURSE HEADER]\n{head}{unit}\n[END COURSE HEADER]\n"
        f"[COURSE DATA]\n{lines}\n[END COURSE DATA]\n"
    )


def course_vectors():
    rng = random.Random(1500)
    flat = [(0, 50), (5, 50), (5, 90), (10, 90)]
    watts = "MINUTES WATTS"
    files = [
        (course(flat), "Over.under.mrc", 200),
        (course(flat, watts), "Watts.ERG", 220),
        (course(flat, watts), "Watts.mrc", 220),
        (course(flat), "Percent.erg", 220),
        (course(flat), "Low.mrc", 49),
        (course(flat), "Missing.mrc", None),
        (course(flat, head="").replace("\n", "\r\n"), "Windows.mrc", 200),
        (course(flat).replace("[COURSE DATA]", "[course data]\n; note\n# x"), "a.mrc", 200),
        (course(flat).replace("[END COURSE DATA]", ""), "Cut.mrc", 200),
        (course([(0, 50), (0, 60)]), "Zero.mrc", 200),
        (course([(1, 50), (2, 60)]), "Late.mrc", 200),
        (course([(0, 50), (2, 60), (1, 60)]), "Back.mrc", 200),
        (course([(0, 0), (2, 60)]), "Rest.mrc", 200),
        (course([(0, 50), (2, 401)]), "Hard.mrc", 200),
        (course([(0, 50), (721, 50)]), "Long.mrc", 200),
        (course([(0, 50), (2, "x")]), "Word.mrc", 200),
        (course([(0, 50), (2, "50 1")]), "Three.mrc", 200),
        (course([]), "Empty.mrc", 200),
        (course([(i / 10, 50 + i % 2) for i in range(1600)]), "Many.mrc", 200),
    ]
    for i in range(24):
        time, points = 0, []
        for _ in range(rng.randint(2, 7)):
            points.append((f"{time:.6g}", f"{rng.uniform(80, 300):.5g}"))
            time += rng.choice([0, rng.uniform(0.05, 22), rng.randint(1, 60) / 8])
        kind = i % 2
        files.append(
            (course(points, watts if kind else "MINUTES PERCENT"),
             f"Random {i}.{'erg' if kind else 'mrc'}", rng.randint(120, 380))
        )
    return [[*f, refused(catalog.parse_course, *f)] for f in files]


def import_vectors():
    """One phone's import history: each request and its answer."""
    saved = {}

    def record(body):
        if body["action"] == "put":
            saved["rows"] = body["data"]
        return saved.get("rows")

    good = zwo('<SteadyState Duration="60" Power="0.5"/>')
    flat = course([(0, 50), (5, 50)])
    requests = [
        {},
        {
            "ftp": 200,
            "files": [
                {"name": "One.zwo", "text": good},
                {"name": "folder/Same.ZWO", "text": "\ufeff" + good},
                {"name": "Percent.mrc", "text": flat},
                {"name": "Photo.jpg", "text": "x"},
                {"name": ".zwo", "text": good},
                {"name": "é" * 90 + ".zwo", "text": "<broken"},
            ],
        },
        {"ftp": 200, "files": [{"name": "Again.zwo", "text": good}]},
    ]
    steps = []
    with patch("storage.record", record):
        for body in requests:
            steps.append([body, json.loads(json.dumps(catalog.local_files(body)))])
        body = {"remove": steps[1][1]["rows"][0]["id"]}
        steps.append([body, json.loads(json.dumps(catalog.local_files(body)))])
    return steps


def fit_vectors():
    """Rides and the FIT file of each, or None for a ride FIT can't hold."""
    rng = random.Random(1989)
    start = 1710000000000
    rides = [
        [],
        [[start, 100, 120, 80, 18]],
        # The ride in test_storage.py: a pause and missing readings.
        [
            [start, 99, None, 78, 15.32],
            [start + 1000, 100, 120, 80, 18],
            [start + 9000, 77, 119, 258, None],
        ],
        [[start, None, None, None]],
        [[start, None, None, None, None], [start + 1000, 0, 0, 0, 0]],
        # Truncated watts, halves, and timestamps between seconds.
        [
            [start + 500, 77.6, 119, 78.5, 229.99],
            [start + 1500, 78.5, 120, 79.5, 230],
            [start + 2501, 79.5, 121, 254.4, -1],
            [start + 3499, 65535, 255, 254.6, 0.0018],
        ],
        [[start, 200, 140, 90, 30], [start - 5000, 200, 140, 90, 30]],
        [[start, -5, 140, 90, 30]],
        [[start, 65536, 140, 90, 30]],
        [[start, 200, 256, 90, 30]],
        [[start, 200, -1, 90, 30]],
        [[500000000000, 200, 140, 90, 30]],
    ]
    for _ in range(6):
        now, ride = start + rng.randint(0, 10**10), []
        for _ in range(rng.randint(60, 300)):
            now += 1000 if rng.random() < 0.98 else rng.choice([1799, 1800, 1801, 90000])
            now += rng.randint(-20, 20)
            row = [
                now,
                rng.randint(0, 900),
                rng.randint(60, 195),
                rng.choice([rng.randint(0, 130), round(rng.uniform(40, 120), 1)]),
                round(rng.uniform(0, 60), 2),
            ]
            for column in range(1, 5):
                if rng.random() < 0.03:
                    row[column] = None
            ride.append([*row, 200, 100, {"mode": "erg"}])
        rides.append(ride)
    rows = []
    for ride in rides:
        data = refused(fit_bytes, ride)
        rows.append([ride, data and base64.b64encode(data).decode()])
    return rows


def fit_name_vectors():
    names = [
        ("2026-12-19", "Sweet Spot 3x12"),
        ("2026-12-19", " (Über) *Climb* / 90/90 "),
        ("2026-12-19T10:00", "a" * 63 + " long name"),
        ("2026-12-19", "x" * 200),
        ("2026-12-19", "🚴"),
        ("2026-12-19", ""),
        ("2026-12-19", None),
        ("../../2026-12-19", "../../passwd"),
    ]
    return [[*n, fit_filename(*n)] for n in names]


def build():
    return {
        "fit.json": {"rides": fit_vectors(), "names": fit_name_vectors()},
        "catalog.json": {
            "zwo": zwo_vectors(),
            "courses": course_vectors(),
            "imports": import_vectors(),
        },
        "intervals.json": {"athletes": athlete_vectors()},
        "powermatch.json": {
            "rides": powermatch_vectors(),
            "buffers": buffer_vectors(),
            "control": control_vectors(),
        },
        "protocol.json": {
            "bike": bike_vectors(),
            "revolutions": revolution_vectors(),
            "heart": heart_vectors(),
        },
    }


def dump(value):
    return json.dumps(value, separators=(",", ":")) + "\n"


class Vectors(unittest.TestCase):
    def test_stored_vectors_match_python(self):
        for name, value in build().items():
            stored = (VECTORS / name).read_text()
            self.assertEqual(
                stored, dump(value), f"{name} is stale: run python tests/test_vectors.py"
            )

    def test_catalog_vectors_cover_accepted_and_refused_files(self):
        rows = json.loads((VECTORS / "catalog.json").read_text())
        for kind in ("zwo", "courses"):
            accepted = sum(r[-1] is not None for r in rows[kind])
            self.assertGreater(accepted, 20)
            self.assertGreater(len(rows[kind]) - accepted, 10)

    def test_vectors_cover_every_powermatch_phase(self):
        rides = json.loads((VECTORS / "powermatch.json").read_text())["rides"]
        self.assertEqual({r["profile"] for r in rides}, set(PowerMatch.profiles))
        phases = {s[8] for r in rides for s in r["steps"] if s != "pause"}
        self.assertEqual(
            phases, {"settling", "holding", "sampling", "steady", "adjusting"}
        )


if __name__ == "__main__":
    VECTORS.mkdir(exist_ok=True)
    for name, value in build().items():
        (VECTORS / name).write_text(dump(value))
        print("wrote", VECTORS / name)
