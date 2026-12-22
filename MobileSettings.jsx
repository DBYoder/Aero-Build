// The Settings screen of the Android app, and the sheets for its accounts.
import React, { useState } from "react";
import { Sheet } from "./AndroidShell";
import { BackupSection } from "./Files.jsx";
import { Choice, Group, Row, Switch, TextField } from "./Menu.jsx";
import { ComputerSheet } from "./PhoneSync.jsx";
import { RideOptions } from "./RideOptions";

const coaches = {
  Local: "This phone",
  Gemini: "Google Gemini",
  OpenAI: "OpenAI",
  Anthropic: "Anthropic",
  Compatible: "Other server",
  Ollama: "Ollama",
};

/** The key is kept as it is typed, and saved when the sheet closes. */
export function IntervalsSheet({ p, sync, syncing, syncMessage, onClose }) {
  const { data } = p;
  const includeProfile = data.includeProfile !== false;
  const key = data.intervals?.trim();
  const connected = key && p.saved;
  return (
    <Sheet
      label="Intervals.icu"
      onClose={() => {
        p.keep();
        onClose();
      }}
      footer={
        <button
          disabled={!key || syncing}
          onClick={async () => {
            await p.keep();
            sync(includeProfile);
          }}
        >
          {syncing ? "Importing…" : connected ? "Import now" : "Connect"}
        </button>
      }
    >
      <div className="menu-rows">
        <TextField
          label="API key"
          type="password"
          note="From intervals.icu, under Settings"
          value={data.intervals}
          onChange={(intervals) => p.set({ ...data, intervals })}
        />
        <Switch
          label="Update my profile"
          note="Name, weight and heart rate"
          checked={includeProfile}
          disabled={syncing}
          onChange={(on) => p.set({ ...data, includeProfile: on })}
        />
        {key && (
          <Row label="Disconnect" tone="danger" onClick={() => p.keep({ ...data, intervals: "" })} />
        )}
      </div>
      {syncMessage && (
        <p role="status" className="menu-status">
          {syncMessage}
        </p>
      )}
    </Sheet>
  );
}

export function CoachSheet({ p, onClose }) {
  const { provider, data, patch, settings } = p;
  const remote = provider !== "Local";
  return (
    <Sheet
      label="AI coach"
      onClose={() => {
        p.keep();
        onClose();
      }}
      footer={
        remote && (
          <button disabled={p.testing} onClick={p.test}>
            {p.testing ? "Testing…" : "Test"}
          </button>
        )
      }
    >
      <div className="menu-rows">
        <Choice
          label="Coach"
          value={provider}
          options={Object.entries(coaches)}
          onChange={(value) => {
            p.set({ ...data, provider: value });
            p.setResult("");
          }}
        />
        {provider === "Compatible" && (
          <TextField
            label="Server"
            type="url"
            placeholder="https://your-server/v1"
            value={settings.endpoint}
            onChange={(endpoint) => patch({ endpoint, key: "" })}
          />
        )}
        {remote && provider !== "Ollama" && (
          <TextField label="API key" type="password" value={settings.key} onChange={(key) => patch({ key })} />
        )}
        {remote && (
          <TextField
            label="Model"
            placeholder={provider === "Gemini" ? "Automatic" : "Model name"}
            value={settings.model}
            onChange={(model) => patch({ model })}
          />
        )}
        {remote && settings.key && (
          <Row
            label="Remove key"
            tone="danger"
            onClick={() =>
              p.keep({
                ...data,
                provider: "Local",
                providers: { ...data.providers, [provider]: { ...settings, key: "" } },
              })
            }
          />
        )}
      </div>
      <p role="status" className="menu-status">
        {p.result ||
          (!remote || provider === "Ollama"
            ? "Your check-ins stay on this phone."
            : `Sends your check-ins to ${provider === "Compatible" ? "your server" : coaches[provider]}.`)}
      </p>
    </Sheet>
  );
}

export default function MobileSettings({
  profile,
  setProfile,
  route,
  provider,
  onAccount,
  version,
  onRestore,
  onSynced,
  notify,
}) {
  const connected = !!provider.data.intervals?.trim();
  const [syncOpen, setSyncOpen] = useState(false);
  return (
    <div className="menus">
      <Group title="Riding">
        <RideOptions profile={profile} setProfile={setProfile} route={route} />
      </Group>
      <Group title="Accounts">
        <Row
          label="Intervals.icu"
          value={connected ? "Connected" : "Connect"}
          onClick={() => onAccount("intervals")}
        />
        {connected && (
          <Switch
            label="Upload rides"
            note="After each ride"
            checked={profile.autoUploadIntervals !== false}
            onChange={(on) => setProfile((prev) => ({ ...prev, autoUploadIntervals: on }))}
          />
        )}
        <Row label="AI coach" value={coaches[provider.provider]} onClick={() => onAccount("coach")} />
        <Row
          label="Computer"
          value={window.aero.sync.status()?.name || "Connect"}
          onClick={() => setSyncOpen(true)}
        />
      </Group>
      <BackupSection notify={notify} onRestore={onRestore} />
      <Group title="About">
        <Row label="Version" value={version} />
      </Group>
      {syncOpen && <ComputerSheet onSynced={onSynced} onClose={() => setSyncOpen(false)} />}
    </div>
  );
}
