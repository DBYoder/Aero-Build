import React, { useState, useEffect, useRef } from "react";
import { android } from "./platform.mjs";
import { api } from "./services.mjs";
import { keyPages } from "./shared/keys.ts";

const saveLabel = "Save to OS vault";
/** "Local" means that no provider is set up. */
const initial = { provider: "Local", providers: {}, intervals: "" };
export const coaches = {
  Gemini: "Google Gemini",
  OpenAI: "OpenAI",
  Anthropic: "Anthropic",
  Compatible: "Other server",
  Ollama: "Ollama",
};
const sign = (provider, s = {}) => JSON.stringify([provider, s.model, s.key, s.endpoint]);
/** A light model is enough to read a sentence, and it answers fast. */
const light = /(^|[^a-z])(haiku|mini|nano|flash|small|lite)([^a-z]|$)/i;
const filled = (s, ...names) => names.every((name) => s[name]?.trim());
export function useProviders(notify) {
  const [data, update] = useState(initial);
  const [saved, setSaved] = useState(null);
  const [restored, setRestored] = useState(false);
  const edited = useRef(false);
  /** The last test, or the last list of models, and the settings it belongs to. */
  const [outcome, setOutcome] = useState({});
  const [listed, setListed] = useState({});
  const [testing, setTesting] = useState(false);
  const probe = useRef(null);
  function set(next) {
    edited.current = true;
    if (sign(next.provider, next.providers[next.provider]) !== sign(provider, settings)) {
      probe.current?.abort();
      probe.current = null;
      setTesting(false);
    }
    update(next);
  }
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
  const ready = {
    Local: false,
    Gemini: filled(settings, "key"),
    Ollama: filled(settings, "model"),
    Compatible: filled(settings, "endpoint", "model"),
  }[provider] ?? filled(settings, "key", "model");
  /** The key and server, whatever the model. */
  const door = sign(provider, { ...settings, model: "" });
  const tested = outcome.of === sign(provider, settings) ? outcome : {};
  useEffect(
    () => () => {
      probe.current?.abort();
      probe.current = null;
    },
    [],
  );
  function patch(value) {
    set({
      ...data,
      providers: { ...data.providers, [provider]: { ...settings, ...value } },
    });
  }
  async function ask(note, signal, using = settings) {
    if (provider === "Local") return {};
    if (!["Ollama", "Compatible"].includes(provider) && !settings.key?.trim())
      throw Error("Enter your " + provider + " API key");
    return await api("coach", { provider, ...using, note }, signal);
  }
  /** Without a model it finds one first. Gemini picks its own for every key. */
  async function findModel(signal) {
    const { models } = await api("coach", { provider, ...settings, list: true }, signal);
    if (signal.aborted) return settings;
    const using = { ...settings, model: models.find((name) => light.test(name)) ?? models[0] };
    setListed({ of: door, names: models });
    edited.current = true;
    update((old) => ({ ...old, providers: { ...old.providers, [provider]: using } }));
    return using;
  }
  async function test() {
    probe.current?.abort();
    const req = new AbortController();
    probe.current = req;
    const start = performance.now();
    setTesting(true);
    setOutcome({});
    let using = settings;
    const finish = (text, model) => {
      if (req === probe.current) setOutcome({ of: sign(provider, using), door, text, model });
    };
    try {
      if (provider !== "Gemini" && !settings.model?.trim()) using = await findModel(req.signal);
      if (req !== probe.current) return;
      const info = await ask(
        "I have 45 minutes for an endurance ride",
        req.signal,
        using,
      );
      finish(
        "Connected • " +
          info.model +
          " • " +
          (info.minutes || "—") +
          " min • " +
          Math.round(performance.now() - start) +
          " ms",
        info.model,
      );
    } catch (e) {
      finish(e.message.replace(/^Coach • /, ""));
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
  /** Save without a button. `next` also changes the settings. */
  async function keep(next = data) {
    if (next === saved || next === initial) return;
    if (next !== data) set(next);
    try {
      if (await window.aero.save(next)) setSaved(next);
      else if (next.intervals || Object.values(next.providers).some((s) => s.key))
        notify("Keys last until you close Aero");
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
    ready,
    door,
    models: listed.of === door ? listed.names : [],
    result: tested.text || "",
    /** This key and server answered a test. The rider may choose another model. */
    works: outcome.door === door && !!outcome.model,
    test,
    testing,
    ask,
    save,
  };
}
/** Opens the page where the rider creates a key. */
export function KeyButton({ name }) {
  return keyPages[name] ? (
    <button type="button" className="action" onClick={() => window.aero?.openKeyPage(name).catch(() => {})}>
      Get a key
    </button>
  ) : null;
}
/** The desktop's panel. `ai` and `intervals` say which connections are on. */
export function ProviderPanel({ p, vault, sync, syncing, syncMessage, ai, intervals }) {
  const { provider, data, set, patch, settings: s } = p;
  const includeProfile = data.includeProfile !== false;
  return (
    <div className="grid sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-black/35 border border-white/10 text-xs">
      {ai && <div className="grid content-start gap-2">
        <label className="grid gap-1">
          Coach provider
          <select
            className="field"
            value={provider}
            onChange={(e) => set({ ...data, provider: e.target.value })}
          >
            {Object.entries({
              Local: "Not set up",
              Gemini: "Google Gemini",
              OpenAI: "OpenAI",
              Anthropic: "Anthropic",
              Ollama: "Ollama • on this computer",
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
                  value={s.endpoint || ""}
                  onChange={(e) => patch({ endpoint: e.target.value, key: "" })}
                  placeholder="https://your-server/v1"
                />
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
            <KeyButton name={provider} />
            <label className="grid gap-1">
              Model ID
              <input
                className="field"
                list="coach-models"
                value={s.model || ""}
                onChange={(e) => patch({ model: e.target.value })}
                placeholder="Automatic"
              />
              <datalist id="coach-models">
                {p.models.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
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
            ? "Before a ride, tell the coach how you feel in your own words."
            : provider === "Ollama"
              ? "Requires a running Ollama server and an installed model."
              : "Your note before a ride goes to the selected provider. Test sends a 45-minute sample request."}{" "}
          Workout matching stays local.
        </p>
      </div>}
      {intervals && <div className="grid content-start gap-2">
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
        <KeyButton name="Intervals" />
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
      </div>}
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
            ? p.saved ? "Saved on this device." : "Save to remember keys across updates."
            : "Unlock your system keyring and restart Aero to remember keys. Session only."}
        </span>
      </div>
    </div>
  );
}
