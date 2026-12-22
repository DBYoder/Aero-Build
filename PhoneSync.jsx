// Sync between the phone and the computer: the desktop's panel, and the sheet on
// Android. Each build drops the other one.
import React, { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { Sheet } from "./AndroidShell";
import { Row, TextField } from "./Menu.jsx";
import { haptic } from "./platform.mjs";
import { api } from "./services.mjs";

const count = (n, one) => n + " " + one + (n === 1 ? "" : "s");
const when = (last) =>
  last
    ? new Date(last).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
    : "Not yet";

export function PhonePanel() {
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(body) {
    setBusy(true);
    setError("");
    try {
      setState(await api("sync", body));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    send();
  }, []);
  // The code runs out, or a phone uses it.
  const waiting = !!state?.code;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => api("sync").then(setState).catch(() => {}), 1000);
    return () => clearInterval(timer);
  }, [waiting]);
  const problem = error || state?.error;
  return (
    <section className="glass-1 p-5 rounded-3xl space-y-3 text-sm">
      <h2 className="flex items-center gap-2 font-bold">
        <Smartphone size={18} className="text-emerald-300" />
        Phone sync
      </h2>
      <label className="flex items-center justify-between gap-3">
        <span>
          Sync with Aero on Android
          <span className="block text-xs text-slate-400">
            Rides and imported workouts, over your home network
          </span>
        </span>
        <input
          type="checkbox"
          checked={!!state?.on}
          disabled={!state || busy}
          onChange={(e) => send({ action: e.target.checked ? "on" : "off" })}
        />
      </label>
      {problem && (
        <p role="alert" className="text-amber-300">
          {problem}
        </p>
      )}
      {state?.on && (
        <>
          {state.phones.map((phone) => (
            <div key={phone.id} className="flex items-center justify-between gap-3">
              <span>
                {phone.name}
                <span className="block text-xs text-slate-400">Last sync: {when(phone.last)}</span>
              </span>
              <button
                className="action"
                disabled={busy}
                onClick={() => send({ action: "forget", id: phone.id })}
              >
                Remove
              </button>
            </div>
          ))}
          {waiting ? (
            <div role="group" aria-label="Pair a phone" className="space-y-2">
              <p>On your phone, open Settings, then Computer. Enter:</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 items-baseline">
                <dt className="text-slate-400">Address</dt>
                <dd className="tabular font-bold select-text">
                  {state.addresses.join(" or ") || "Connect this computer to your network"}
                </dd>
                <dt className="text-slate-400">Code</dt>
                <dd className="tabular font-bold text-xl select-text">{state.code}</dd>
              </dl>
              <p className="text-xs text-slate-400">
                Works once, for {Math.ceil(state.seconds / 60)} min. If the phone can’t connect, allow
                port 18733 in this computer’s firewall.
              </p>
            </div>
          ) : (
            <button className="action" disabled={busy} onClick={() => send({ action: "code" })}>
              Pair a phone
            </button>
          )}
        </>
      )}
    </section>
  );
}

const summary = ({ received, sent, workouts, skipped }) =>
  [
    received && `${count(received, "ride")} received`,
    sent && `${count(sent, "ride")} sent`,
    workouts && `${count(workouts, "workout")} updated`,
    skipped && `${count(skipped, "ride")} couldn’t be copied`,
  ]
    .filter(Boolean)
    .join(", ") || "Up to date";

/** onSynced loads the rides and workouts again. */
export function ComputerSheet({ onSynced, onClose }) {
  const { sync } = window.aero;
  const [computer, setComputer] = useState(sync.status);
  const [address, setAddress] = useState(computer?.host || "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [abort] = useState(() => new AbortController());
  // Closing the sheet stops a sync. The next one goes on from there.
  useEffect(() => () => abort.abort(), [abort]);

  async function run(label, work) {
    setBusy(label);
    setMessage("");
    try {
      setMessage((await work()) || "");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setComputer(sync.status());
      setBusy("");
    }
  }
  async function syncNow() {
    try {
      const result = await sync.run({
        signal: abort.signal,
        onProgress: (done, total) => total && setBusy(`Ride ${done} of ${total}`),
      });
      haptic("confirm");
      return summary(result);
    } finally {
      onSynced();
    }
  }
  const start = () =>
    run(computer ? "Syncing…" : "Pairing…", async () => {
      if (!computer) {
        setComputer(await sync.pair(address, code));
        setCode("");
      } else if (address.trim() !== computer.host) sync.move(address);
      return syncNow();
    });

  return (
    <Sheet
      label={computer?.name || "Sync with computer"}
      onClose={onClose}
      footer={
        <button disabled={!!busy || !address.trim() || (!computer && !code.trim())} onClick={start}>
          {busy || (computer ? "Sync now" : "Pair")}
        </button>
      }
    >
      {!computer && (
        <p className="menu-status">On your computer, open Aero’s settings and turn on Phone sync.</p>
      )}
      <div className="menu-rows">
        <TextField label="Address" placeholder="192.168.1.20" value={address} onChange={setAddress} />
        {computer ? (
          <>
            <Row label="Last sync" value={when(computer.last)} />
            <Row
              label="Disconnect"
              note="Rides stay on both"
              tone="danger"
              disabled={!!busy}
              onClick={() => run("Disconnecting…", () => sync.leave())}
            />
          </>
        ) : (
          <TextField label="Code" placeholder="XXXX-XXXX-XXXX" value={code} onChange={setCode} />
        )}
      </div>
      {message && (
        <p role="status" className="menu-status">
          {message}
        </p>
      )}
    </Sheet>
  );
}
