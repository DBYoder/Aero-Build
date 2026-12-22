// Asks how the rider feels before a workout opens. One tap is enough. Tired
// riders get easier ways to ride, and the answer is saved with the ride.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, BatteryLow, Frown, Meh, RefreshCw, Smile, X } from "lucide-react";
import { Sheet } from "./AndroidShell";
import { useBack } from "./back.mjs";
import { Row } from "./Menu.jsx";
import { haptic, android } from "./platform.mjs";
import { coaches } from "./Providers";
import { coachQuery, isTest, libraryId } from "./search.mjs";

const answers = [
  ["great", "Great", Smile],
  ["okay", "Okay", Meh],
  ["tired", "Tired", Frown],
  ["exhausted", "Exhausted", BatteryLow],
];
/** Percent of the planned power. */
const lighter = { tired: 90, exhausted: 80 };
const label = "How do you feel?";

function Frame({ onClose, children }) {
  const panel = useRef(null);
  useBack(!android, onClose);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    const key = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  if (android)
    return (
      <Sheet label={label} onClose={onClose}>
        {children}
      </Sheet>
    );
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="modal fixed inset-0 overflow-y-auto z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div ref={panel} tabIndex={-1} className="glass-2 rounded-3xl max-w-md w-full p-6 grid gap-3 outline-none">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold">{label}</h2>
          <button type="button" className="action" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const facts = (w) => `${w.durationMin} min • ${w.tss} TSS`;

/** `coach` is the connected AI provider, or nothing. `suggest` finds a workout
 * for a query, and `onStart` gets the feeling and what changes in the session. */
export default function StartSurvey({ session, coach, suggest, onStart, onClose }) {
  const { workout } = session;
  const [feeling, setFeeling] = useState("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState("");
  const [idea, setIdea] = useState(null);
  const question = useRef(null);
  const end = useRef(null);
  useEffect(() => () => question.current?.abort(), []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [status, idea]);
  const test = workout.isRampTest || isTest(workout);
  const easier = useMemo(() => {
    const found = feeling && suggest(coachQuery(`tired, up to ${workout.durationMin} min`));
    return found && found.id !== libraryId(workout.id) && found.tss < workout.tss ? found : null;
  }, [feeling]);

  function choose(id) {
    haptic();
    // A recovery ride is easy enough.
    if (!lighter[id] || workout.zone === 1) return onStart(id);
    setFeeling(id);
  }
  async function ask() {
    const text = note.trim();
    if (!text) return;
    question.current?.abort();
    const request = new AbortController();
    question.current = request;
    setIdea(null);
    setStatus("Asking " + coaches[coach.provider] + "…");
    let query = coachQuery(text);
    let answer = "";
    try {
      query = coachQuery(text, await coach.ask(text, request.signal));
    } catch (e) {
      answer = e.message.replace(/^Coach • /, "");
    }
    if (request.signal.aborted) return;
    question.current = null;
    const found = suggest(query);
    setIdea(found && found.id !== libraryId(workout.id) ? { workout: found, tired: query.tired } : null);
    setStatus(answer || (!found ? "No workout fits that." : found.id === libraryId(workout.id) ? "This workout fits." : ""));
  }

  const scaled = Math.round(((session.scale || 100) * (lighter[feeling] || 100)) / 100);
  return (
    <Frame onClose={onClose}>
      <p className="menu-note">
        {workout.name} • {workout.durationMin} min
      </p>
      <div className="feelings" role="group" aria-label={label}>
        {answers.map(([id, name, Icon]) => (
          <button key={id} type="button" aria-pressed={feeling === id} onClick={() => choose(id)}>
            <Icon size={28} />
            {name}
          </button>
        ))}
      </div>
      {feeling && (
        <div className="menu-rows">
          {!test && <Row label={`Ride at ${scaled}%`} note="Same workout, less power" onClick={() => onStart(feeling, { scale: scaled })} />}
          {easier && (
            <Row label={easier.name} note={"Easier • " + facts(easier)} onClick={() => onStart(feeling, { workout: easier, scale: 100 })} />
          )}
          <Row
            label={test ? "Do the test anyway" : "Ride as planned"}
            note={test ? "Results are best when you’re fresh" : ""}
            onClick={() => onStart(feeling)}
          />
        </div>
      )}
      {coach && (
        <div className="menu-rows" ref={end}>
          <form
            className="ask"
            onSubmit={(e) => {
              e.preventDefault();
              // Closes the on-screen keyboard, which would cover the answer.
              document.activeElement?.blur();
              ask();
            }}
          >
            <input
              value={note}
              aria-label="Tell your coach"
              maxLength={800}
              enterKeyHint="send"
              placeholder="Or tell your coach…"
              onChange={(e) => setNote(e.target.value)}
            />
            <button className="round-button" aria-label="Ask" disabled={!note.trim()}>
              {status.startsWith("Asking") ? <RefreshCw size={20} className="animate-spin" /> : <ArrowUp size={20} />}
            </button>
          </form>
          {status && (
            <p role="status" className="menu-status">
              {status}
            </p>
          )}
          {idea && (
            <Row
              label={idea.workout.name}
              note={"Suggested • " + facts(idea.workout)}
              onClick={() => onStart(feeling || (idea.tired ? "tired" : ""), { workout: idea.workout, scale: 100 })}
            />
          )}
        </div>
      )}
      {!feeling && (
        <button type="button" className="quiet-button" onClick={() => onStart("")}>
          Skip
        </button>
      )}
    </Frame>
  );
}

const felt = Object.fromEntries(answers.map(([id, name]) => [id, "Felt " + name.toLowerCase()]));
/** For the ride history. Empty when the rider skipped the question. */
export const feltText = (log) => felt[log.feeling] || "";
