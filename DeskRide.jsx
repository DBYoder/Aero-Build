// The desktop's ride screen: four numbers, the workout, and one row of buttons.
// WorkoutHUD.jsx keeps all ride state.
import React from "react";
import { Check, FastForward, Pause, Play, Settings2 } from "lucide-react";
import { title } from "./Desk.jsx";
import { modes } from "./Devices";
import { formatTime, IntervalProfileChart } from "./IntervalProfileChart";
import { meterNames } from "./meters.mjs";
import { requiredMetric } from "./motion.mjs";
import { speed } from "./services.mjs";
import { controlLabel } from "./shared/controls";
import { Earning } from "./space/Earning.jsx";
import { Flight } from "./space/Flight.jsx";

const Box = ({ label, from, value, unit, children, ...rest }) => (
  <div className="ride-box" {...rest}>
    <span className="line">
      <span className="grow">{label}</span>
      {from && <small title={from}>{from}</small>}
    </span>
    <b className={String(value).length > 5 ? "hours" : ""}>
      {value}
      {unit && <span> {unit}</span>}
    </b>
    {children}
  </div>
);

export default function DeskRide({
  workout,
  intervals,
  currentIdx,
  currentBlock,
  nextBlock,
  blockRemaining,
  elapsedSec,
  totalSec,
  remaining,
  onToggleTotal,
  watts,
  targetWatts,
  intensityPct,
  ftp,
  zone,
  lock,
  hold,
  ride,
  hw,
  profile,
  message,
  inRamp,
  act,
  wide,
}) {
  const { state: s, desktop } = hw;
  const { route } = s;
  const measured = requiredMetric(route) === "watts";
  const meter = meterNames[route.watts];
  const match = route.mode === "match";
  const trainer = s.target == null ? "" : `Trainer ${s.target} W` + (match ? `, ${s.matchPhase || "settling"}` : "");
  // Every row stays, also while it is empty. Otherwise the numbers would move the chart.
  const second = measured && (match || (route.mode === "erg" && !!meter));
  const hrZone = s.hr != null && profile.maxHr ? Math.round((s.hr / profile.maxHr) * 100) + "% of max" : "";
  const waiting = route.rpm !== "auto" && !s.sources.rpm;
  const soon = ride.isPlaying && blockRemaining <= 10 && nextBlock;
  return (
    <div className="desk ride-desk" data-wide={wide || undefined}>
      <div className="ride-frame">
        <header className="line">
          <h1 title={workout.name}>{title(workout)}</h1>
          <span className="pill" data-ready={ride.isPlaying}>
            {modes[route.mode]} · {ride.isPlaying ? "Live" : "Paused"}
          </span>
          <span className="grow ride-prompt" role="status">
            {!ride.isPlaying && message}
          </span>
          <Earning samples={ride.samples} ftp={ftp} workout={workout} />
          {desktop.open && (
            <button
              type="button"
              className="btn"
              aria-pressed={!!desktop.mediaFocus}
              title={"Switch controls: " + desktop.config.combo}
              onClick={() => window.aero.toggle()}
            >
              {controlLabel(desktop.mediaFocus)}
            </button>
          )}
          <button type="button" className="btn" onClick={ride.settings}>
            <Settings2 size={17} /> Quick settings
          </button>
          <button
            type="button"
            className="btn hold"
            onMouseDown={hold.start}
            onMouseUp={hold.cancel}
            onMouseLeave={hold.cancel}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.repeat) hold.start();
            }}
            onKeyUp={hold.cancel}
            onBlur={hold.cancel}
            onTouchCancel={hold.cancel}
            onTouchStart={hold.start}
            onTouchEnd={hold.cancel}
          >
            <i style={{ width: hold.progress + "%" }} />
            <span>Hold to end</span>
          </button>
        </header>
        <div className="ride-boxes">
          <Box label={`Interval ${currentIdx + 1} of ${intervals.length}`} from={zone.short} value={formatTime(blockRemaining)}>
            <button type="button" className="text-btn" title="Show the other time" onClick={onToggleTotal}>
              {formatTime(remaining ? totalSec - elapsedSec : elapsedSec)} {remaining ? "left in the ride" : "ridden"}
            </button>
          </Box>
          <Box
            label={"Power" + (profile.smoothing > 1 ? `, ${profile.smoothing} s` : "")}
            from={measured ? meter || "Trainer" : "No power"}
            value={watts ?? "–"}
            unit="W"
            style={{ "--zone": zone.color }}
          >
            <span className="lock" aria-hidden="true">
              {ride.isPlaying && <i style={{ left: lock.pos + "%", background: lock.color }} />}
            </span>
            <span className="line">
              <span className="grow">Target {targetWatts} W</span>
              {watts == null ? (
                <em>{measured ? "No power yet" : "Free ride"}</em>
              ) : (
                ride.isPlaying && <em style={{ color: lock.color }}>{lock.text}</em>
              )}
            </span>
            {second && (
              <span className="line" title={trainer}>
                <span className="grow">{trainer || "\u00a0"}</span>
                {meter && ride.tenSecondPower != null && <em>10 s: {ride.tenSecondPower} W</em>}
              </span>
            )}
          </Box>
          <Box
            label="Heart rate"
            from={s.sources.hr && (s.sources.hr === "belt" ? "Strap" : "Trainer")}
            value={s.hr ?? "–"}
            unit="bpm"
          >
            <span className="under">{hrZone}</span>
          </Box>
          <Box
            label="Cadence"
            from={s.sources.rpm ? s.devices[s.sources.rpm] || s.sources.rpm : waiting ? "Waiting for the sensor" : ""}
            value={s.rpm ?? "–"}
            unit="rpm"
          >
            <span className="line">
              <span className="grow">{currentBlock.cadenceTarget && "Target " + currentBlock.cadenceTarget}</span>
              {s.kph != null && (
                <small title={s.devices[s.sources.kph]}>
                  {speed(s.kph, profile.imperial)} {profile.imperial ? "mph" : "km/h"}
                </small>
              )}
            </span>
          </Box>
        </div>
        <div className="ride-plot">
          <p className={soon ? "soon" : ""}>
            {nextBlock ? (
              <>
                Next: <b>{Math.round((ftp * nextBlock.pctFtp * intensityPct) / 10000)} W</b> for{" "}
                {formatTime(nextBlock.durationSec)} · {nextBlock.name}
              </>
            ) : (
              "Last interval"
            )}
          </p>
          <Flight seconds={totalSec} elapsed={elapsedSec} moving={ride.isPlaying} />
          <div>
            <IntervalProfileChart
              intervals={intervals}
              ftp={ftp}
              intensityScale={intensityPct}
              mode="live"
              showNext={false}
              elapsedSec={elapsedSec}
              currentIdx={currentIdx}
              tracePoints={ride.tracePoints}
            />
          </div>
        </div>
        <footer>
          <button type="button" className="btn" aria-label="5% easier" onClick={() => act("down")}>
            −5%
          </button>
          <button type="button" className="btn" aria-label={`Intensity ${intensityPct}%, back to 100%`} onClick={() => act("reset")}>
            {intensityPct}%
          </button>
          <button type="button" className="btn" aria-label="5% harder" onClick={() => act("up")}>
            +5%
          </button>
          <button type="button" className="btn go" disabled={ride.releasing} onClick={() => ride.toggle()}>
            {ride.isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
            {ride.isPlaying ? "Pause" : ride.hasPoints ? "Resume" : "Start"}
          </button>
          <button type="button" className={inRamp ? "btn main" : "btn"} onClick={() => act("right")}>
            {inRamp ? <Check size={18} /> : <FastForward size={18} />} {inRamp ? "Done" : "Skip"}
          </button>
          <button type="button" className="btn" onClick={() => act("left")}>
            +1 min
          </button>
        </footer>
      </div>
    </div>
  );
}
