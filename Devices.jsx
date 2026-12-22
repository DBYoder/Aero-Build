import { availableMeter, meterNames, meterRoles } from "./meters.mjs";
import { requiredMetric } from "./motion.mjs";
import { NothingFound, PairingHelp, ScanControl, useOrder, usePairing } from "./Pairing";
import { android } from "./platform.mjs";
import React, {
  useCallback,
  useMemo,
  useRef,
  useState,
  useEffect,
} from "react";
import {
  Bluetooth,
  Radio,
  Gamepad2,
  Monitor,
  Settings2,
  SlidersHorizontal,
  Activity,
  Tv,
  X,
  Unplug,
  RefreshCw,
  ArrowLeftRight,
} from "lucide-react";
import {
  accelerator,
  bindKey,
  buttonNames,
  controlDefaults,
  controlLabel,
  keyLabel,
  loadControls,
} from "./shared/controls";
import { api, video, speed } from "./services.mjs";

export const modes = {
  erg: "ERG",
  match: "PowerMatch",
  free: "Free ride",
  grade: "Grade",
  resistance: "Resistance",
};
const roleNames = {
  trainer: "Trainer",
  ...meterNames,
  belt: "Heart rate",
  combined: "Speed + cadence",
  cadence: "Cadence",
  speed: "Speed",
  playLeft: "Zwift Ride / Play • Left",
  playRight: "Zwift Ride / Play • Right",
  auto: "Automatic",
};
const notes = {
  erg: "The trainer controls ERG. The selected power source supplies recorded watts. Choose PowerMatch to use a meter for feedback.",
  match:
    "The selected power meter supplies feedback and recorded watts. Aero adjusts ERG only when the difference persists.",
  free: "No trainer commands. Select Power meter for pedals, crank, spider or hub power. Without a meter, choose cadence only or speed only.",
  grade: "Hold a fixed slope while following the workout targets.",
  resistance: "Hold a fixed resistance while following the workout targets.",
};
const telemetry = {
  watts: "Power",
  rpm: "Cadence",
  hr: "Heart rate",
  kph: "Speed",
};
const choices = {
  watts: ["trainer", ...meterRoles],
  rpm: ["auto", "trainer", ...meterRoles, "combined", "cadence"],
  hr: ["auto", "belt", "trainer"],
  kph: ["auto", "trainer", "speed", "combined", ...meterRoles],
};
const empty = {
  devices: {},
  raw: {},
  wanted: {},
  errors: {},
  sources: {},
  controllers: {},
  route: {
    mode: "erg",
    sensitivity: "balanced",
    watts: "trainer",
    rpm: "auto",
    hr: "auto",
    kph: "auto",
    wheel: 2105,
    level: 0,
  },
  features: {},
};
function saved(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem("aero:" + key)) || fallback;
  } catch {
    return fallback;
  }
}
function remember(key, data) {
  try {
    localStorage.setItem("aero:" + key, JSON.stringify(data));
    window.aero?.savePreference(key,data).catch(()=>{});
  } catch {}
}
export function useHardware(notify, active) {
  const [state, setState] = useState(empty);
  const [busy, setBusy] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [found, setFound] = useState({});
  const [last, setLast] = useState({});
  const scanExpiry = useRef(null);
  useEffect(() => () => clearTimeout(scanExpiry.current), []);
  const [desktop, setDesktop] = useState({
    displays: [],
    config: {},
    open: false,
  });
  const [lastKey, setLastKey] = useState("");
  const [message, setMessage] = useState("");
  const ready = useRef(false),
    serial = useRef(0);
  const update = useCallback((value) => {
    serial.current++;
    setState(value);
  }, []);
  const refresh = useCallback(async () => {
    const n = serial.current;
    try {
      const data = await api("status");
      if (n === serial.current) setState(data);
      return data;
    } catch (e) {
      if (n === serial.current)
        setState({
          ...empty,
          alert: "Hardware service unavailable. Restart Aero to reconnect.",
        });
      throw e;
    }
  }, []);
  useEffect(() => {
    if (!ready.current) {
      ready.current = true;
      const prev = saved("route", null);
      if (prev)
        api("route", prev)
          .then(update)
          .catch((e) => setError(e.message));
    }
    let stop = false,
      t;
    async function poll() {
      let live = active;
      try {
        const { scanning, connecting } = await refresh();
        live ||= scanning || (android && connecting.length > 0);
      } catch {}
      if (!stop) t = setTimeout(poll, live ? 900 : 3000);
    }
    poll();
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [refresh, active, update]);
  useEffect(() => {
    if (!window.aero) return;
    window.aero.displays().then(setDesktop);
    let timeout;
    const off = window.aero.listen((m) => {
      if (m.type === "desktop") setDesktop(m);
      if (m.type === "button") setLastKey(m.key);
      if (m.type === "focus")
        setDesktop((d) => ({ ...d, mediaFocus: m.mediaFocus }));
      if (["focus", "notice", "transport"].includes(m.type)) {
        const msg =
          m.error ||
          m.text ||
          {
            playPause: m.playing ? "Playing" : "Paused",
            up: "Volume " + Math.round(m.volume * 100) + "%",
            down: "Volume " + Math.round(m.volume * 100) + "%",
            left: "Back 15s",
            right: "Forward 15s",
            mute: m.volume ? "Sound on" : "Muted",
          }[m.action] ||
          "Plex • " + m.action;
        setMessage(msg);
        clearTimeout(timeout);
        timeout = setTimeout(() => setMessage(""), 2400);
      }
    });
    return () => {
      off();
      clearTimeout(timeout);
    };
  }, []);
  const lock = useRef(false);
  async function work(label, fn) {
    if (lock.current) return;
    setError("");
    lock.current = true;
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
      refresh().catch(() => {});
    } finally {
      setBusy("");
      lock.current = false;
    }
  }
  // On Android, devices arrive in the status while the scan goes on.
  async function listen(on) {
    setError("");
    try {
      update(await api("scan", { protocol: "ble", on }));
    } catch (e) {
      setError(e.message);
    }
  }
  function scan(protocol) {
    return work(
      "Scanning " + (protocol === "ble" ? "Bluetooth" : "ANT+"),
      async () => {
        clearTimeout(scanExpiry.current);
        setFound({});
        const rows = await api("scan", { protocol });
        setFound(rows);
        scanExpiry.current = setTimeout(() => setFound({}), 60000);
        if (!Object.keys(rows).length)
          setError(
            "Nothing found. Wake your devices, close other cycling apps and scan again.",
          );
      },
    );
  }
  function route(patch) {
    return work("Updating sources", async () => {
      const data = await api("route", patch);
      remember("route", data.route);
      update(data);
    });
  }
  function connect(kind, address) {
    return work(
      (address ? "Connecting " : "Disconnecting ") + roleNames[kind],
      async () => {
        setPending(address);
        const data = await api("connect", { kind, address }).finally(() => setPending(""));
        update(data);
        const next = { ...last };
        if (address)
          next[kind] = { address, name: found[address]?.name || last[kind]?.name || address };
        else delete next[kind];
        setLast(next);
        if (address) setFound((rows) => {
          const next = { ...rows };
          delete next[address];
          return next;
        });
      },
    );
  }
  async function configure(patch) {
    try {
      await window.aero.configure({ ...desktop.config, ...patch });
    } catch (e) {
      notify(e.message);
    }
  }
  function autoLinkZwift() {
    return work("Linking Zwift controllers", async () => {
      const data = await api("connect-zwift", {});
      update(data);
      if (data.linked?.length)
        notify("Controllers • " + data.linked.join(" + "));
    });
  }
  return {
    state,
    busy,
    pending,
    error,
    scan,
    listen,
    route,
    connect,
    autoLinkZwift,
    found: android ? { ...found, ...state.found } : found,
    last,
    desktop,
    lastKey,
    configure,
    notify,
    message,
    refresh,
    update,
  };
}

