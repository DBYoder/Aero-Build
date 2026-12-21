// Controller settings for the Android app. The desktop panel in Devices.jsx
// also covers the keyboard and Plex.
import React from "react";
import { Gamepad2 } from "lucide-react";
import { Card, commands } from "./Devices";
import { buttonNames, defaults, loadControls } from "./shared/controls";

const { switch: _, ...actions } = commands;

export default function ControllerPanel({ hw, compact = false }) {
  const names = Object.values(hw.state.controllers);
  const { workoutMap } = loadControls(hw.desktop.config);
  return (
    <Card title="Controller" icon={Gamepad2}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={names.length ? "text-emerald-300" : "text-slate-400"}>
          {names.join(" • ") || "No controller connected"}
        </span>
        <span className="text-amber-300" role="status">
          {hw.lastKey && "Last • " + buttonNames[hw.lastKey]}
        </span>
      </div>
      {hw.state.inputError && (
        <p className="text-amber-200 text-xs">{hw.state.inputError}</p>
      )}
      {!names.length && (
        <p className="text-xs text-slate-300 leading-5">
          Zwift Play, Ride and Click: scan for them in Devices. Other gamepads: pair
          them in Android's Bluetooth settings, then press a button.
        </p>
      )}
      {!compact && (
        <p className="text-xs text-slate-300 leading-5">
          In menus: LB / RB change tabs • ↑ / ↓ move • ← / → adjust • A selects • B goes
          back. During a ride, the buttons do this:
        </p>
      )}
      <div className="grid gap-x-5 sm:grid-cols-2">
        {Object.entries(buttonNames).map(([key, name]) => (
          <label
            key={key}
            className="flex items-center gap-2 justify-between border-t border-white/[.07] py-2 text-xs text-slate-200 font-semibold"
          >
            {name}
            <select
              className="field w-[60%] !text-xs"
              aria-label={name + " action"}
              value={workoutMap[key]}
              onChange={(e) =>
                hw.configure({ workoutMap: { ...workoutMap, [key]: e.target.value } })
              }
            >
              {Object.entries(actions).map(([action, label]) => (
                <option key={action} value={action}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <button className="action" onClick={() => hw.configure({ workoutMap: defaults })}>
        Reset buttons
      </button>
    </Card>
  );
}
