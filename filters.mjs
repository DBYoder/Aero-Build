// The position before the first numerical tick is Off. An empty range has no
// lower or upper bound, even if a manual range was applied previously.
export const sliders = {
  minutes: {
    label: "Duration",
    unit: "min",
    first: 30,
    last: 180,
    step: 15,
    limit: 720,
    precision: 1,
    color: "#34d399",
  },
  ifVal: {
    label: "Intensity factor",
    unit: "IF",
    first: 0.55,
    last: 2,
    step: 0.05,
    limit: 4,
    precision: 0.01,
    color: "#22d3ee",
  },
  tss: {
    label: "Training stress",
    unit: "TSS",
    first: 20,
    last: 250,
    step: 5,
    limit: 19200,
    precision: 1,
    color: "#fb923c",
  },
};
export const offPosition = (id) =>
  +(sliders[id].first - sliders[id].step).toFixed(2);
export function atPosition(id, value) {
  const { first, last } = sliders[id];
  if (value < first) return {};
  return id === "minutes" && value >= last ? { min: last } : { max: value };
}
export function sliderPosition(id, range = {}) {
  if (range.max == null && range.min == null) return offPosition(id);
  const { first, last, step } = sliders[id];
  const nearest =
    first + step * Math.round(((range.max ?? range.min) - first) / step);
  return +Math.max(first, Math.min(last, nearest)).toFixed(2);
}
export function withinRanges(w, ranges) {
  for (const id in ranges) {
    const { min, max } = ranges[id];
    const value =
      id === "minutes"
        ? w.durationSec != null
          ? w.durationSec / 60
          : w.durationMin
        : w[id];
    if ((min != null && value < min) || (max != null && value > max))
      return false;
  }
  return true;
}
export function rangeText(id, { min, max } = {}) {
  if (min == null && max == null) return "Off";
  if (id === "minutes" && min === 180 && max == null) return "≥ 3 h";
  const fmt = (v) => (id === "ifVal" ? Number(v).toFixed(2) : String(v));
  const suffix = id === "minutes" ? " min" : "";
  return (
    (min != null && max != null
      ? min === max
        ? fmt(min)
        : fmt(min) + "–" + fmt(max)
      : min != null
        ? "≥ " + fmt(min)
        : "≤ " + fmt(max)) + suffix
  );
}
