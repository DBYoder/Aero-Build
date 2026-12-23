import { flushSync } from "react-dom";
import { useEffect, useLayoutEffect, useRef } from "react";

const visible = (el) =>
  el.getClientRects().length && getComputedStyle(el).visibility === "visible";

function controls(root) {
  return [
    ...root.querySelectorAll(
      "button:enabled, select:enabled, input:enabled:not([type=hidden]), summary",
    ),
  ].filter(visible);
}

function adjust(el, direction) {
  if (el instanceof HTMLSelectElement) {
    const options = [...el.options].filter(
      (option) => !option.matches(":disabled"),
    );
    if (!options.length) return;
    const i = options.indexOf(el.selectedOptions[0]);
    el.selectedIndex =
      options[(i + direction + options.length) % options.length].index;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  // Native stepping respects min, max and fractional steps. Sensor fields
  // commit on blur, just as they do when the rider uses the keyboard.
  if (direction > 0) el.stepUp();
  else el.stepDown();
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function usePadNavigation(enabled, { dialog, onBack }) {
  const last = useRef(null);
  const back = useRef(onBack);
  back.current = onBack;

  // A route update briefly disables the active select. Restore its position
  // once the service responds, unless the user has moved on.
  useLayoutEffect(() => {
    const el = last.current;
    if (
      enabled &&
      el?.isConnected &&
      el.matches(":enabled") &&
      document.activeElement === document.body &&
      visible(el)
    )
      el.focus();
  });

  useEffect(() => {
    if (!enabled || !window.aero) return;
    function reset() {
      last.current = null;
      delete document.body.dataset.pad;
    }
    function focus(el) {
      if (!el) return;
      document.body.dataset.pad = "";
      last.current = el;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    function enter(page) {
      if (!page) return;
      focus(page);
      // Commit the new page before locating its controls, even on a throttled display.
      flushSync(() => page.click());
      const content = (dialog?.current || document).querySelector(
        "[data-pad-content]",
      );
      if (content) focus(controls(content)[0]);
    }
    const off = window.aero.listen(({ type, key, quick }) => {
      if (type !== "navigate" || quick !== !!dialog) return;
      const page =
        dialog?.current ||
        document.querySelector('[aria-modal="true"]') ||
        document;
      // An open menu keeps the controls until it closes.
      const root = page.querySelector("[data-pad-root]") || page;
      const list = controls(root);
      const pages = list.filter((el) => el.hasAttribute("data-pad-page"));
      const active = pages.find((el) => el.hasAttribute("aria-current"));
      const el = document.activeElement;
      const i = list.indexOf(el);
      if (key === "b" || key === "back") {
        if (back.current) {
          el.blur();
          // false: nothing was open.
          if (back.current() !== false) return;
        }
        if (key === "back" && pages.length) {
          enter(pages.find((p) => p.dataset.padPage === "settings"));
        } else focus(active || list[0]);
        return;
      }
      if ((key === "lb" || key === "rb") && pages.length) {
        const next = pages.indexOf(active) + (key === "lb" ? -1 : 1);
        enter(pages[(next + pages.length) % pages.length]);
        return;
      }
      if (!["up", "down", "left", "right", "a"].includes(key)) return;
      if (i === -1) {
        focus(active || list[0]);
        return;
      }
      if (
        pages.includes(el) &&
        (key === "a" || key === (quick ? "down" : "right"))
      ) {
        enter(el);
        return;
      }
      const step = key === "left" || key === "up" ? -1 : 1;
      const horizontal = key === "left" || key === "right";
      if (
        ((horizontal || key === "a") && el.matches("select")) ||
        (horizontal &&
          el.matches("input[type=number],input[type=range],input[type=date]"))
      ) {
        focus(el);
        adjust(el, step);
      } else if (
        key === "a" &&
        el.matches("button, summary, input[type=checkbox]")
      ) {
        focus(el);
        el.click();
      } else {
        focus(list[(i + step + list.length) % list.length]);
      }
    });
    window.addEventListener("pointerdown", reset, true);
    window.addEventListener("keydown", reset, true);
    return () => {
      off();
      reset();
      window.removeEventListener("pointerdown", reset, true);
      window.removeEventListener("keydown", reset, true);
    };
  }, [enabled, dialog]);
}