function signalLabel(s, selected, metric) {
  if (!selected) return "No signal";
  if (s.connecting?.includes(selected)) return "Connecting…";
  if (s.devices[selected])
    return metric === "watts"
      ? "Connected · pedal for power"
      : "Connected · no reading";
  if (android && s.wanted[selected]) return sensorStatus(s, selected);
  if (s.manualRetry?.includes(selected)) return "Connection failed · Retry";
  if (s.wanted?.[selected]) return "Assigned · offline";
  if (s.errors?.[selected]) return "Connection failed";
  return roleNames[selected] + " not connected";
}

const sensorStatus = (s, kind) =>
  s.connecting.includes(kind) ? "Connecting…" : "Waiting for " + s.names[kind];

export function readiness(s) {
  const { mode } = s.route;
  if (
    s.connecting?.some(
      (k) => k === s.route.watts || (mode !== "free" && k === "trainer"),
    )
  )
    return "Waiting for sensor setup";
  if (android && mode !== "free" && !s.devices.trainer && s.wanted.trainer)
    return "Waiting for " + s.names.trainer;
  if (mode !== "free" && !s.devices.trainer && s.errors?.trainer)
    return s.wanted?.trainer
      ? "Trainer offline • Retry in Sensors"
      : "Trainer connection failed • scan again";
  if (mode !== "free" && !s.devices.trainer && s.wanted?.trainer)
    return "Trainer assigned • not connected";
  if (mode !== "free" && !s.devices.trainer)
    return "Connect a trainer or choose Free ride";
  if (mode !== "free" && !s.raw.trainer)
    return "Trainer connected • pedal for data";
  if (mode !== "free" && s.features[mode === "match" ? "erg" : mode] === false)
    return "Trainer does not report support for " + modes[mode];
  const metric = requiredMetric(s.route);
  if (metric !== "watts")
    return s[metric] == null
      ? "Waiting for " + telemetry[metric].toLowerCase()
      : "";
  if (s.watts == null)
    return "Waiting for power from " + roleNames[s.route.watts].toLowerCase();
  if (mode === "match" && s.raw.trainer?.watts == null)
    return "Waiting for trainer power";
  return "";
}
function Field({ label, children, extra }) {
  return (
    <label className="grid gap-1 text-xs min-w-0 font-medium text-slate-300">
      {label}
      {children}
      {extra && (
        <span className="text-[11px] text-emerald-300 truncate">{extra}</span>
      )}
    </label>
  );
}
export function Card({ title, icon: Icon, children }) {
  return (
    <section className="glass-1 rounded-3xl p-5 space-y-4 min-w-0 text-sm">
      <h2 className="flex items-center gap-2 text-base font-bold">
        <Icon size={18} className="text-emerald-300" />
        {title}
      </h2>
      {children}
    </section>
  );
}
function Selection({ label, value, change, options, disabled, extra }) {
  return (
    <Field label={label} extra={extra}>
      <select
        className="field w-full"
        aria-label={label}
        disabled={disabled}
        onChange={(e) => change(e.target.value)}
        value={value}
      >
        {Object.entries(options).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}
function DeviceRow({ id, row, hw }) {
  const roles = [
    ...new Set(
      row.roles.flatMap((r) =>
        r === "play"
          ? ["playLeft", "playRight"]
          : r === "combined"
            ? ["combined", "cadence", "speed"]
            : r === "power"
              ? meterRoles
              : [r],
      ),
    ),
  ];

  const [picked, setPicked] = useState("");
  const isAnt = id.startsWith("ant:");
  const role =
    picked ||
    [
      "trainer",
      availableMeter(hw.state.wanted) || "power",
      "belt",
      "combined",
      "cadence",
      "speed",
      "playLeft",
    ].find((r) => roles.includes(r)) ||
    "";
  return (
    <div className="flex gap-2 items-center flex-wrap sensor-row">
      <div className="flex-1 min-w-32">
        <div className="font-bold break-words">{row.name}</div>
        <div className="text-[11px] text-slate-400">
          {isAnt
            ? "ANT+"
            : row.source === "OS connected"
              ? "Bluetooth · OS connected"
              : "Bluetooth"}{" "}
          · {roleNames[role] || "Unknown service"}
          {row.rssi != null && " · " + row.rssi + " dBm"}
          {!isAnt && " · " + id.slice(-5)}
        </div>
      </div>
      {(!isAnt || roles.includes("power")) && roles.length !== 1 && (
        <select
          className="field !text-xs"
          aria-label={"Role for " + row.name}
          value={role}
          onChange={(e) => setPicked(e.target.value)}
        >
          {!roles.length && <option value="">Assign as…</option>}
          {(roles.length
            ? roles
            : Object.keys(roleNames).filter((k) => k !== "auto")
          ).map((r) => (
            <option key={r} value={r}>
              {roleNames[r]}
              {hw.state.wanted[r] ? " · replace" : ""}
            </option>
          ))}
        </select>
      )}
      <button
        className="action text-emerald-300"
        aria-label={
          (hw.state.wanted[role]
            ? "Replace " + roleNames[role] + " with "
            : "Connect ") + row.name
        }
        disabled={!!hw.busy || !role}
        onClick={() => hw.connect(role, id)}
      >
        {android && hw.pending === id
          ? "Connecting…"
          : hw.state.wanted[role]
            ? "Replace"
            : "Connect"}
      </button>
    </div>
  );
}
export function SensorPanel({ hw, imperial }) {
  const { state: s, busy, route, scan, found, last } = hw;
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState("");
  const [scanned, setScanned] = useState(false);
  function discover(protocol) {
    setAll(false);
    setScanned(true);
    if (android && protocol === "ble") hw.listen(true);
    else scan(protocol);
  }
  const pairing = android ? usePairing(() => discover("ble")) : null;
  const available = Object.entries(android && !scanned ? {} : found).filter(
    ([id]) => !Object.values(s.wanted).includes(id),
  );
  const nearby = available
    .filter(
      ([, v]) =>
        (all || v.roles.length) &&
        (!filter ||
          v.roles.includes(filter) ||
          (filter === "cadence" &&
            v.roles.some((r) => ["power", "combined", "trainer"].includes(r)))),
    )
    .sort(([, a], [, b]) => (b.rssi ?? -120) - (a.rssi ?? -120));
  const sensors = android ? useOrder(nearby) : nearby;
  const r = s.route;
  const suffix = {
    watts: "W",
    rpm: "rpm",
    kph: imperial ? "mph" : "km/h",
    hr: "bpm",
  };
  const reading = (k, v) =>
    (k === "kph" ? speed(v, imperial) : v == null ? "—" : Math.round(v)) +
    " " +
    suffix[k];
  return (
    <div className="space-y-4">
      <Card title="Connections" icon={Bluetooth}>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(choices).map(([k, opts]) => {
            const source = s.sources[k];
            const pinned = r[k] !== "auto";
            const noPower = k === "watts" && requiredMetric(r) !== "watts";
            const selected = source || (pinned ? r[k] : null);
            return (
              <div key={k} className="min-w-0 bg-black/25 p-2 rounded-xl">
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-xs font-bold">{telemetry[k]}</span>
                  <span className="text-sm font-bold tabular-nums text-emerald-300">
                    {reading(k, s[k])}
                  </span>
                </div>
                <select
                  className="field w-full !text-xs"
                  aria-label={telemetry[k] + " source"}
                  value={r[k]}
                  disabled={!!busy}
                  onChange={(e) => route({ [k]: e.target.value })}
                >
                  {opts
                    .filter((o) => {
                      if (
                        k === "watts" &&
                        r.mode === "match" &&
                        o === "trainer"
                      )
                        return false;
                      return (
                        !["powerB", "powerC"].includes(o) ||
                        s.wanted[o] ||
                        r[k] === o
                      );
                    })
                    .map((o) => (
                      <option key={o} value={o}>
                        {s.devices[o]
                          ? roleNames[o] + " · " + s.devices[o]
                          : roleNames[o]}
                      </option>
                    ))}
                  {k === "watts" && r.mode === "free" && (
                    <>
                      <option value="rpm">Cadence only</option>
                      <option value="kph">Speed only</option>
                    </>
                  )}
                </select>
                <div
                  className={
                    "mt-1 text-[11px] truncate " +
                    (source
                      ? "text-emerald-300"
                      : pinned
                        ? "text-amber-300"
                        : "text-slate-400")
                  }
                >
                  {noPower
                    ? "No power metrics or TSS"
                    : source
                      ? "Live · " + (s.devices[source] || roleNames[source])
                      : signalLabel(s, selected, k)}
                </div>
              </div>
            );
          })}
        </div>
        {meterRoles.some((role) => s.wanted[role]) && (
          <div className="text-xs text-slate-300 leading-5">
            {r.mode === "erg" && meterRoles.includes(r.watts) && (
              <div className="text-amber-200">
                Trainer controls ERG · {roleNames[r.watts]} supplies recorded
                power.{" "}
                <button
                  className="underline"
                  disabled={!!busy}
                  onClick={() => route({ mode: "match" })}
                >
                  Use this meter for PowerMatch
                </button>
              </div>
            )}
            {!android &&
              "All connected meters are recorded locally. Use Sensor CSV in ride history to compare them."}
          </div>
        )}
        {Object.entries(s.wanted).map(([kind, id]) => (
          <div key={kind} className="sensor-row flex gap-2 items-center">
            <div className="flex-1 min-w-0">
              <div className="text-xs text-slate-400">
                {roleNames[kind]} •{" "}
                {id.startsWith("ant:") ? "ANT+" : "Bluetooth"}
                {meterRoles.includes(kind) &&
                  (kind === r.watts
                    ? r.mode === "match"
                      ? " · Primary + feedback"
                      : " · Primary"
                    : " · Comparison")}
              </div>
              <span
                className={
                  s.devices[kind]
                    ? "font-bold text-emerald-300"
                    : "text-amber-300"
                }
              >
                {s.devices[kind] ||
                  (android ? sensorStatus(s, kind) : last[kind]?.name || id)}
              </span>
              <span className="text-xs text-slate-300 pl-2">
                {Object.entries(s.raw[kind] || {})
                  .map(([k, v]) => reading(k, v))
                  .join(" • ") ||
                  (android
                    ? s.devices[kind] && "Connected"
                    : !s.devices[kind]
                    ? s.manualRetry?.includes(kind)
                      ? "Retry needed"
                      : s.connecting?.includes(kind)
                        ? "Reconnecting…"
                        : s.waiting?.[kind] != null
                          ? "Waiting • " +
                            Math.ceil(s.waiting[kind] / 60) +
                            " min to reconnect"
                          : "Waiting for signal"
                    : kind.startsWith("play")
                      ? "Ready"
                      : "Waiting for data")}
              </span>
              {kind === "trainer" && (
                <p className="text-xs text-slate-400">
                  {Object.entries(s.features)
                    .filter(([, on]) => on)
                    .map(([k]) => modes[k])
                    .join(" • ")}
                </p>
              )}
            </div>
            {!android && !s.devices[kind] && !id.startsWith("ant:") && (
              <button
                className="action"
                disabled={!!busy}
                onClick={() => hw.connect(kind, id)}
              >
                Retry
              </button>
            )}
            <button
              className="action"
              title={"Disconnect " + roleNames[kind]}
              aria-label={"Disconnect " + roleNames[kind]}
              onClick={() => hw.connect(kind, "")}
              disabled={!!busy}
            >
              <Unplug size={15} />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap justify-between items-center gap-2">
          <b>Find sensors</b>
          <select
            className="field !text-xs"
            aria-label="Filter available sensors"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All cycling devices</option>
            {["trainer", "power", "belt", "cadence", "combined", "speed"].map(
              (k) => (
                <option key={k} value={k}>
                  {k === "power" ? "Power meters" : roleNames[k]}
                </option>
              ),
            )}
          </select>
        </div>
        {pairing?.blocker && <PairingHelp pairing={pairing} busy={busy} />}
        <div className="flex gap-2 items-center flex-wrap">
          {android ? (
            <ScanControl
              hidden={!!pairing.blocker}
              scanning={s.scanning}
              stopped={scanned}
              busy={busy}
              start={() => discover("ble")}
              stop={() => hw.listen(false)}
            />
          ) : (
            <button
              onClick={() => discover("ble")}
              disabled={!!busy}
              className="action inline-flex gap-1 items-center"
            >
              <Bluetooth size={14} /> Scan Bluetooth
            </button>
          )}
          <button
            className="action inline-flex gap-1 items-center"
            onClick={() => discover("ant")}
            disabled={!!busy || !s.ant}
          >
            <Radio size={14} /> Scan ANT+
          </button>
          {Object.values(found).some(
            (r) => r.zwiftKind || r.roles?.some((x) => x.startsWith("play")),
          ) && (
            <button
              onClick={() => hw.autoLinkZwift()}
              disabled={!!busy}
              className="action text-cyan-300 inline-flex gap-1 items-center"
            >
              <Gamepad2 size={14} /> Auto-link Zwift Ride / Play
            </button>
          )}
          <span
            className={
              "text-xs " +
              (s.ant && !s.antError ? "text-emerald-300" : "text-slate-400")
            }
          >
            {s.ant
              ? "USB receiver detected"
              : android
                ? "Plug in a USB ANT+ stick with a USB OTG adapter to use ANT+"
                : "No ANT+ receiver"}
          </span>
        </div>
        {busy && !(android && hw.pending) && (
          <div
            role="status"
            className="text-emerald-300 flex gap-2 text-xs items-center"
          >
            <RefreshCw size={14} className="animate-spin" />
            {busy}…
          </div>
        )}
        {[
          ...new Set([
            hw.error,
            s.alert,
            s.antError,
            ...Object.entries(s.errors).map(
              ([k, v]) => roleNames[k] + " • " + v,
            ),
          ]),
        ]
          .filter(Boolean)
          .map((e) => (
            <p
              key={e}
              role="alert"
              className="text-amber-300 text-xs break-words"
            >
              {e}
            </p>
          ))}
        {scanned && !busy && !sensors.length && !hw.error && !pairing?.blocker &&
          (android ? (
            <NothingFound scanning={s.scanning} />
          ) : (
            <p className="text-xs text-slate-300">
              No other matching sensors found. Wake the device and scan again.
            </p>
          ))}
        {sensors.map(([id, row]) => (
          <DeviceRow key={id} id={id} row={row} hw={hw} />
        ))}
        {available.some(([, row]) => !row.roles.length) && (
          <button
            className="text-xs text-slate-300 underline"
            onClick={() => setAll(!all)}
          >
            {all
              ? "Only show cycling sensors"
              : "Show all discovered devices (" + available.length + ")"}
          </button>
        )}
        {!android && (
          <p className="text-slate-400 text-xs leading-5">
            Connect each device once, then choose its readings above. Only
            Automatic can switch sources. For a second recorder, try ANT+ on the
            head unit and leave trainer control to Aero.
          </p>
        )}
      </Card>
      <Card title="Resistance" icon={SlidersHorizontal}>
        <div className="grid grid-cols-2 gap-3">
          <Selection
            label="Trainer control"
            value={r.mode}
            options={modes}
            disabled={!!busy}
            change={(mode) => route({ mode, level: 0 })}
          />
          {r.mode === "match" ? (
            <Selection
              label="PowerMatch response"
              value={r.sensitivity ?? "balanced"}
              options={{ smooth: "Smooth", balanced: "Balanced", responsive: "Responsive" }}
              disabled={!!busy || !!s.owner}
              change={(sensitivity) => route({ sensitivity })}
            />
          ) : ["grade", "resistance"].includes(r.mode) ? (
            <Field label={r.mode === "grade" ? "Grade (%)" : "Resistance (%)"}>
              <input
                type="number"
                min={r.mode === "grade" ? -10 : 0}
                max={r.mode === "grade" ? 15 : 100}
                step=".5"
                key={r.mode + r.level}
                className="field"
                defaultValue={r.level}
                onBlur={(e) => {
                  if (e.target.value !== "")
                    route({ level: Number(e.target.value) });
                }}
              />
            </Field>
          ) : (
            <div className="text-xs text-slate-300 self-end leading-5">
              {notes[r.mode]}
            </div>
          )}
        </div>
        {r.mode === "match" && (
          <p className="text-xs text-slate-300 leading-5">
            {notes.match}{" "}
            {r.sensitivity === "smooth"
              ? "Smooth makes small changes for longer holds."
              : r.sensitivity === "responsive"
                ? "Responsive reacts sooner to stable differences. Resistance changes may feel more noticeable."
                : "Balanced is the starting point for mixed intervals."}
          </p>
        )}
        <details>
          <summary className="cursor-pointer text-xs text-slate-300">
            Wheel size for speed sensors
          </summary>
          <input
            aria-label="Wheel circumference in millimetres"
            className="field mt-2"
            type="number"
            min="500"
            max="3000"
            defaultValue={r.wheel}
            key={r.wheel}
            onBlur={(e) => route({ wheel: Number(e.target.value) })}
          />{" "}
          mm
        </details>
        <p
          className={
            "text-xs font-medium " +
            (readiness(s) ? "text-amber-300" : "text-emerald-300")
          }
        >
          {readiness(s) || "Ready to ride"}
        </p>
      </Card>
    </div>
  );
}
export const commands = {
  playPause: "Play / pause",
  back: "Back",
  left: "Extend 1 min",
  right: "Skip interval",
  up: "+5% target",
  down: "−5% target",
  less: "−1% target",
  more: "+1% target",
  reset: "Reset intensity",
  previous: "Previous interval",
  settings: "Quick settings",
  pause: "Pause workout",
  switch: "Switch focus",
  "": "Do nothing",
};
const mediaCommands = {
  playPause: "Play / pause",
  back: "Back",
  left: "Back 15 s",
  right: "Forward 15 s",
  up: "Volume +",
  down: "Volume −",
  mute: "Mute",
  subs: "Subtitles",
  previous: "Previous",
  next: "Next",
  settings: "Quick settings",
  pause: "Pause workout",
  switch: "Switch focus",
  "": "Do nothing",
};
export function MediaPanel({ hw }) {
  const { desktop: d, configure } = hw;
  const c = d.config;
  const plexEnabled = c.plexEnabled !== false;
  const tv = d.playerKind === "htpc";
  const displayList = Object.fromEntries(
    d.displays.map((m, i) => [
      m.key,
      i + 1 + " • " + m.label + " " + m.width + "×" + m.height,
    ]),
  );
  const actual = d.assignment || {};
  const options = (role) => ({
    "":
      "Auto" +
      (displayList[actual[role]] ? " • " + displayList[actual[role]] : ""),
    ...displayList,
    ...(c[role] && !displayList[c[role]]
      ? {
          [c[role]]: (c[role + "Label"] || "Saved display") + " • disconnected",
        }
      : {}),
  });
  function display(role, k) {
    const other = role === "media" ? "workout" : "media";
    configure({
      [role]: k,
      ...(k && k === c[other]
        ? { [other]: actual[role] === k ? "" : actual[role] }
        : {}),
    });
  }
  return (
    <Card title="Displays & Plex" icon={Monitor}>
      <label className="flex items-center justify-between gap-3 rounded-2xl bg-black/25 border border-white/10 px-3.5 py-2.5 text-xs cursor-pointer">
        <span className="font-bold text-slate-200">
          Enable secondary Plex screen
        </span>
        <input
          type="checkbox"
          aria-label="Enable secondary Plex screen"
          checked={plexEnabled}
          onChange={(e) => configure({ plexEnabled: e.target.checked })}
        />
      </label>
      <div className="flex justify-between gap-2 flex-wrap items-center">
        <div className="flex gap-2 items-center">
          <Tv size={16} className={plexEnabled ? "text-amber-300" : "text-slate-500"} />
          <span>{plexEnabled ? d.mediaStatus || "Closed" : "Disabled"}</span>
        </div>
        <button
          className="action text-amber-300"
          disabled={!plexEnabled && !d.open}
          onClick={() => (d.open ? window.aero.closeMedia() : video(hw.notify))}
        >
          {d.open ? "Close Plex" : "Open Plex"}
        </button>
      </div>
      <Selection
        label="Plex player"
        value={c.player || "auto"}
        options={{
          auto: "Automatic • " + (d.htpcAvailable ? "Plex HTPC" : "Plex Web"),
          htpc: "Plex HTPC • TV interface",
          web: "Plex Web • embedded",
        }}
        change={(player) => configure({ player })}
        disabled={d.open}
      />
      <p className="text-xs text-slate-300 leading-5">
        {d.open ? "Close Plex to change players. " : ""}
        {tv || (!d.open && c.player !== "web" && d.htpcAvailable)
          ? "Plex HTPC runs in a separate TV window managed by Aero. Link it on first use. Use the D-pad to navigate, A to select and B to go back with the default layout."
          : d.htpcAvailable
            ? "Plex Web uses your Aero web session."
            : "HTPC not detected. Install Plex HTPC for Windows or run install-plex-htpc.sh on Linux. Plex Web is ready to use."}
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        <Selection
          label="Workout display"
          options={options("workout")}
          value={c.workout || ""}
          change={(k) => display("workout", k)}
        />
        <Selection
          label="Media display"
          options={options("media")}
          value={c.media || ""}
          change={(k) => display("media", k)}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {d.displays.length > 1 && (
          <button
            className="action flex items-center gap-2"
            onClick={() =>
              configure({ workout: actual.media, media: actual.workout })
            }
          >
            <ArrowLeftRight size={14} /> Swap displays
          </button>
        )}
        <button className="action" onClick={() => window.aero.identify()}>
          Identify displays
        </button>
        <button
          className="action"
          onClick={() => window.aero.screen("workout")}
        >
          Workout fullscreen
        </button>
        {d.open && (
          <button
            className="action"
            onClick={() => window.aero.screen("media")}
          >
            Plex fullscreen
          </button>
        )}
      </div>
      {d.displays.length === 1 && (
        <p className="text-xs text-amber-200">
          One display detected. Plex opens on this display. Extend your desktop
          to place Plex on a TV.
        </p>
      )}
      <div className="grid gap-2 text-xs">
        {Object.entries({
          autoOpen: "Open Plex with every workout",
          fullscreen: "Use fullscreen on two displays",
          syncPause: "Pause Plex when the workout pauses",
        }).map(([key, label]) => (
          <label className="flex gap-2 items-center" key={key}>
            <input
              type="checkbox"
              checked={!!c[key]}
              onChange={(e) => configure({ [key]: e.target.checked })}
            />
            {label}
          </label>
        ))}
      </div>
      {d.open && (
        <div className="flex gap-2 flex-wrap">
          {!hw.quick && (
            <button
              className="action inline-flex gap-1 items-center"
              title={"Switch controls • " + c.combo}
              onClick={() => window.aero.toggle()}
            >
              <ArrowLeftRight size={14} />
              {controlLabel(d.mediaFocus)}
            </button>
          )}
          {(tv
            ? [
                "select",
                "back",
                "up",
                "down",
                "left",
                "right",
                "playPause",
                "volumeDown",
                "volumeUp",
              ]
            : ["playPause", "left", "right", "mute"]
          ).map((k) => (
            <button
              className="action"
              key={k}
              onClick={() => window.aero.media(k)}
            >
              {(tv ? htpcCommands : mediaCommands)[k]}
            </button>
          ))}
        </div>
      )}
      {hw.message && (
        <div role="status" className="text-xs text-amber-200">
          {hw.message}
        </div>
      )}
    </Card>
  );
}
const htpcCommands = {
  playPause: "Play / pause",
  select: "Select",
  back: "Back",
  menuMedia: "Menu",
  home: "Home",
  up: "Navigate up",
  down: "Navigate down",
  left: "Navigate left",
  right: "Navigate right",
  previous: "Page / seek back",
  next: "Page / seek forward",
  volumeUp: "Volume +",
  volumeDown: "Volume −",
  subs: "Subtitles",
  audio: "Cycle audio",
  info: "Info",
  stopMedia: "Stop playback",
  pause: "Pause workout",
  settings: "Quick settings",
  switch: "Switch focus",
  "": "Do nothing",
};
const contextInfo = {
  workout: ["Workout", commands],
  htpc: ["Plex HTPC", htpcCommands],
  media: ["Plex Web", mediaCommands],
};
function Shortcut({ title, code, choose, clearable = true }) {
  const [active, record] = useState(false);
  const [error, warn] = useState("");
  useEffect(() => {
    if (!active) return;
    window.aero?.recordShortcut(true);
    const cancel = () => record(false);
    function capture(e) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return cancel();
      if (["Shift", "Control", "Alt", "Meta"].includes(e.key) || e.repeat)
        return;
      try {
        if (e.metaKey) throw Error("Choose a shortcut without the system key.");
        choose(accelerator(e.code, e.ctrlKey, e.altKey, e.shiftKey));
        warn("");
      } catch (err) {
        warn(err.message);
      }
      cancel();
    }
    const timer = setTimeout(cancel, 12000);
    window.addEventListener("keydown", capture, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", capture, true);
      window.removeEventListener("blur", cancel);
      clearTimeout(timer);
      window.aero?.recordShortcut(false);
    };
  }, [active, choose]);
  return (
    <div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={title}
          aria-pressed={active}
          className={
            "action tabular flex-1 min-w-0 break-words " +
            (active
              ? "!bg-emerald-400 !text-slate-950"
              : code
                ? "text-cyan-200"
                : "text-slate-400")
          }
          onClick={() => {
            warn("");
            record(!active);
          }}
          onBlur={() => record(false)}
        >
          {active ? "Press keys…" : keyLabel(code)}
        </button>
        {clearable && (
          <button
            type="button"
            className="p-1 rounded-lg text-slate-400 hover:text-rose-300"
            aria-label={"Clear " + title}
            title="Remove shortcut"
            disabled={!code}
            onClick={() => {
              warn("");
              choose("");
            }}
          >
            <X size={15} />
          </button>
        )}
      </div>
      {error && (
        <div className="text-amber-300 text-xs mt-1" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

export function InputPanel({ hw, compact = false }) {
  const {
    desktop: { config: c },
    configure,
    state: s,
  } = hw;
  const [context, selectContext] = useState("workout");
  const [part, setPart] = useState("Keyboard");
  const [notice, info] = useState("");
  const names = Object.values(s.controllers);
  const cfg = useMemo(() => loadControls(c), [c]);
  const [label, actions] = contextInfo[context];
  const map = context + "Map",
    keys = context + "Keys",
    chord = cfg.padCombo.split("+");
  function changeKey(a, key) {
    const next = bindKey(cfg, context, a, key);
    const cleared = Object.keys(contextInfo).flatMap((ctx) =>
      Object.keys(cfg[ctx + "Keys"])
        .filter(
          (name) =>
            name !== a && cfg[ctx + "Keys"][name] && !next[ctx + "Keys"][name],
        )
        .map((name) => contextInfo[ctx][0] + " • " + contextInfo[ctx][1][name]),
    );
    info(
      cleared.length
        ? "Reassigned " +
            keyLabel(key) +
            ". Now unbound • " +
            cleared.join(", ")
        : "",
    );
    configure(next);
  }
  function selectButton(index, key) {
    const next = [...chord];
    next[index] = key;
    configure({ padCombo: next.join("+") });
  }
  const assignment = (k) => (
    <select
      className="field w-full !text-xs"
      aria-label={label + " " + buttonNames[k] + " action"}
      value={cfg[map][k]}
      onChange={(e) =>
        configure({ [map]: { ...cfg[map], [k]: e.target.value } })
      }
    >
      {Object.entries(actions).map(([a, label]) => (
        <option key={a} value={a}>
          {label}
        </option>
      ))}
    </select>
  );
  const tabs = (name, choices, selected, set) => (
    <div
      role="group"
      aria-label={name}
      className="rounded-xl p-1 flex items-center bg-black/30 border border-white/10 w-fit"
    >
      {Object.entries(choices).map(([k, l]) => (
        <button
          key={k}
          type="button"
          aria-pressed={selected === k}
          onClick={() => {
            info("");
            set(k);
          }}
          className={
            "py-2 px-3 rounded-lg text-xs font-bold " +
            (selected === k
              ? "bg-white/10 text-emerald-300 shadow"
              : "text-slate-400 hover:text-white")
          }
        >
          {l}
        </button>
      ))}
    </div>
  );
  return (
    <Card title="Controller & keyboard" icon={Gamepad2}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={names.length ? "text-emerald-300" : "text-slate-400"}>
          {names.join(" • ") || "No controller detected"}
        </span>
        <span className="text-amber-300">
          {hw.lastKey &&
            "Last • " + (buttonNames[hw.lastKey] || "Switch focus")}
        </span>
      </div>
      {s.inputError && <p className="text-amber-200 text-xs">{s.inputError}</p>}
      {!compact && (
        <p className="text-xs text-slate-300">
          View opens Settings • LB / RB change pages • ↑ / ↓ move • ← / → adjust
          • A selects • B returns to navigation
        </p>
      )}
      <div className="rounded-2xl bg-black/25 p-3.5 border border-white/10 space-y-3">
        <div className="flex gap-2 items-center text-xs font-bold">
          <ArrowLeftRight size={14} className="text-emerald-300" /> Switch
          between workout and Plex
        </div>
        <div className="grid grid-cols-3 gap-2 items-end">
          <div className="text-xs text-slate-300 grid gap-1">
            Keyboard
            <Shortcut
              title="Keyboard focus switch"
              code={cfg.combo}
              choose={(key) => changeKey("switch", key)}
              clearable={false}
            />
          </div>
          {chord.map((k, i) => (
            <Selection
              key={i}
              label={i ? "+ Second button" : "First button"}
              value={k}
              change={(v) => selectButton(i, v)}
              options={Object.fromEntries(
                Object.entries(buttonNames).filter(
                  ([name]) => name !== chord[1 - i],
                ),
              )}
            />
          ))}
        </div>
        <p className="text-slate-400 leading-5 text-xs">
          Press both buttons together. Single presses on these buttons act on
          release. Xbox (D-pad + left joystick), Zwift Ride, and Zwift Play share the layout. The left and right shifter paddles use LB and RB.
        </p>
      </div>
      <div className="flex items-center gap-2 flex-wrap justify-between">
        {tabs(
          "Control destination",
          Object.fromEntries(
            Object.entries(contextInfo).map(([k, v]) => [k, v[0]]),
          ),
          context,
          selectContext,
        )}
        {tabs(
          "Input type",
          { Keyboard: "Keyboard", Controller: "Controller" },
          part,
          setPart,
        )}
      </div>
      {part === "Keyboard" && (
        <p className="text-xs text-slate-300">
          Select a shortcut, then press a key or combination. Esc cancels.
          Assigning a key twice moves it to the new action.
        </p>
      )}
      {notice && (
        <p role="status" className="text-amber-300 text-xs">
          {notice}
        </p>
      )}
      <div
        className={"grid gap-x-5 gap-y-1 " + (compact ? "" : "xl:grid-cols-2")}
      >
        {Object.keys(cfg[part === "Keyboard" ? keys : map]).map((k) => (
          <div
            key={k}
            className="flex items-center gap-2 justify-between border-t border-white/[.07] py-2 text-xs"
          >
            <span className="text-slate-200 font-semibold">
              {part === "Keyboard" ? actions[k] : buttonNames[k]}
            </span>
            <div className="w-[53%] max-w-56">
              {part === "Keyboard" ? (
                <Shortcut
                  title={label + " " + actions[k] + " shortcut"}
                  code={cfg[keys][k]}
                  choose={(key) => changeKey(k, key)}
                />
              ) : (
                assignment(k)
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3 justify-between flex-wrap">
        <span className="text-xs text-slate-400">
          Saved automatically on this computer
        </span>
        <button
          className="action"
          onClick={() => {
            configure(controlDefaults);
            info("Default controls restored.");
          }}
        >
          Reset all controls
        </button>
      </div>
    </Card>
  );
}
export function Diagnostics({ hw }) {
  const enabled = hw.desktop.config.diagnostics !== false;
  const [feedback, setFeedback] = useState("");
  return (
    <Card title="Diagnostics" icon={Activity}>
      <label className="flex gap-2 text-xs">
        <input
          type="checkbox"
          checked={enabled}
          onChange={() => hw.configure({ diagnostics: !enabled })}
        />
        Keep recent troubleshooting events on this computer
      </label>
      <p className="text-xs text-slate-400 leading-5">
        Includes connection events, missing signals, control actions and error
        codes. Excludes personal readings, API keys, Plex titles and coaching
        notes. Share the file yourself if you choose.
      </p>
      <div className="flex gap-2">
        <button
          className="action text-emerald-300"
          onClick={async () => {
            try {
              if (await window.aero.diagnostics("export"))
                setFeedback("Diagnostics exported");
            } catch {
              setFeedback("Export failed");
            }
          }}
        >
          Export diagnostics
        </button>
        <button
          className="action"
          onClick={async () => {
            if (confirm("Clear saved diagnostic events?")) {
              await window.aero.diagnostics("clear");
              setFeedback("Diagnostics cleared");
            }
          }}
        >
          Clear logs
        </button>
      </div>
      {feedback && (
        <div className="text-xs text-slate-300" role="status">
          {feedback}
        </div>
      )}
    </Card>
  );
}
export default function Devices({ hw, profile, openSetup, openControls }) {
  return (
    <div className="grid xl:grid-cols-2 gap-5">
      <SensorPanel hw={hw} imperial={profile.imperial} />
      <div className="space-y-4">
        {!android && <MediaPanel hw={hw} />}
        <button
          className="action flex gap-2 items-center text-emerald-300"
          onClick={openControls}
        >
          <Gamepad2 size={16} />
          {android ? "Controller settings" : "Controller & keyboard settings"}
        </button>
        {!android && <Diagnostics hw={hw} />}
        <button className="action text-cyan-300 flex gap-2" onClick={openSetup}>
          <Settings2 size={16} />
          AI & Intervals.icu settings
        </button>
      </div>
    </div>
  );
}
