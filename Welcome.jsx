// The setup on first start: which connections to use, and how to make them.
// What the rider turns off here stays out of every screen. Settings can change it.
import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { useBack } from "./back.mjs";
import { CoachFields, coachPrivacy, IntervalsFields } from "./Connections.jsx";
import { Row } from "./Menu.jsx";
import { coaches } from "./Providers";

function Points({ items }) {
  return (
    <ul className="welcome-points">
      {items.map((text) => (
        <li key={text}>
          <Check size={20} /> {text}
        </li>
      ))}
    </ul>
  );
}

export default function Welcome({ p, profile, setProfile, connect, syncing, importedFtp, workouts, adding, onDone }) {
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(false);
  const [linked, setLinked] = useState(""); // The key that works.
  const [known, setKnown] = useState(""); // The coach that a rider had before.
  const [problem, setProblem] = useState("");
  const page = useRef(null);
  const key = p.data.intervals?.trim();
  const icu = !!key && linked === key;
  const coach = p.works || (p.ready && known === p.door);

  // A rider who updates Aero may have both already.
  useEffect(() => {
    if (!p.restored) return;
    setLinked(key || "");
    if (p.ready) setKnown(p.door);
  }, [p.restored]);
  useEffect(() => {
    page.current.scrollTop = 0;
    page.current.focus({ preventScroll: true });
  }, [step, open]);
  /** `data` replaces the settings that are saved. */
  function go(next, data) {
    p.keep(data);
    setProblem("");
    setOpen(false);
    setStep(next);
  }
  function back() {
    if (open) setOpen(false);
    else go(step - 1);
  }
  useBack(step > 0 || open, back);
  function use(name, on) {
    setProfile((old) => ({ ...old, [name]: on }));
    if (on) setOpen(true);
    else go(step + 1);
  }
  async function link() {
    setProblem("");
    const error = await connect();
    if (!error) p.keep();
    setLinked(error ? "" : key);
    setProblem(error);
  }

  const next = { label: "Continue", run: () => go(step + 1) };
  // What doesn't work yet must not look connected afterwards.
  const later = (data) => ({ label: "Later", run: () => go(step + 1, { ...p.data, ...data }) });
  const off = (name) => ({ label: "Turn off", run: () => use(name, false) });
  const view = [
    icu
      ? {
          title: "Intervals.icu is connected",
          body: importedFtp && importedFtp !== profile.ftp && (
            <div className="menu-rows">
              <Row label={`Your FTP there is ${importedFtp} W`} note={`Aero uses ${profile.ftp} W`}>
                <button
                  type="button"
                  className="menu-action"
                  onClick={() => setProfile((old) => ({ ...old, ftp: importedFtp, saved: true }))}
                >
                  Use it
                </button>
              </Row>
            </div>
          ),
          main: next,
          other: off("useIntervals"),
        }
      : open
        ? {
            title: "Connect Intervals.icu",
            body: (
              <div className="menu-rows">
                <IntervalsFields p={p} />
              </div>
            ),
            status: problem,
            main: { label: syncing ? "Connecting…" : "Connect", run: link, disabled: !key || syncing },
            other: later({ intervals: "" }),
          }
        : {
            title: "Do you use Intervals.icu?",
            body: <Points items={["Your fitness, sleep and HRV in Aero", "Your rides uploaded when you finish"]} />,
            main: { label: "Connect it", run: () => use("useIntervals", true) },
            other: { label: "No thanks", run: () => use("useIntervals", false) },
          },
    coach
      ? {
          title: "Your AI coach is ready",
          body: (
            <div className="menu-rows">
              <CoachFields p={p} />
            </div>
          ),
          status: coachPrivacy(p),
          main: next,
          other: off("useAi"),
        }
      : open
        ? {
            title: "Set up your AI coach",
            body: (
              <div className="menu-rows">
                <CoachFields p={p} brief />
              </div>
            ),
            status: p.result || coachPrivacy(p),
            main: {
              label: p.testing ? "Connecting…" : "Connect",
              run: p.test,
              disabled: p.testing || p.provider === "Local",
            },
            other: later({ provider: "Local" }),
          }
        : {
            title: "Want an AI coach?",
            body: (
              <Points
                items={[
                  "Say how you feel in your own words before a ride",
                  "Get a workout that fits",
                  "Works with your own key, from Google, OpenAI or Anthropic",
                ]}
              />
            ),
            main: { label: "Set it up", run: () => use("useAi", true) },
            other: { label: "No thanks", run: () => use("useAi", false) },
          },
    {
      title: "You’re all set",
      body: (
        <div className="menu-rows">
          <Row label="Intervals.icu" value={profile.useIntervals === false ? "Off" : icu ? "Connected" : "Not connected"} />
          <Row label="AI coach" value={profile.useAi === false ? "Off" : coach ? coaches[p.provider] : "Not set up"} />
          <Row label="Workouts" value={adding ? "Adding…" : workouts.toLocaleString()} />
        </div>
      ),
      status: "You can change this in Settings.",
      main: { label: "Let’s ride", run: onDone },
    },
  ][step];

  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-label="Set up Aero">
      <div className="welcome-card">
        <div className="welcome-head">
          {(step > 0 || open) && (
            <button type="button" className="icon-button" aria-label="Back" onClick={back}>
              <ArrowLeft size={22} />
            </button>
          )}
          <span>{step === 0 && !open ? "Welcome to Aero" : `Step ${step + 1} of 3`}</span>
        </div>
        <div className="welcome-page" ref={page} tabIndex={-1}>
          <h2>{view.title}</h2>
          {view.body}
        </div>
        <div className="welcome-foot">
          {/* Beside the button, so that an answer is always in view. */}
          {view.status && (
            <p role="status" className="menu-status">
              {view.status}
            </p>
          )}
          <button type="button" className="big-button" disabled={view.main.disabled} onClick={view.main.run}>
            {view.main.label}
          </button>
          {view.other && (
            <button type="button" className="quiet-button" onClick={view.other.run}>
              {view.other.label}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
