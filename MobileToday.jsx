// The Today screen of the Android app: one workout, then ways to change it.
import React from "react";
import { ArrowUp, CalendarPlus, Play, RefreshCw, Shuffle } from "lucide-react";
import { IntervalProfileChart, ZONES } from "./IntervalProfileChart";
import { Group, Row } from "./Menu.jsx";

const times = ["Any", "30m", "45m", "60m", "90m"];
const focuses = [
  ["any", "Any"],
  ["recovery", "Recovery"],
  ["endurance", "Endurance"],
  ["sweet", "Sweet spot"],
  ["threshold", "Threshold"],
  ["vo2", "VO2 max"],
];
const feelings = ["Fresh", "Heavy legs", "Slept 5 hours", "Only 45 minutes"];
const readiness = {
  GREEN: ["Ready to train", "#34d399"],
  YELLOW: ["Take it easier today", "#fbbf24"],
  RED: ["Rest or ride easy", "#fb7185"],
};

function Chips({ label, options, value, onSelect }) {
  return (
    <div className="chip-row" role="group" aria-label={label}>
      <span>{label}</span>
      {options.map(([id, name]) => (
        <button key={id} type="button" className="chip" aria-pressed={value === id} onClick={() => onSelect(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

function Workout({ workout, backup, coach, ftp, mode, onStart, onSwap, onSchedule }) {
  const zone = ZONES[workout.zone];
  return (
    <section className="today-hero" style={{ borderColor: zone.color + "45" }}>
      <p style={{ color: zone.color }}>{zone.name}</p>
      <h2>{workout.name}</h2>
      <p className="menu-note">
        {workout.durationMin} min • {workout.tss} TSS • Level {workout.level}
        {coach.intensityScale !== 100 && ` • ${coach.intensityScale}%`}
      </p>
      <IntervalProfileChart
        intervals={workout.intervals}
        ftp={ftp}
        intensityScale={coach.intensityScale}
        height={130}
        className="hero-chart"
        mode="full"
      />
      <div className="today-actions">
        <button type="button" className="today-start" onClick={onStart}>
          <Play size={20} fill="currentColor" /> Start • {mode}
        </button>
        {backup && (
          <button type="button" className="round-button" aria-label={"Swap for " + backup.name} onClick={onSwap}>
            <Shuffle size={20} />
          </button>
        )}
        <button type="button" className="round-button" aria-label="Schedule" onClick={onSchedule}>
          <CalendarPlus size={20} />
        </button>
      </div>
    </section>
  );
}

export default function MobileToday({
  coach,
  workout,
  backup,
  profile,
  mode,
  onStart,
  onSwap,
  onSchedule,
  onMatches,
  onAlternatives,
  onOverride,
  note,
  setNote,
  onAsk,
  thinking,
  status,
  statusRef,
  provider,
  alternative,
  onAlternative,
  time,
  focus,
  onAdjust,
  load,
  light,
  planned,
  onStartPlanned,
  onEasier,
  hasPlan,
  onPlan,
  connected,
  onConnect,
  rescue,
  onRescue,
  onDismissRescue,
}) {
  const [ready, color] = readiness[light.state];
  const facts = [
    ["Fitness", load.ctl],
    ["Fatigue", load.atl],
    ["Form", load.tsb > 0 ? "+" + load.tsb : load.tsb],
    ["Sleep", load.sleepHrs, " h"],
    ["HRV", load.hrv],
    ["Rest HR", load.rhr],
  ].filter(([, value]) => value !== "—");
  const tired = planned?.isKeyStress && light.state !== "GREEN";

  return (
    <div className="menus menus-wide">
      <div className="menus">
        {planned && (
          <div className="menu-rows">
            <Row label={planned.name} note={`Planned today • ${planned.durationMin} min`}>
              <button type="button" className="menu-action" onClick={onStartPlanned}>
                Start
              </button>
            </Row>
            {tired && <Row label="Swap for an easy ride" note={ready} onClick={onEasier} />}
          </div>
        )}
        {rescue && (
          <div className="menu-rows">
            <Row label={`Lower FTP to ${rescue.suggestedFtp} W?`} note="Your last rides were too hard" />
            <div className="menu-row">
              <button type="button" className="menu-action" onClick={onRescue}>
                Lower it
              </button>
              <button type="button" className="menu-action" onClick={onDismissRescue}>
                Not now
              </button>
            </div>
          </div>
        )}
        {workout ? (
          <Workout
            workout={workout}
            backup={backup}
            coach={coach}
            ftp={profile.ftp}
            mode={mode}
            onStart={onStart}
            onSwap={onSwap}
            onSchedule={onSchedule}
          />
        ) : (
          <p className="menu-status">No workout fits. Change the time or focus.</p>
        )}
      </div>

      <div className="menus">
        <div className="menu-rows">
          <form
            className="ask"
            onSubmit={(e) => {
              e.preventDefault();
              // Closes the on-screen keyboard, which would cover the answer.
              document.activeElement?.blur();
              onAsk();
            }}
          >
            <input
              value={note}
              aria-label="Coach check-in"
              maxLength={800}
              enterKeyHint="send"
              onChange={(e) => setNote(e.target.value)}
              placeholder="How do you feel today?"
            />
            <button className="round-button" aria-label="Ask coach" disabled={!note.trim()}>
              {thinking ? <RefreshCw size={20} className="animate-spin" /> : <ArrowUp size={20} />}
            </button>
          </form>
          <div className="chip-row" role="group" aria-label="Quick check-in">
            {feelings.map((text) => (
              <button
                key={text}
                type="button"
                className="chip"
                onClick={() => {
                  setNote(text);
                  onAsk(text, true);
                }}
              >
                {text}
              </button>
            ))}
          </div>
          {status && (
            <p ref={statusRef} role="status" className="coach-status menu-status">
              {status}
              {alternative && (
                <button type="button" className="menu-action" onClick={onAlternative}>
                  Use {provider}’s
                </button>
              )}
            </p>
          )}
          <Chips
            label="Time"
            options={times.map((t) => [t, t === "Any" ? t : t.slice(0, -1) + " min"])}
            value={time}
            onSelect={(id) => onAdjust("time", id)}
          />
          <Chips label="Focus" options={focuses} value={focus} onSelect={(id) => onAdjust("focus", id)} />
          <Row
            label={coach.matches.length + (coach.matches.length === 1 ? " match" : " matches")}
            note={coach.summary}
            onClick={onMatches}
          />
          {workout && <Row label="Similar workouts" onClick={onAlternatives} />}
          {coach.reason && (
            <Row
              label={coach.recovery ? "Easier ride suggested" : "Suggestion ignored"}
              value={coach.recovery ? "Ignore" : "Undo"}
              onClick={onOverride}
            />
          )}
        </div>
        <Group title="You today">
          <Row label={ready} note={light.brief}>
            <i className="zone-dot" style={{ background: color }} />
          </Row>
          {facts.length > 0 && (
            <dl className="ride-facts">
              {facts.map(([name, value, unit]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    {value}
                    {unit}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {!connected && (
            <Row label="Connect Intervals.icu" note="Adds fitness, sleep and HRV" onClick={onConnect} />
          )}
          <Row label={hasPlan ? "Change your plan" : "Make a training plan"} onClick={onPlan} />
        </Group>
      </div>
    </div>
  );
}
