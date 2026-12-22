import React, { useEffect, useRef, useState } from "react";
import { Choice, Slide, Switch } from "./Menu.jsx";
import { signals, requiredMetric } from "./motion.mjs";
import { android } from "./platform.mjs";

let context;
export async function enableAudio() {
  if (!context || context.state === "closed") context = new AudioContext();
  if (context.state === "suspended") await context.resume();
  return context;
}

export async function beep(second, volume) {
  const ctx = await enableAudio();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime;
  const duration = second === 1 ? 0.26 : 0.17;
  osc.frequency.value = second === 1 ? 1100 : 820;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime((volume ?? 65) * 0.003, start + 0.012);
  gain.gain.setValueAtTime((volume ?? 65) * 0.003, start + duration * 0.6);
  gain.gain.linearRampToValueAtTime(0, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
  osc.start(start);
  osc.stop(start + duration);
}

export function RideOptions({ profile, setProfile, route, quick = false }) {
  const [error, setError] = useState("");
  const timers = useRef([]);
  function cancel() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }
  useEffect(() => cancel, []);
  function preview() {
    cancel();
    setError("");
    for (const n of [3, 2, 1])
      timers.current.push(
        setTimeout(
          () =>
            beep(n, profile.cueVolume).catch(() =>
              setError("Audio unavailable. Check your sound output."),
            ),
          (3 - n) * 1000,
        ),
      );
  }
  function patch(values) {
    cancel();
    setProfile((prev) => ({ ...prev, ...values }));
  }
  const metric = requiredMetric(route);
  if (android) {
    const volume = profile.cueVolume ?? 65;
    return (
      <>
        {!quick && (
          <Switch
            label="Countdown sounds"
            checked={profile.audioCues !== false}
            onChange={(on) => patch({ audioCues: on })}
          />
        )}
        <Slide
          label="Volume"
          text={volume + "%"}
          value={volume}
          min={5}
          max={100}
          step={5}
          onChange={(value) => patch({ cueVolume: value })}
        >
          <button type="button" className="menu-action" onClick={preview}>
            Test
          </button>
        </Slide>
        {error && <p role="alert" className="menu-status">{error}</p>}
        <Switch
          label="Auto-start"
          note="After 10 s of riding"
          checked={profile.autoStart}
          onChange={(on) => patch({ autoStart: on })}
        />
        <Switch
          label="Auto-resume"
          note="After 5 s of riding"
          checked={profile.autoResume}
          onChange={(on) => patch({ autoResume: on })}
        />
        {(profile.autoStart || profile.autoResume) && metric === "watts" && (
          <Choice
            label="Detect riding by"
            value={profile.motionSignal || "watts"}
            options={Object.entries(signals)}
            onChange={(value) => patch({ motionSignal: value })}
          />
        )}
      </>
    );
  }
  return (
    <div className="space-y-3">
      {!quick && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={profile.audioCues !== false}
            onChange={(e) => patch({ audioCues: e.target.checked })}
          />
          Interval countdown sounds
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex gap-2 items-center">
          Cue volume
          <input
            type="range"
            min="5"
            max="100"
            step="5"
            aria-label="Cue volume"
            value={profile.cueVolume ?? 65}
            onChange={(e) => patch({ cueVolume: +e.target.value })}
          />
          {profile.cueVolume ?? 65}%
        </label>
        <button className="action" type="button" onClick={preview}>
          Preview three beeps
        </button>
        {error && <span role="alert">{error}</span>}
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={!!profile.autoStart}
          onChange={(e) => patch({ autoStart: e.target.checked })}
        />
        Auto-start after 10 seconds of riding
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={!!profile.autoResume}
          onChange={(e) => patch({ autoResume: e.target.checked })}
        />
        Auto-resume after 5 seconds of riding
      </label>
      <label className="flex gap-3 items-center">
        Start and resume signal
        <select
          className="field"
          aria-label="Start and resume signal"
          value={metric === "watts" ? profile.motionSignal || "watts" : metric}
          disabled={metric !== "watts"}
          onChange={(e) => patch({ motionSignal: e.target.value })}
        >
          {Object.entries(signals).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-slate-400">
        Only runs on the workout screen. Pausing while still pedaling can resume
        the workout after 5 seconds. After signal loss or Quick settings, press
        Play. For a classic trainer choose Free ride and your power meter or a
        sensor-only option in Connections.
      </p>
    </div>
  );
}
