import React, { useState, useEffect, useRef } from "react";
import { android } from "./platform.mjs";
import { api } from "./services.mjs";

// The desktop saves keys with the OS keyring, the Android app with its Keystore.
const saveLabel = android ? "Save on this phone" : "Save to OS vault";
export const here = android ? "this phone" : "this computer";
const initial = { provider: "Local", providers: {}, intervals: "" };
export function useProviders(notify) {
  const [data, update] = useState(initial);
  const [saved, setSaved] = useState(null);
  const [restored, setRestored] = useState(false);
  const edited = useRef(false);
  function set(next) {
    edited.current = true;
    update(next);
  }
  const [result, setResult] = useState("");
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    window.aero
      ?.secrets()
      .then((d) => {
        if (d.providers && !edited.current) {
          update(d);
          setSaved(d);
          setRestored(true);
        }
      })
      .catch(() => notify("Could not unlock saved credentials"));
  }, [notify]);
  const provider = data.provider;
  const settings = data.providers[provider] || {};
  const probe = useRef(null);
  useEffect(() => {
    setTesting(false);
    setResult("");
    return () => {
      probe.current?.abort();
      probe.current = null;
    };
  }, [provider, settings.model, settings.key, settings.endpoint]);
  function patch(value) {
    set({
      ...data,
      providers: { ...data.providers, [provider]: { ...settings, ...value } },
    });
    setResult("");
  }
  async function ask(note, signal) {
    if (provider === "Local") return {};
    if (!["Ollama", "Compatible"].includes(provider) && !settings.key?.trim())
      throw Error("Enter your " + provider + " API key in Settings");
    return await api("coach", { provider, ...settings, note }, signal);
  }
  async function test() {
    probe.current?.abort();
    const req = new AbortController();
    probe.current = req;
    const start = performance.now();
    setTesting(true);
    setResult("");
    try {
      const info = await ask(
        "I have 45 minutes for an endurance ride",
        req.signal,
      );
      if (req !== probe.current) return;
      setResult(
        "Connected • " +
          info.model +
          " • " +
          (info.minutes || "—") +
          " min • " +
          Math.round(performance.now() - start) +
          " ms",
      );
    } catch (e) {
      if (req === probe.current) setResult(e.message);
    } finally {
      if (req === probe.current) {
        probe.current = null;
        setTesting(false);
      }
    }
  }
  async function save(clear) {
    if (clear) {
      set(initial);
      setSaved(null);
      setRestored(false);
    }
    try {
      if (await window.aero.save(clear ? null : data)) {
        if (!clear) setSaved(data);
        notify(
          clear
            ? "Stored keys removed"
            : android
              ? "Keys saved on this phone"
              : "Provider settings saved in the OS vault",
        );
      } else notify("No secure key store available. Using this session only.");
    } catch {
      notify(
        clear
          ? "Keys cleared from this session. Could not remove the saved copy."
          : "Unable to save credentials. Using this session only.",
      );
    }
  }
  /** Save on the phone without a button. `next` also changes the settings. */
  async function keep(next = data) {
    if (next === saved || next === initial) return;
    if (next !== data) set(next);
    try {
      if (await window.aero.save(next)) setSaved(next);
      else notify("Keys last until you close Aero");
    } catch {
      notify("Could not save your keys");
    }
  }
  return {
    data,
    keep,
    restored,
    saved: data === saved,
    set,
    provider,
    settings,
    patch,
    result,
    setResult,
    test,
    testing,
    ask,
    save,
  };
}
export function ProviderPanel({ p, vault, sync, syncing, syncMessage }) {
  const { provider, data, set, patch, settings: s } = p;
  const includeProfile = data.includeProfile !== false;
  return (
    <div className="grid sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-black/35 border border-white/10 text-xs">
      <div className="grid content-start gap-2">
        <label className="grid gap-1">
          Coach provider
          <select
            className="field"
            value={provider}
            onChange={(e) => {
              set({ ...data, provider: e.target.value });
              p.setResult("");
            }}
          >
            {Object.entries({
              Local: "Local matching",
              Gemini: "Google Gemini",
              OpenAI: "OpenAI",
              Anthropic: "Anthropic",
              Ollama: "Ollama • on " + here,
              Compatible: "OpenAI-compatible API",
            }).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {provider !== "Local" && (
          <>
            {provider === "Compatible" && (
              <label className="grid gap-1">
                API base URL
                <input
                  className="field"
                  // The phone's keyboard for addresses. It doesn't capitalize or correct.
                  type={android ? "url" : "text"}
                  value={s.endpoint || ""}
                  onChange={(e) => patch({ endpoint: e.target.value, key: "" })}
                  placeholder="https://your-server/v1"
                />
                {android && (
                  <span className="text-slate-400">
                    Use https. Plain http works only for a server on this phone.
                  </span>
                )}
              </label>
            )}
            {provider !== "Ollama" && (
              <label className="grid gap-1">
                {provider} API key
                <input
                  className="field"
                  autoComplete="off"
                  type="password"
                  value={s.key || ""}
                  onChange={(e) => patch({ key: e.target.value })}
                />
              </label>
            )}
            <label className="grid gap-1">
              Model ID
              <input
                className="field"
                autoCapitalize="none"
                value={s.model || ""}
                onChange={(e) => patch({ model: e.target.value })}
                placeholder={
                  provider === "Gemini"
                    ? "Auto-select available Flash model"
                    : "Enter a model from your account"
                }
              />
            </label>
            <button
              className="action text-emerald-300"
              disabled={p.testing}
              onClick={p.test}
            >
              {p.testing ? "Testing…" : "Test connection"}
            </button>
            {p.result && (
              <p role="status" className="text-amber-200">
                {p.result}
              </p>
            )}
          </>
        )}
        <p className="text-slate-400 leading-5">
          {provider === "Local"
            ? `Your note stays on ${here}.`
            : provider === "Ollama"
              ? `Requires a running Ollama server and an installed model${android ? " on this phone" : ""}.`
              : "Ask Coach sends your note to the selected provider. Test sends a 45-minute sample request."}{" "}
          Workout matching stays local.
        </p>
      </div>
      <div className="grid content-start gap-2">
        <label className="grid gap-1">
          Intervals.icu API key
          <input
            className="field"
            type="password"
            autoComplete="off"
            placeholder="Personal API key"
            value={data.intervals}
            onChange={(e) => set({ ...data, intervals: e.target.value })}
          />
        </label>
        {vault && !p.saved && data.intervals?.trim() && (
          <p className="text-amber-200">Session only until you select {saveLabel} below.</p>
        )}
        <label className="flex gap-2 items-center">
          <input
            type="checkbox"
            checked={includeProfile}
            disabled={syncing}
            onChange={(e) => set({ ...data, includeProfile: e.target.checked })}
          />
          Update athlete profile and suggest FTP
        </label>
        <button
          className="action text-cyan-300"
          onClick={() => sync(includeProfile)}
          disabled={syncing || !data.intervals?.trim()}
        >
          {syncing ? "Refreshing…" : "Refresh Intervals.icu"}
        </button>
        {syncMessage && (
          <p role="status" className="text-cyan-200">
            {syncMessage}
          </p>
        )}
        <p className="leading-5 text-slate-400">
          Refresh imports today's wellness and the past 90 days of activity
          summaries. Profile updates use your name, weight, max HR and resting HR. You can choose the suggested cycling FTP in Athlete Profile. Missing values stay unchanged.
        </p>
      </div>
      <div className="sm:col-span-2 flex items-center gap-2 flex-wrap border-t border-white/10 pt-3">
        {vault && (
          <button
            className="action text-emerald-300"
            onClick={() => p.save(false)}
          >
            {saveLabel}
          </button>
        )}
        <button className="action" onClick={() => p.save(true)}>
          Forget keys
        </button>
        <span className="text-slate-400">
          {vault
            ? p.saved ? "Saved on this device. Intervals.icu refreshes when Aero opens." : "Save to remember keys across updates and refresh Intervals.icu on startup."
            : "Unlock your system keyring and restart Aero to remember keys. Session only."}
        </span>
      </div>
    </div>
  );
}
