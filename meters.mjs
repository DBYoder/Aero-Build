// Slots identify independent subscriptions. A keeps the original route key.
export const meterRoles = ["power", "powerB", "powerC"];
export const meterNames = {
  power: "Power meter A",
  powerB: "Power meter B",
  powerC: "Power meter C",
};

export function availableMeter(wanted) {
  return meterRoles.find((role) => !wanted[role]);
}

// Keep the primary sample in column 1 of the ride for FIT, TCX and ride stats.
// This extra data stays local unless the rider explicitly exports a CSV.
export function powerSnapshot(data, applied) {
  const meters = {};
  for (const role of meterRoles) {
    const row = data.raw?.[role];
    const id = data.wanted?.[role];
    const name = data.devices?.[role];
    if (!row && !id && !name) continue;
    meters[role] = {
      name: name && name !== id ? name.slice(0, 80) : null,
      transport: id ? (id.startsWith("ant:") ? "ANT+" : "BLE") : null,
      watts: row?.watts ?? null,
      rpm: row?.rpm ?? null,
      ageMs: row?.watts == null ? null : (data.powerAgeMs?.[role] ?? null),
    };
  }
  const primary = meterRoles.includes(data.route.watts)
    ? data.route.watts
    : "power";
  return {
    mode: data.route.mode,
    command: applied.command ?? null,
    phase: applied.phase ?? null,
    trainer: data.raw?.trainer?.watts ?? null,
    trainerRpm: data.raw?.trainer?.rpm ?? null,
    trainerAgeMs: data.powerAgeMs?.trainer ?? null,
    meter: meters[primary]?.watts ?? null,
    meterAgeMs: meters[primary]?.ageMs ?? null,
    meters,
    powerSource: data.sources?.watts ?? null,
    cadenceSource: data.sources?.rpm ?? null,
  };
}

function csvCell(value) {
  if (value == null) return "";
  if (typeof value === "number") return String(value);
  // Sensor names come from nearby devices. Keep them in a single text cell.
  const text = String(value)
    .replace(/[\r\n\t]/g, " ")
    .trim();
  const prefix = /^[=+@-]/.test(text) ? "'" : "";
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}

export function sensorCsv(samples) {
  const roles = meterRoles.filter((role) =>
    samples.some(
      (row) =>
        row[7]?.meters?.[role] ||
        (role === "power" && !row[7]?.meters && row[7]?.meter != null),
    ),
  );
  const columns = [
    "time_utc",
    "active_s",
    "mode",
    "target_w",
    "trainer_command",
    "match_phase",
    "primary_source",
    "primary_w",
    "cadence_source",
    "cadence_rpm",
    "trainer_w",
    "trainer_rpm",
    "trainer_age_ms",
  ];
  for (const role of roles) {
    const slot = "meter_" + "abc"[meterRoles.indexOf(role)];
    for (const suffix of ["name", "link", "w", "rpm", "age_ms"])
      columns.push(slot + "_" + suffix);
  }
  const lines = [columns.join(",")];
  samples.forEach(([ms, watts, , rpm, , target, , sample], i) => {
    const d = sample || {};
    const values = [
      new Date(ms).toISOString(),
      i + 1,
      d.mode,
      target,
      d.command,
      d.phase,
      d.powerSource,
      watts,
      d.cadenceSource,
      rpm,
      d.trainer,
      d.trainerRpm,
      d.trainerAgeMs,
    ];
    for (const role of roles) {
      const m =
        d.meters?.[role] ??
        (!d.meters && role === "power"
          ? { watts: d.meter, ageMs: d.meterAgeMs }
          : {});
      values.push(m.name, m.transport, m.watts, m.rpm, m.ageMs);
    }
    lines.push(values.map(csvCell).join(","));
  });
  return lines.join("\r\n") + "\r\n";
}

// The displayed rolling mean begins again after Play or a target change.
// No averaging crosses a pause, a meter replacement or an interval step.
export function powerWindow(samples, start, target) {
  let sum = 0,
    count = 0;
  const means = {};
  for (let i = samples.length - 1; i >= start && count < 10; --i) {
    const row = samples[i];
    if (row[5] !== target || !Number.isFinite(row[1])) break;
    sum += row[1];
    count++;
    means[count] = Math.round(sum / count);
  }
  return { means, count };
}
