// Progress: one page for the phone and the desktop, from the rides (progress.mjs).
import React, { useMemo, useState } from "react";
import { Chart, Columns, Curve, shortDate } from "./Chart.jsx";
import { Head, Tabs } from "./Desk.jsx";
import { ZONES } from "./IntervalProfileChart";
import { addDaysStr } from "./planner.mjs";
import {
  bestsSince,
  firstDay,
  fitnessDays,
  formName,
  ftpSteps,
  levelChanges,
  periods,
  PULSE_TOPS,
  pulseTrend,
  pulseZonesSince,
  SPANS,
  split,
  zonesSince,
} from "./progress.mjs";
import "./progress.css";
import { findWorkout } from "./training.mjs";
import { useDigests } from "./useDigests.js";
import { useFitness } from "./useFitness.js";

const signed = (n, digits = 0) => (n > 0 ? "+" : n < 0 ? "−" : "±") + Math.abs(n).toFixed(digits);

const HARDNESS = ["Easy", "Moderate", "Hard"];
const POWER_ZONES = ["Recovery", "Endurance", "Tempo", "Threshold", "VO₂ max", "Anaerobic", "Sprint"];
const total = (list) => list.reduce((a, b) => a + b, 0);
const hours = (seconds) => (seconds < 3570 ? Math.round(seconds / 60) + " min" : (seconds / 3600).toFixed(1) + " h");

/** `at` is the place on a phone, where all are in one column. */
function Part({ title, value, unit, note, at, extra, children }) {
  return (
    <section className="progress-part" style={{ order: at }}>
      <header>
        <h2>{title}</h2>
        {extra}
      </header>
      {value != null && (
        <p className="progress-now">
          <span>
            <b>{value}</b> {unit}
          </span>
          {note && <span>{note}</span>}
        </p>
      )}
      {children}
    </section>
  );
}

/** A share of the time for each zone. */
function Zones({ rows }) {
  const all = total(rows.map(({ seconds }) => seconds));
  const most = Math.max(...rows.map(({ seconds }) => seconds));
  return (
    <ul className="progress-zones">
      {rows.map(({ name, seconds, color }) => (
        <li key={name}>
          <span className="progress-name">{name}</span>
          <span className="progress-bar" aria-hidden="true">
            <i style={{ width: (100 * seconds) / most + "%", background: color }} />
          </span>
          <b>{Math.round((100 * seconds) / all)}%</b>
          <small>{hours(seconds)}</small>
        </li>
      ))}
    </ul>
  );
}

