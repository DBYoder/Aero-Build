// Signing in, and the rider's account: a sheet on Android, a panel on the desktop,
// and a step of the first start.
import React, { useEffect, useState } from "react";
import { CloudUpload } from "lucide-react";
import { account, useAccount } from "./account.mjs";
import { Sheet } from "./AndroidShell";
import { useBack } from "./back.mjs";
import { Row, Segments, Status, TextField } from "./Menu.jsx";
import { android } from "./platform.mjs";

const here = android ? "phone" : "computer";
const day = (time) => new Date(time).toLocaleDateString([], { month: "short", day: "numeric" });

export function when(last) {
  const minutes = Math.round((Date.now() - last) / 60000);
  if (!last) return "Not synced yet";
  if (minutes < 1) return "Synced just now";
  if (minutes < 60) return `Synced ${minutes} min ago`;
  return (
    "Synced " +
    (new Date(last).toDateString() === new Date().toDateString()
      ? new Date(last).toLocaleTimeString([], { timeStyle: "short" })
      : day(last))
  );
}

/** What the form has, and the button that sends it. */
export function useSignIn() {
  const { email } = useAccount();
  const [form, setForm] = useState({ create: false, email, password: "", code: "" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (email) setForm((old) => ({ ...old, email: old.email || email }));
  }, [email]);
  const { create, password, code } = form;
  const ready = !busy && !!form.email.trim() && !!password && (!create || !!code.trim());
  async function send() {
    if (!ready) return;
    const other = account.other(form.email);
    if (other && !confirm(`This ${here} has rides from ${other}. Add them to this account?`)) return;
    setBusy(true);
    setProblem("");
    try {
      await account.signIn(form);
      setForm((old) => ({ ...old, password: "", code: "" }));
    } catch (e) {
      setProblem(e.message);
    } finally {
      setBusy(false);
    }
  }
  return {
    form,
    problem,
    set: (values) => {
      setProblem("");
      setForm((old) => ({ ...old, ...values }));
    },
    send,
    button: {
      label: busy ? (create ? "Creating…" : "Signing in…") : create ? "Create account" : "Sign in",
      run: send,
      disabled: !ready,
    },
  };
}

export function SignInFields({ sign }) {
  const { create, email, password, code } = sign.form;
  return (
    <>
      <Segments
        label="Account"
        value={create}
        options={[
          [false, "I have one"],
          [true, "New"],
        ]}
        onChange={(create) => sign.set({ create })}
      />
      <TextField
        label="Email"
        type="email"
        autoComplete="username"
        value={email}
        onChange={(email) => sign.set({ email })}
      />
      <TextField
        label="Password"
        note={create && "10 characters or more. Aero can’t email you a new one."}
        type="password"
        autoComplete={create ? "new-password" : "current-password"}
        value={password}
        onChange={(password) => sign.set({ password })}
        onEnter={create ? undefined : sign.send}
      />
      {create && (
        <TextField
          label="Invite code"
          value={code}
          onChange={(code) => sign.set({ code })}
          onEnter={sign.send}
        />
      )}
    </>
  );
}

/** One page of the account: its title, its rows, what to say, and its button. */
function useAccountPage() {
  const info = useAccount();
  const sign = useSignIn();
  const [page, setPage] = useState(""); // "password", "delete" or the account itself
  const [password, setPassword] = useState("");
  const [devices, setDevices] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // "5 min ago" goes on, also when nothing happens.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  function open(next) {
    setPage(next);
    setPassword("");
    setMessage("");
  }
  const load = () => account.overview().then((data) => setDevices(data.devices));
  useEffect(() => {
    open("");
    setDevices([]);
    if (info.on) load().catch(() => {});
  }, [info.on, info.email]);
  async function run(work, done = "") {
    setBusy(true);
    setMessage("");
    try {
      await work();
      open("");
      setMessage(done);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!info.on)
    return {
      title: "Aero account",
      body: <SignInFields sign={sign} />,
      status:
        sign.problem ||
        (info.again && "Sign in again to go on syncing.") ||
        "Your rides, plan and profile on every device.",
      main: sign.button,
    };
  if (page === "password") {
    const save = () => run(() => account.changePassword(password), "Password changed. Other devices need it now.");
    return {
      title: "New password",
      back: () => open(""),
      body: (
        <TextField
          label="New password"
          note="10 characters or more"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          onEnter={save}
        />
      ),
      status: message || "This signs out your other devices.",
      main: { label: busy ? "Saving…" : "Save", run: save, disabled: busy || password.length < 10 },
    };
  }
  if (page === "delete") {
    const close = () => run(() => account.close(password));
    return {
      title: "Delete account",
      back: () => open(""),
      body: (
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          onEnter={close}
        />
      ),
      status: message || "Deletes everything on the server. What is on your devices stays there.",
      main: { label: busy ? "Deleting…" : "Delete account", run: close, disabled: busy || !password },
    };
  }
  return {
    title: "Aero account",
    body: (
      <>
        <Row
          label={info.email}
          note={
            info.busy ? (info.rides ? `Syncing… ${info.rides} rides` : "Syncing…") : when(info.last)
          }
        />
        {devices.map((device) => (
          <Row
            key={device.id}
            label={device.name}
            note={device.here ? `This ${here}` : "Last used " + day(device.seen)}
          >
            {!device.here && (
              <button
                type="button"
                className="menu-action"
                disabled={busy}
                onClick={() => run(() => account.remove(device.id).then(load))}
              >
                Sign out
              </button>
            )}
          </Row>
        ))}
        <Row label="Change password" disabled={busy} onClick={() => open("password")} />
        <Row
          label="Sign out"
          note={`Your rides stay on this ${here}`}
          disabled={busy}
          onClick={() => run(() => account.signOut())}
        />
        <Row label="Delete account" tone="danger" disabled={busy} onClick={() => open("delete")} />
      </>
    ),
    status: message || (!info.busy && info.problem),
    main: { label: info.busy ? "Syncing…" : "Sync now", run: () => account.sync(), disabled: busy || info.busy },
  };
}

export function AccountSheet({ onClose }) {
  const { title, body, status, main, back } = useAccountPage();
  return (
    <Sheet
      label={title}
      onClose={onClose}
      footer={
        <button disabled={main.disabled} onClick={main.run}>
          {main.label}
        </button>
      }
    >
      <Back run={back} />
      <div className="menu-rows">{body}</div>
      <Status text={status} />
    </Sheet>
  );
}
/** After the sheet's own, so that it goes first. */
function Back({ run }) {
  useBack(!!run, run);
  return null;
}

export function AccountPanel() {
  const { title, body, status, main, back } = useAccountPage();
  return (
    <section className="glass-1 p-5 rounded-3xl space-y-3 text-sm" aria-label="Aero account">
      <h2 className="flex items-center gap-2 font-bold">
        <CloudUpload size={18} className="text-emerald-300" />
        {title}
      </h2>
      <div className="menu-rows">{body}</div>
      <Status text={status} />
      <button className="action bg-emerald-400/15 text-emerald-300" disabled={main.disabled} onClick={main.run}>
        {main.label}
      </button>
      {back && (
        <button className="action ml-2" onClick={back}>
          Back
        </button>
      )}
    </section>
  );
}
