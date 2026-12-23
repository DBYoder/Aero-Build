// One page of a setup: a question, its fields, and the buttons. The first start, the
// training plan and the space game use it. The phone shows it as a whole screen.
import React, { useEffect, useRef } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { Steps } from "./space/look.jsx";

export function Points({ items }) {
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

/** `view` has a title, a body, a status, and a main and another button. A new
 * `page` starts at the top. */
export default function Setup({ name, head, page, view, onBack }) {
  const content = useRef(null);
  useEffect(() => {
    content.current.scrollTop = 0;
    content.current.focus({ preventScroll: true });
  }, [page]);
  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-label={name}>
      <div className="welcome-card">
        <div className="welcome-head">
          {onBack && (
            <button type="button" className="icon-button" aria-label="Back" onClick={onBack}>
              <ArrowLeft size={22} />
            </button>
          )}
          <span>{head}</span>
        </div>
        <Steps head={head} />
        <div className="welcome-page" ref={content} tabIndex={-1}>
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
