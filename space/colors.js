// The colors of zones and plan phases in this branch's look. App.jsx imports it once.
import { ZONES } from "../IntervalProfileChart.jsx";
import { PHASES } from "../PlanFields.jsx";
import { android } from "../platform.mjs";

if (android) {
  const zones = ["#77777a", "#1c67e3", "#609af6", "#fa8c87", "#f64137", "#c41d14", "#8f0f08"];
  zones.forEach((color, i) => (ZONES[i + 1].color = color));
  const phases = { base: "#1c67e3", build: "#fa8c87", specialty: "#f64137", taper: "#b9b9bb" };
  for (const phase of PHASES) phase[2] = phases[phase[1]];
}
