// What keeps the Android app from finding sensors, and the button that fixes
// it. mobile/pairing.ts asks the phone.
import React, { useEffect, useRef, useState } from "react";
import { Bluetooth } from "lucide-react";
import { api } from "./services.mjs";

const HELP = {
  ask: [
    "Let Aero find your sensors",
    "Android asks for permission to connect to devices nearby.",
    "Allow Bluetooth",
  ],
  refused: [
    "Aero can't scan yet",
    "It needs the nearby devices permission to reach your trainer and sensors.",
    "Ask again",
  ],
  blocked: [
    "Bluetooth access is turned off",
    "In Aero's settings, open Permissions and allow Nearby devices.",
    "Open settings",
  ],
  off: ["Bluetooth is off", "Turn it on to reach your trainer and sensors.", "Turn on Bluetooth"],
  location: [
    "Location is off",
    "This Android version only finds Bluetooth devices with location on. Aero doesn't use your position.",
    "Open location settings",
  ],
  unsupported: ["No Bluetooth here", "This device can't connect to Bluetooth sensors."],
};
/** Android 11 and older ask for location access instead. */
const LEGACY = {
  ask: [
    HELP.ask[0],
    "This Android version asks for location access to find Bluetooth devices. Aero doesn't use your position.",
    "Allow location",
  ],
  refused: [
    HELP.refused[0],
    "This Android version needs location access to find Bluetooth devices. Aero doesn't use your position.",
    HELP.refused[2],
  ],
  blocked: [
    "Location access is turned off",
    "In Aero's settings, open Permissions and allow Location. Aero doesn't use your position.",
    HELP.blocked[2],
  ],
};

/** Watches the phone while the sensor list is open. Scans as soon as the
 * rider has fixed what was in the way. */
export function usePairing(scan) {
  const [phone, setPhone] = useState({ blocker: "" });
  const [asking, setAsking] = useState(false);
  const fixing = useRef(false);
  const wanted = useRef(false);
  const latest = useRef(scan);
  latest.current = scan;
  async function check(fix) {
    if (fixing.current) return;
    fixing.current = !!fix;
    try {
      const next = await api("bluetooth", { fix });
      if (fixing.current && !fix) return;
      setPhone(next);
      if (next.blocker || !wanted.current) return;
      wanted.current = false;
      latest.current();
    } catch {
      // The next check tries again.
    } finally {
      if (fix) fixing.current = false;
    }
  }
  useEffect(() => {
    const look = () => document.hidden || check();
    look();
    const timer = setInterval(look, 2000);
    return () => clearInterval(timer);
  }, []);
  return {
    ...phone,
    asking,
    async fix() {
      wanted.current = true;
      setAsking(true);
      await check(phone.blocker);
      setAsking(false);
    },
  };
}

function Help({ title, children, label, disabled, onClick }) {
  return (
    <div className="rounded-2xl border border-amber-300/30 bg-amber-300/5 p-4 space-y-3" role="status">
      <h3 className="font-bold">{title}</h3>
      <div className="text-xs text-slate-300 leading-5">{children}</div>
      {label && (
        <button
          className="action !bg-emerald-400 !text-slate-950 font-bold inline-flex gap-2 items-center"
          disabled={disabled}
          onClick={onClick}
        >
          <Bluetooth size={16} /> {label}
        </button>
      )}
    </div>
  );
}

export function PairingHelp({ pairing, busy }) {
  const { blocker, legacy, asking, fix } = pairing;
  const [title, text, label] = (legacy && LEGACY[blocker]) || HELP[blocker];
  return (
    <Help title={title} label={label} disabled={asking || !!busy} onClick={fix}>
      {text}
    </Help>
  );
}

export function NothingFound({ others, scan }) {
  return (
    <Help title={others ? "No other sensors found" : "No sensors found"} label="Scan again" onClick={scan}>
      <ul className="list-disc pl-4">
        <li>Wake them: turn the pedals, put the strap on, press a button.</li>
        <li>Plug the trainer in and stay within a few metres.</li>
        <li>Disconnect them from other apps, your watch or your bike computer.</li>
      </ul>
    </Help>
  );
}
