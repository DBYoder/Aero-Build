// Files on Android: share or save one, back up, restore. The desktop build drops
// this file.
import React, { useEffect, useRef, useState } from "react";
import { DatabaseBackup, FolderDown, Share2 } from "lucide-react";
import { Sheet } from "./AndroidShell";
import { haptic } from "./platform.mjs";

const count = (n, one) => n + " " + one + (n === 1 ? "" : "s");

/** Opens when a file is ready in the app's cache: an export or a backup. */
export function FileSheet({ notify }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const open = (e) => setName(e.detail);
    window.addEventListener("aero:file", open);
    return () => window.removeEventListener("aero:file", open);
  }, []);
  async function save() {
    setBusy(true);
    try {
      if (!(await window.aero.saveFile(name)).saved) return;
      setName("");
      haptic("confirm");
      notify("Saved " + name);
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    name && (
      <Sheet label="Your file is ready" onClose={() => setName("")}>
        <p className="selectable text-sm text-slate-300 break-all">{name}</p>
        <button
          className="file-choice"
          disabled={busy}
          onClick={() => window.aero.shareFile(name).catch((e) => notify(e.message))}
        >
          <Share2 size={22} className="text-emerald-300" />
          <span>
            <b>Share</b>
            <span>Send it to another app, such as Drive or email.</span>
          </span>
        </button>
        <button className="file-choice" disabled={busy} onClick={save}>
          <FolderDown size={22} className="text-cyan-300" />
          <span>
            <b>{busy ? "Saving…" : "Save"}</b>
            <span>Choose a folder on this phone or in the cloud.</span>
          </span>
        </button>
      </Sheet>
    )
  );
}

function Progress({ label, done, total, onCancel }) {
  return (
    <Sheet label={label} onClose={onCancel}>
      <progress aria-label={label} value={done ?? 0} max={total || 1} />
      <p role="status" className="text-sm text-slate-300">
        {total ? `Ride ${done} of ${total}` : "Reading…"} • Keep Aero open.
      </p>
      <button className="action" onClick={onCancel}>
        Cancel
      </button>
    </Sheet>
  );
}

/** onRestore loads every screen again, because a restore changes what they show. */
export function BackupSection({ notify, onRestore }) {
  const [task, setTask] = useState(null);
  const [settings, setSettings] = useState(true);
  const picker = useRef(null);
  const abort = useRef(null);
  useEffect(() => () => abort.current?.abort(), []);

  /** Runs one step in a sheet. Closing the sheet cancels it. */
  async function run(label, work, cancelled) {
    const { signal } = (abort.current = new AbortController());
    const onRide = (done, total) => setTask({ label, done, total });
    setTask({ label });
    try {
      return await work({ signal, onRide });
    } catch (e) {
      notify(signal.aborted ? cancelled : e.message);
    } finally {
      setTask(null);
    }
  }
  const backUp = () =>
    run(
      "Backing up",
      async (options) => {
        const name = await window.aero.backup(options);
        window.dispatchEvent(new CustomEvent("aero:file", { detail: name }));
      },
      "Backup cancelled",
    );
  async function choose(file) {
    const found = await run(
      "Checking the backup",
      ({ signal }) => window.aero.checkBackup(file, signal),
      "Restore cancelled",
    );
    if (!found) return;
    setSettings(found.settings);
    setTask({ file, found });
  }
  async function restore({ file, found }) {
    const done = await run(
      "Restoring",
      async (options) => {
        await window.aero.restoreBackup(file, found, { ...options, settings });
        return true;
      },
      "Restore cancelled. Nothing was changed.",
    );
    if (!done) return;
    haptic("confirm");
    onRestore(
      `Restored ${count(found.newRides.length, "ride")} and ${count(found.newWorkouts, "workout")}` +
        (settings ? ", with your calendar, plan and profile" : ""),
    );
  }

  const found = task?.found;
  const onPhone = found && found.rides - found.newRides.length;
  const nothing = found && !found.newRides.length && !found.newWorkouts && !settings;
  return (
    <section className="glass-1 p-5 rounded-3xl space-y-3 text-sm">
      <h2 className="text-base flex items-center gap-2 font-bold">
        <DatabaseBackup size={18} className="text-cyan-300" />
        Backup
      </h2>
      <p className="text-slate-300">
        Your rides are only on this phone. Uninstalling Aero deletes them.
      </p>
      <p className="text-xs text-slate-400">
        A backup is one file with your rides, imported workouts, calendar, plan, profile and
        settings. API keys are never included. The Domestique library isn’t either, because you
        can import it again. The file isn’t encrypted, so keep it somewhere private.
      </p>
      <div className="flex flex-wrap gap-2">
        <button className="action text-emerald-300" disabled={!!task} onClick={backUp}>
          Back up
        </button>
        <button className="action" disabled={!!task} onClick={() => picker.current.click()}>
          Restore
        </button>
        <input
          type="file"
          hidden
          aria-label="Backup file"
          ref={picker}
          onChange={(e) => {
            const [file] = e.target.files;
            e.target.value = "";
            if (file) choose(file);
          }}
        />
      </div>
      {task?.label && <Progress {...task} onCancel={() => abort.current.abort()} />}
      {found && (
        <Sheet
          label="Restore this backup?"
          onClose={() => setTask(null)}
          footer={
            <button disabled={nothing} onClick={() => restore(task)}>
              {nothing ? "Nothing new to restore" : "Restore"}
            </button>
          }
        >
          <p className="text-sm text-slate-300">
            {found.created && "Made " + new Date(found.created).toLocaleString() + ". "}
            It adds {count(found.newRides.length, "ride")} and{" "}
            {count(found.newWorkouts, "imported workout")} to this phone.
            {onPhone > 0 && ` ${count(onPhone, "ride")} already here won’t change.`}
          </p>
          {found.unreadable > 0 && (
            <p className="text-sm text-amber-300">
              {count(found.unreadable, "item")} in the file can’t be read and will be left out.
            </p>
          )}
          {found.settings && (
            <label className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={settings}
                onChange={(e) => setSettings(e.target.checked)}
              />
              Replace the calendar, plan, profile and settings on this phone
            </label>
          )}
        </Sheet>
      )}
    </section>
  );
}
