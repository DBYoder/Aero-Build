// The Athlete profile screen of the Android app.
import React, { useState } from "react";
import { AlertCircle, Check, CloudUpload, TrendingUp } from "lucide-react";
import { Sheet } from "./AndroidShell";
import { title } from "./Desk.jsx";
import { Field, Group, Row, UnitsField, WeightField } from "./Menu.jsx";
import { IntervalProfileChart, ZONES, formatTime } from "./IntervalProfileChart";
import { causeText } from "./MobileDialogs.jsx";
import { RideReview, useRecording } from "./RideReview.jsx";
import { createRampTestWorkout } from "./planner.mjs";
import { feltText } from "./StartSurvey.jsx";
import { dayKey, findWorkout, rideKcal } from "./training.mjs";

const date = (key, options = { weekday: "short", month: "short", day: "numeric" }) =>
  new Date(key + "T12:00:00").toLocaleDateString(undefined, options);
const exports = [
  ["fit", "FIT", "For Garmin, Strava and others"],
  ["tcx", "TCX", "Older format"],
  ["sensors", "Sensor data", "CSV, every second"],
  ["erg", "Interval report", "CSV, target and actual power"],
];

function RideSheet({ log, workout, ftp, busy, uploads, onExport, onDelete, onForget, onClose }) {
  const [sharing, setSharing] = useState(false);
  const ride = useRecording(log, ftp);
  // Until it's read, and for rides without power.
  const plan = workout.intervals.length > 0 && (
    <IntervalProfileChart intervals={workout.intervals} ftp={log.ftp ?? ftp} height={110} mode="compact" />
  );
  return (
    <Sheet label={title(workout)} onClose={onClose}>
      <p className="menu-note">
        {[date(log.dateLabel), log.outside, log.rpe && `Effort ${log.rpe}/10`, feltText(log), causeText(log)].filter(Boolean).join(" • ")}
      </p>
      <RideReview ride={ride} table other={plan || null} />
      <dl className="ride-facts">
        {[
          ["Time", formatTime(log.seconds)],
          ["Power", (log.avgWatts ?? "—") + " W"],
          ["TSS", log.tss ?? "—"],
          ["IF", log.ifVal?.toFixed(2) ?? "—"],
          ["Calories", rideKcal(log.avgWatts, log.seconds) ?? "—"],
        ].map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="menu-rows">
        {log.outside && <Row icon={Check} label="From Intervals.icu" />}
        {log.outside && <Row label="Don’t count" tone="danger" onClick={() => onForget(log)} />}
        {!uploads || log.outside ? null : log.uploaded ? (
          <Row icon={Check} label="On Intervals.icu" />
        ) : (
          <Row
            icon={CloudUpload}
            label={busy ? "Uploading…" : "Upload to Intervals.icu"}
            disabled={busy}
            onClick={() => onExport(log, true)}
          />
        )}
        {!log.outside && <Row label="Share or save" value={sharing ? "" : "FIT, TCX, CSV"} onClick={() => setSharing(!sharing)} />}
        {sharing &&
          exports.map(([format, name, note]) => (
            <Row key={format} label={name} note={note} disabled={busy} onClick={() => onExport(log, false, format)} />
          ))}
        {!log.outside && <Row label="Delete ride" tone="danger" disabled={busy} onClick={() => onDelete(log)} />}
      </div>
    </Sheet>
  );
}

export default function MobileProfile({
  profile,
  setProfile,
  syncing,
  syncMessage,
  importedFtp,
  intervalsOn,
  connected,
  onImport,
  onUseFtp,
  onRampTest,
  status,
  rampRate,
  logs,
  recentLogs,
  library,
  sending,
  exportRide,
  onProgress,
  openRide,
  setOpenRide,
  onForget,
  onDelete,
}) {
  const [all, setAll] = useState(false);
  const [zones, setZones] = useState(false);
  const change = (values) => setProfile((prev) => ({ ...prev, ...values }));
  const queued = logs.filter((l) => l.queued);
  const workoutOf = (log) =>
    findWorkout(library, log.workoutId) || { name: log.name, zone: 1, intervals: [] };
  const ride = logs.find((l) => l.id === openRide);
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = dayKey(i - 6);
    return [key, recentLogs.filter((l) => l.dateLabel === key).reduce((n, l) => n + l.tss, 0)];
  });
  const most = Math.max(1, ...days.map(([, tss]) => tss));

  return (
    <div className="menus menus-wide">
      <div className="menus">
        <header className="profile-head">
          <span className="avatar">{profile.name.slice(0, 2).toUpperCase()}</span>
          <div>
            <h2>{profile.name}</h2>
            <p>
              {profile.ftp} W • {(profile.ftp / profile.weightKg).toFixed(2)} W/kg
            </p>
          </div>
        </header>
        {!profile.saved && (
          <p className="menu-alert">
            <AlertCircle size={20} /> {profile.ftp} W is an estimate
          </p>
        )}
        <Group>
          <Row icon={TrendingUp} label="Progress" note="FTP, levels, best powers" onClick={onProgress} />
        </Group>
        <Group title="Rider">
          <Field label="Name" type="text" value={profile.name} disabled={syncing} onChange={(name) => change({ name })} />
          <Field
            label="FTP"
            unit="W"
            min={50}
            max={600}
            value={profile.ftp}
            disabled={syncing}
            onChange={(ftp) => change({ ftp, saved: true })}
          />
          <WeightField
            imperial={profile.imperial}
            value={profile.weightKg}
            disabled={syncing}
            onChange={(weightKg) => change({ weightKg })}
          />
          <Field
            label="Max heart rate"
            unit="bpm"
            min={90}
            max={240}
            value={profile.maxHr}
            disabled={syncing}
            onChange={(maxHr) => change({ maxHr })}
          />
          <Field
            label="Resting heart rate"
            unit="bpm"
            min={25}
            max={160}
            value={profile.restingHr}
            disabled={syncing}
            onChange={(restingHr) => change({ restingHr })}
          />
          <UnitsField imperial={profile.imperial} onChange={(imperial) => change({ imperial })} />
        </Group>
        <Group>
          <Row label="Ramp test" note="Finds FTP" onClick={() => onRampTest(createRampTestWorkout(profile.ftp))} />
          {intervalsOn && (
            <Row
              label={connected ? "Import from Intervals.icu" : "Connect Intervals.icu"}
              note={syncing ? "Importing…" : syncMessage}
              disabled={syncing}
              onClick={onImport}
            />
          )}
          {importedFtp && importedFtp !== profile.ftp && (
            <Row label={"Use " + importedFtp + " W"} note="FTP from Intervals.icu" disabled={syncing} onClick={onUseFtp} />
          )}
          <Row label="Power zones" onClick={() => setZones(true)} />
        </Group>
      </div>

      <div className="menus">
        <Group title="Last 7 days">
          <Row
            label={`${status.total7dTss} TSS • ${(status.total7dMin / 60).toFixed(1)} h`}
            note={
              typeof rampRate === "number"
                ? `Fitness ${rampRate > 0 ? "+" : ""}${rampRate} this week`
                : status.status
            }
          />
          <div className="menu-row day-bars">
            {days.map(([key, tss]) => (
              <span key={key} aria-label={date(key) + ": " + tss + " TSS"}>
                <b>{tss || ""}</b>
                <i style={{ height: 4 + (tss / most) * 52 + "px" }} className={tss ? "on" : ""} />
                {date(key, { weekday: "narrow" })}
              </span>
            ))}
          </div>
        </Group>
        <Group
          title="Rides"
          action={
            logs.length > recentLogs.length && (
              <button type="button" onClick={() => setAll(!all)}>
                {all ? "Last 7 days" : "All " + logs.length}
              </button>
            )
          }
        >
          {queued.length > 0 && (
            <Row
              icon={CloudUpload}
              label={queued.length === 1 ? "1 ride to upload" : queued.length + " rides to upload"}
              note={sending ? "Uploading…" : "Try again"}
              disabled={!!sending}
              onClick={async () => {
                for (const log of queued) await exportRide(log, true);
              }}
            />
          )}
          {(all ? logs : recentLogs).map((log) => {
            const workout = workoutOf(log);
            return (
              <button key={log.id} type="button" className="menu-row" onClick={() => setOpenRide(log.id)}>
                <i className="zone-dot" style={{ background: ZONES[workout.zone].color }} />
                <span className="menu-text">
                  <span className="menu-label">{title(workout)}</span>
                  <span className="menu-note">
                    {date(log.dateLabel)} • {Math.round(log.seconds / 60)} min
                  </span>
                </span>
                <span className="menu-value">{log.tss ?? "—"} TSS</span>
              </button>
            );
          })}
          {!all && !recentLogs.length && <Row label="No rides this week" />}
        </Group>
      </div>

      {ride && (
        <RideSheet
          uploads={intervalsOn}
          log={ride}
          workout={workoutOf(ride)}
          ftp={profile.ftp}
          busy={!!sending}
          onExport={exportRide}
          onForget={(log) => {
            setOpenRide("");
            onForget(log);
          }}
          onDelete={onDelete}
          onClose={() => setOpenRide("")}
        />
      )}
      {zones && (
        <Sheet label="Power zones" onClose={() => setZones(false)}>
          <div className="menu-rows">
            {Object.values(ZONES).map((z) => (
              <div key={z.id} className="menu-row">
                <i className="zone-dot" style={{ background: z.color }} />
                <span className="menu-text">
                  <span className="menu-label">{z.name}</span>
                </span>
                <span className="menu-value">
                  {Math.round((profile.ftp * z.pctMin) / 100)}
                  {z.id === 7 ? "+" : "–" + Math.round((profile.ftp * z.pctMax) / 100)} W
                </span>
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
