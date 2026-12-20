// Free ride explicitly supports recording without watts. Control modes still require power.
export function requiredMetric(route) {
  return route.mode === "free" && ["rpm", "kph"].includes(route.watts)
    ? route.watts
    : "watts";
}

export const signals = {
  watts: "Power",
  rpm: "Cadence",
  both: "Power and cadence",
  kph: "Wheel speed",
};
export function motionSignal(route, choice) {
  const metric = requiredMetric(route);
  return metric === "watts" ? choice || "watts" : metric;
}

// Count only uninterrupted fresh observations on the same route. Never advance
// from a timer alone, or let a stale value survive a gap in status polling.
export function observeMotion(last, state, signal, seconds, now) {
  const metrics = signal === "both" ? ["rpm", "watts"] : [signal];
  const required = new Set([...metrics, requiredMetric(state.route)]);
  if (state.owner || state.releaseUnconfirmed || state.connecting?.length)
    return null;
  for (const key of required) {
    if (!state.sources[key] || !(state.ageMs?.[key] < 2200)) return null;
  }
  const thresholds = { watts: 5, rpm: 10, kph: 2 };
  if (!metrics.every((k) => state[k] >= thresholds[k])) return null;
  const id = JSON.stringify([
    signal,
    seconds,
    state.route,
    ...Array.from(required, (k) => [
      state.sources[k],
      state.wanted?.[state.sources[k]],
    ]),
  ]);
  const since =
    last?.id === id && now >= last.now && now - last.now < 2200
      ? last.since
      : now;
  return {
    id,
    since,
    now,
    remaining: Math.max(0, Math.ceil(seconds - (now - since) / 1000)),
  };
}