export default function Progress({ desk, logs, library, profile, levels, lost, today, elsewhere, intervalsKey }) {
  const [span, setSpan] = useState("season");
  const [signal, setSignal] = useState("power");
  const { digests, left } = useDigests(logs);
  const rides = useMemo(
    () =>
      logs
        .filter((log) => log.dateLabel <= today)
        .sort((a, b) => a.start - b.start)
        .map((log) => ({ log, workout: findWorkout(library, log.workoutId), digest: digests[log.id] })),
    [logs, library, today, left],
  );
  const first = rides[0]?.log.dateLabel;
  const start = firstDay(span, today);
  const from = first > start ? first : start;
  const known = useFitness(intervalsKey, first, today);
  const load = useMemo(() => {
    if (!first || known === undefined) return null;
    const days = fitnessDays(logs, elsewhere, known, from, today);
    if (!days.some(({ fitness }) => fitness >= 0.5)) return null;
    const sum = (list) => Math.round(total(list.map((day) => day.load)));
    const weeks = (days.length - 7) / 7;
    return {
      days,
      week: sum(days.slice(-7)),
      usual: weeks >= 2 && Math.round(sum(days.slice(0, -7)) / weeks),
      bars: periods(from, today, first).map(({ day, end }) => ({ day, end, parts: [sum(days.filter((d) => d.day >= day && d.day <= end))] })),
    };
  }, [logs, elsewhere, known, from, today]);
  const found = useMemo(
    () =>
      first && {
        ftp: ftpSteps(rides, profile.ftp, from, today),
        ...(!left && {
          bests: bestsSince(rides, from),
          levels: levelChanges(rides, profile, levels, lost, from),
          pulse: pulseTrend(rides, profile.ftp, from, today),
          zones: zonesSince(rides, from),
          beats: pulseZonesSince(rides, from, profile.maxHr),
          bars: periods(from, today, first).map(({ day, end }) => ({ day, end, parts: split(zonesSince(rides, day, end)).map((s) => s / 3600) })),
        }),
      },
    [rides, profile, levels, lost, from, today, left],
  );
  const date = (day) => shortDate(day, today);
  // "in 3 months", unless the rider started later.
  const since = from === start ? "in " + SPANS.find(([id]) => id === span)[1] : "since " + (first && date(first));
  const view = <Tabs label="Time" value={span} options={SPANS} onChange={setSpan} />;

  // A week by its first day, a month and a year by their name.
  const long = (bar) => bar.end > addDaysStr(bar.day, 6);
  const called = (bar, short) => {
    if (!long(bar)) return short ? shortDate(bar.day, bar.day) : `${date(bar.day)} – ${date(bar.end)}`;
    if (bar.end > addDaysStr(bar.day, 31)) return bar.day.slice(0, 4);
    const month = new Date(bar.day + "T12:00:00");
    if (short) return month.getMonth() ? month.toLocaleDateString(undefined, { month: "short" }) : bar.day.slice(0, 4);
    return month.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  };
  const named = (bars) => bars.map((bar) => ({ ...bar, name: called(bar, true) }));

  /** Fitness, form and load of the days. */
  function loadParts() {
    const { days, week, usual, bars } = load;
    const now = days.at(-1);
    const gain = Math.round(now.fitness) - Math.round(days[0].fitness);
    const formed = days.filter(({ form }) => form !== null);
    // A line of years doesn't need every day.
    const step = Math.ceil(days.length / 370);
    const thin = (list) => list.filter((_, i) => (list.length - 1 - i) % step === 0);
    const line = (list, of) => thin(list).map((day) => ({ day: day.day, value: day[of] }));
    return (
      <>
        <Part at={1} title="Fitness" value={Math.round(now.fitness)} note={days.length > 7 && `${signed(gain)} ${since}`}>
          {days.length > 7 && (
            <Chart key={span} label="Fitness" from={from} today={today} points={line(days, "fitness")} text={({ day, value }) => [Math.round(value), date(day)]} />
          )}
        </Part>
        <Part at={2} title="Form" value={now.form === null ? null : signed(now.form)} note={now.form !== null && formName(now)}>
          {now.form === null ? (
            <p className="progress-soft">6 weeks of rides needed</p>
          ) : (
            formed.length > 7 && (
              <Chart
                key={span}
                label="Form"
                from={from}
                today={today}
                zero
                points={line(formed, "form")}
                text={({ day, value }) => [signed(value), `${formName(days.find((d) => d.day === day))}, ${date(day)}`]}
              />
            )
          )}
        </Part>
        <Part at={3} title="Load" value={week} unit="TSS" note={"7 days" + (usual ? `, ${usual} on average` : "")}>
          {bars.length > 1 && (
            <Columns key={span} label="Load" bars={named(bars)} text={(bar) => [bar.parts[0] + " TSS", called(bar)]} />
          )}
        </Part>
      </>
    );
  }

  /** The time by intensity, and in each zone. */
  function zoneParts() {
    const { zones, beats, bars } = found;
    const parts = split(zones);
    const share = (list) => list.map((part) => Math.round((100 * part) / (total(list) || 1)));
    const heart = signal === "pulse" ? total(beats) > 0 : !total(zones);
    if (!total(zones) && !total(beats)) return null;
    const tops = PULSE_TOPS.map((pct) => Math.ceil((profile.maxHr * pct) / 100));
    const rows = heart
      ? beats.map((seconds, i) => ({ seconds, name: `Z${i + 1} ${i ? tops[i - 1] + (i < 4 ? "–" + (tops[i] - 1) : "+") : "<" + tops[0]}`, color: ZONES[i + 1].color }))
      : zones.map((seconds, i) => ({ seconds, name: POWER_ZONES[i], color: ZONES[i + 1].color }));
    return (
      <>
        {total(zones) > 0 && (
          <Part at={4} title="Intensity">
            <p className="progress-split">
              {HARDNESS.map((name, i) => (
                <span key={name}>
                  <i className={"part-" + i} /> {name} <b>{share(parts)[i]}%</b>
                </span>
              ))}
            </p>
            <Columns
              key={span}
              label="Hours by intensity"
              unit=" h"
              bars={named(bars)}
              text={(bar) => [hours(total(bar.parts) * 3600), `${share(bar.parts).join(" / ")}%, ${called(bar)}`]}
            />
          </Part>
        )}
        <Part
          at={5}
          title="Time in zone"
          extra={
            total(zones) > 0 && total(beats) > 0 && (
              <Tabs label="Zones of" value={signal} options={[["power", "Power"], ["pulse", "Heart rate"]]} onChange={setSignal} />
            )
          }
        >
          <Zones rows={rows} />
        </Part>
      </>
    );
  }

  function parts() {
    const { ftp, bests, pulse } = found;
    const gain = profile.ftp - ftp[0].value;
    const weaker = found.levels?.some(({ change }) => change < 0);
    const beats = pulse?.now && Math.round(pulse.now);
    const change = pulse?.before && beats - Math.round(pulse.before.value);
    return (
      <div className="progress-parts">
        <div>
          {load && loadParts()}
          <Part at={7} title="FTP" value={profile.ftp} unit="W" note={gain ? `${signed(gain)} W ${since}` : first < today && "The same " + since}>
            {ftp.length > 1 && from < today && (
              <Chart
                key={span}
                label="FTP"
                from={from}
                today={today}
                steps
                points={ftp.at(-1).day === today ? ftp : [...ftp, { day: today, value: profile.ftp }]}
                text={({ day, value }) => [value + " W", day === today ? "today" : "since " + date(day)]}
              />
            )}
          </Part>
          {pulse && (
            <Part
              at={9}
              title={`Heart rate at ${pulse.watts} W`}
              value={beats}
              unit="bpm"
              note={change != null && (Math.abs(change) < 2 ? "About the same " + since : `${Math.abs(change)} ${change < 0 ? "lower" : "higher"} ${since}`)}
            >
              {pulse.now === null ? (
                <p className="progress-soft">3 easy rides in 4 weeks needed</p>
              ) : (
                <Chart
                  key={span}
                  label={`Heart rate at ${pulse.watts} W`}
                  from={from}
                  today={today}
                  dots={pulse.dots}
                  points={pulse.line}
                  text={({ day, value }) => [Math.round(value) + " bpm", date(day)]}
                />
              )}
            </Part>
          )}
        </div>
        {left > 0 ? (
          <p className="progress-soft" role="status" style={{ order: 4 }}>
            Reading rides… {logs.length - left} of {logs.length}
          </p>
        ) : (
          <div>
            {zoneParts()}
            {bests.length > 0 && (
              <Part at={6} title="Power curve">
                {span !== "all" && (
                  <p className="progress-split">
                    <span>
                      <i className="part-now" /> {SPANS.find(([id]) => id === span)[1]}
                    </span>
                    <span>
                      <i className="part-ever" /> Best
                    </span>
                  </p>
                )}
                {bests.length > 1 && (
                  <Curve
                    key={span}
                    label="Power curve"
                    rows={bests}
                    text={({ name, now, ever }) => [
                      (now ?? ever).watts + " W",
                      name + (now?.watts === ever.watts ? ", best" : now ? `, best ${ever.watts} W` : ", " + date(ever.day)),
                    ]}
                  />
                )}
                <ul>
                  {bests
                    .filter(({ listed }) => listed)
                    .map(({ name, now, ever }) => (
                      <li key={name}>
                        <span>{name}</span>
                        <small className="progress-best">
                          {now?.watts === ever.watts
                            ? (from > first ? "Best, " : "") + date(now.day)
                            : `Best ${ever.watts} W, ${date(ever.day)}`}
                        </small>
                        <b>{now ? now.watts + " W" : "–"}</b>
                      </li>
                    ))}
                </ul>
              </Part>
            )}
            <Part at={8} title="Levels">
              <ul>
                {found.levels.map(({ kind, name, level, change, ridden }) => (
                  <li key={kind} className={ridden ? "" : "progress-guess"}>
                    <span className="progress-name">{name}</span>
                    <span className="progress-bar" aria-hidden="true">
                      <i style={{ width: level * 10 + "%" }} />
                      {change !== 0 && <u style={{ left: Math.max(0, Math.min(10, level - change)) * 10 + "%" }} />}
                    </span>
                    <b>{level.toFixed(1)}</b>
                    <small>{!ridden ? "Estimate" : change ? signed(change, 1) : "–"}</small>
                  </li>
                ))}
              </ul>
              {weaker && (lost || gain > 0) && (
                <p className="progress-soft">{lost ? "Time off" : "A higher FTP"} lowers levels.</p>
              )}
            </Part>
          </div>
        )}
      </div>
    );
  }
  const page = found ? parts() : <p className="progress-soft">No rides yet</p>;
  return desk ? (
    <>
      <Head title="Progress">{found && view}</Head>
      <div className="progress">{page}</div>
    </>
  ) : (
    <div className="progress">
      {found && view}
      {page}
    </div>
  );
}
