"""Local-first, versioned rider records. No credentials or cloud dependency."""

import json
import os
import sqlite3
import time
from contextlib import closing
from pathlib import Path

BASE = Path(os.environ.get("AERO_DATA", Path.home() / ".aero"))
DB = BASE / "rides.sqlite3"


def record(body):
    DB.parent.mkdir(exist_ok=True)
    with closing(sqlite3.connect(DB)) as conn, conn:
        conn.execute(
            "CREATE TABLE IF NOT EXISTS records (rider TEXT, id TEXT, updated INTEGER, data TEXT, PRIMARY KEY(rider,id))"
        )
        args = ("local", body.get("id", ""))
        action = body["action"]
        if action in ("put", "finish"):
            conn.execute(
                "INSERT OR REPLACE INTO records VALUES (?,?,?,?)",
                (*args, time.time_ns(), json.dumps(body["data"])),
            )
            if (
                action == "finish"
                and body.get("id") != "pending"
                and body["data"].get("log")
            ):
                conn.execute(
                    "DELETE FROM records WHERE rider=? AND id='pending'", (args[0],)
                )
        elif action == "delete":
            conn.execute("DELETE FROM records WHERE rider=? AND id=?", args)
        elif action == "get":
            row = conn.execute(
                "SELECT data FROM records WHERE rider=? AND id=?", args
            ).fetchone()
            return json.loads(row[0]) if row else None
        elif action == "logs":
            rows = conn.execute(
                "SELECT json_extract(data,'$.log') FROM records WHERE rider=? AND id!='pending' ORDER BY updated DESC",
                (args[0],),
            )
            return sorted(
                [json.loads(r[0]) for r in rows if r[0]],
                key=lambda log: log["start"],
                reverse=True,
            )
        else:
            raise ValueError("Invalid recording operation")
        return True


def fit_bytes(samples):
    from fit_tool.fit_file_builder import FitFileBuilder
    from fit_tool.profile.messages.activity_message import ActivityMessage
    from fit_tool.profile.messages.event_message import EventMessage
    from fit_tool.profile.messages.file_id_message import FileIdMessage
    from fit_tool.profile.messages.lap_message import LapMessage
    from fit_tool.profile.messages.record_message import RecordMessage
    from fit_tool.profile.messages.session_message import SessionMessage
    from fit_tool.profile.profile_type import (
        Event,
        EventType,
        FileType,
        Manufacturer,
        Sport,
        SubSport,
    )

    if not samples:
        raise ValueError("No samples recorded")
    builder = FitFileBuilder()

    def add(cls, **values):
        item = cls()
        for k, v in values.items():
            if v is not None:
                setattr(item, k, v)
        builder.add(item)

    start = samples[0][0] - 1000
    end = samples[-1][0]
    add(
        FileIdMessage,
        type=FileType.ACTIVITY,
        manufacturer=Manufacturer.DEVELOPMENT,
        time_created=start,
        product=1,
    )
    previous = start
    for ms, watts, hr, rpm, *other in samples:
        if ms - previous > 1800:
            add(
                EventMessage,
                timestamp=previous,
                event=Event.TIMER,
                event_type=EventType.STOP_ALL,
            )
        if previous == start or ms - previous > 1800:
            add(
                EventMessage,
                timestamp=ms - 1000,
                event=Event.TIMER,
                event_type=EventType.START,
            )
        add(
            RecordMessage,
            timestamp=ms,
            power=watts,
            heart_rate=hr,
            # FIT reserves 0xff for an invalid cadence.
            cadence=rpm if rpm is not None and 0 <= rpm < 255 else None,
            speed=other[0] / 3.6
            if other and other[0] is not None and 0 <= other[0] < 230
            else None,
        )
        previous = ms
    add(EventMessage, timestamp=end, event=Event.TIMER, event_type=EventType.STOP_ALL)
    summary = {
        "timestamp": end,
        "start_time": start,
        "total_timer_time": len(samples),
        "total_elapsed_time": (end - start) / 1000,
        "sport": Sport.CYCLING,
    }
    add(LapMessage, **summary)
    add(
        SessionMessage,
        **summary,
        sub_sport=SubSport.INDOOR_CYCLING,
        first_lap_index=0,
        num_laps=1,
    )
    add(ActivityMessage, timestamp=end, total_timer_time=len(samples), num_sessions=1)
    return builder.build().to_bytes()
