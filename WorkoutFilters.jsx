import React from "react";
import {
  sliders,
  offPosition,
  sliderPosition,
  atPosition,
  rangeText,
} from "./filters.mjs";

export default function WorkoutFilters({ ranges, setRanges, mode, setMode }) {
  function set(id, range) {
    setRanges((prev) => {
      const next = { ...prev };
      if (range.min == null && range.max == null && range.target == null)
        delete next[id];
      else next[id] = range;
      return next;
    });
  }
  return (
    <>
      <div className="grid sm:grid-cols-3 gap-5 tabular">
        {Object.entries(sliders).map(([id, def]) => {
          const r = ranges[id],
            active = !!r;
          const text = rangeText(id, r);
          return (
            <div key={id} className="min-w-0 space-y-2">
              <div className="flex items-center justify-between gap-1 text-xs font-bold">
                <label htmlFor={"filter-" + id} className="text-slate-300">
                  {def.label}
                  {id !== "minutes" ? " (" + def.unit + ")" : ""}
                </label>
                {id === "minutes" && (
                  <select
                    aria-label="Duration mode"
                    className="bg-slate-900 rounded px-1 py-0.5 text-slate-200"
                    value={mode}
                    onChange={(e) => {
                      setMode(e.target.value);
                      if (r)
                        set(
                          id,
                          atPosition(id, sliderPosition(id, r), e.target.value),
                        );
                    }}
                  >
                    <option value="target">Target</option>
                    <option value="maximum">Maximum</option>
                    <option value="exact">Exact</option>
                  </select>
                )}
                <output
                  htmlFor={"filter-" + id}
                  style={{ color: active ? def.color : "#94a3b8" }}
                >
                  {text}
                </output>
              </div>
              <input
                id={"filter-" + id}
                aria-label={def.label}
                type="range"
                min={offPosition(id)}
                max={def.last}
                step={def.step}
                value={sliderPosition(id, r)}
                aria-valuetext={text}
                onChange={(e) =>
                  set(id, atPosition(id, Number(e.target.value), mode))
                }
                style={{ accentColor: active ? def.color : "#94a3b8" }}
                className="block w-full cursor-pointer"
              />
              <div className="flex items-center justify-between text-[11px] leading-4 text-slate-400">
                <button
                  className={
                    "font-semibold hover:text-white " +
                    (active
                      ? "text-slate-300 underline underline-offset-2"
                      : "")
                  }
                  aria-label={"Turn off " + def.label.toLowerCase()}
                  onClick={() => set(id, {})}
                >
                  Off
                </button>
                <span>
                  {id === "minutes"
                    ? "30 min"
                    : rangeText(id, { max: def.first })}
                </span>
                <span>
                  {id === "minutes"
                    ? "180 min"
                    : rangeText(id, atPosition(id, def.last))}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <details>
        <summary className="cursor-pointer text-xs text-slate-300">
          Minimums & exact ranges
        </summary>
        <div className="grid sm:grid-cols-3 gap-4 mt-3">
          {Object.entries(sliders).map(([id, d]) => {
            const r = ranges[id] || {},
              label = id === "minutes" ? "Minutes" : d.unit;
            return (
              <div className="text-xs text-slate-300 min-w-0" key={id}>
                <b>{label}</b>
                <div className="flex items-center gap-1.5 mt-1">
                  {["min", "max"].map((key) => (
                    <input
                      key={key}
                      type="number"
                      className="field w-full"
                      aria-label={
                        (key === "min" ? "Minimum " : "Maximum ") + label
                      }
                      value={r[key] ?? ""}
                      min="0"
                      max={d.limit}
                      step={d.precision}
                      placeholder={key === "min" ? "Min" : "Max"}
                      onChange={(e) =>
                        set(id, {
                          min: r.min,
                          max: r.max,
                          [key]:
                            e.target.value === ""
                              ? undefined
                              : Number(e.target.value),
                        })
                      }
                    />
                  ))}
                </div>
                {r.min > r.max && (
                  <p role="alert" className="text-amber-300 mt-1">
                    Minimum exceeds maximum
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-xs leading-5 text-slate-400 mt-2">
          Empty fields have no limit. Moving a slider replaces its exact range.
          Off clears both limits for that filter.
        </p>
      </details>
    </>
  );
}
