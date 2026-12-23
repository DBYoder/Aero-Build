// The Today screen of the Android app: one workout, then ways to change it.
import React from "react";
import { CalendarPlus, Play, Shuffle } from "lucide-react";
import { IntervalProfileChart, ZONES } from "./IntervalProfileChart";
import { Group, Row } from "./Menu.jsx";
import { COLORS } from "./space/colors.js";
import { useSpaceOn } from "./space/on.jsx";
import { workoutKcal } from "./training.mjs";

const times = ["Any", "30m", "45m", "60m", "90m"];
const focuses = [
  ["any", "Any"],
  ["recovery", "Recovery"],
  ["endurance", "Endurance"],
  ["sweet", "Sweet spot"],
  ["threshold", "Threshold"],
  ["vo2", "VO2 max"],
];
const readiness = {
  GREEN: "Ready to train",
  YELLOW: "Take it easier today",
  RED: "Rest or ride easy",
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
  const space = useSpaceOn();
  const kcal = workoutKcal(workout, ftp, coach.intensityScale);
  const facts = [
    [workout.durationMin, "min"],
    [workout.tss, "TSS"],
    [kcal, "kcal"],
    [workout.level, "level"],
    coach.intensityScale !== 100 && [coach.intensityScale + "%", "power"],
  ].filter(Boolean);
  return (
    <section className="today-hero" style={{ borderColor: zone.color + "45", "--zone": zone.color }}>
      <p style={{ color: zone.color }}>{zone.name}</p>
      <h2>{workout.name}</h2>
      {space ? (
        <p className="hero-facts">
          {facts.map(([value, unit]) => (
            <span key={unit}>
              <b>{value}</b> {unit}
            </span>
          ))}
        </p>
      ) : (
        <p className="menu-note">
          {workout.durationMin} min • {workout.tss} TSS • {kcal} kcal • Level {workout.level}
          {coach.intensityScale !== 100 && ` • ${coach.intensityScale}%`}
        </p>
      )}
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
  offerIntervals,
  onConnect,
  findFtp,
  onRampTest,
  onKeepFtp,
  away,
  onShowAway,
  onKeepAway,
  offUntil,
  onBack,
  change,
  onShowChange,
  onKeepPlan,
  rescue,
  onRescue,
  onDismissRescue,
}) {
  const ready = readiness[light.state];
  const color = COLORS.ready[light.state];
  // The numbers belong to Intervals.icu. Without it, `load` is false.
  const facts = !load ? [] : [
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
        {findFtp && (
          <div className="menu-rows">
            <Row label="Find your FTP" note={`Aero uses ${profile.ftp} W for now`} />
            <div className="menu-row">
              <button type="button" className="menu-action" onClick={onRampTest}>
                Ramp test
              </button>
              <button type="button" className="menu-action" onClick={onKeepFtp}>
                Keep {profile.ftp} W
              </button>
            </div>
          </div>
        )}
        {away && (
          <div className="menu-rows">
            <Row label="Ease back in?" note={away} />
            <div className="menu-row">
              <button type="button" className="menu-action" onClick={onShowAway}>
                Show
              </button>
              <button type="button" className="menu-action" onClick={onKeepAway}>
                Keep as is
              </button>
            </div>
          </div>
        )}
        {offUntil && (
          <div className="menu-rows">
            <Row label="Time off" note={`Until ${offUntil}`}>
              <button type="button" className="menu-action" onClick={onBack}>
                I’m back
              </button>
            </Row>
          </div>
        )}
        {change && (
          <div className="menu-rows">
            <Row label={change.ask} note={change.note} />
            <div className="menu-row">
              <button type="button" className="menu-action" onClick={onShowChange}>
                Show
              </button>
              <button type="button" className="menu-action" onClick={onKeepPlan}>
                Keep as is
              </button>
            </div>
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
        <Group title={load ? "You today" : "Plan"}>
          {load && (
            <Row label={ready} note={light.brief}>
              <i className="zone-dot" style={{ background: color }} />
            </Row>
          )}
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
          {offerIntervals && (
            <Row label="Connect Intervals.icu" note="Adds fitness, sleep and HRV" onClick={onConnect} />
          )}
          <Row label={hasPlan ? "Change your plan" : "Make a training plan"} onClick={onPlan} />
        </Group>
      </div>
    </div>
  );
}
