import { _electron as electron } from "playwright-core";
import { mkdtempSync, copyFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { noDownloads } from "./first-start.mjs";

const dir = mkdtempSync(join(tmpdir(), "aero-test-"));
if (process.env.AERO_CATALOG)
  copyFileSync(process.env.AERO_CATALOG, join(dir, "library.json"));
const env = { ...process.env, AERO_TEST: dir, AERO_MEDIA_FIXTURE: "1" };
const exe = process.env.AERO_EXECUTABLE;
const args = [
  ...(exe ? [] : ["."]),
  ...(process.platform === "linux"
    ? ["--ozone-platform=x11", "--disable-gpu", "--force-device-scale-factor=1"]
    : []),
];
const app = await electron.launch({
  executablePath:
    exe ||
    join(
      process.cwd(),
      "node_modules/electron/dist",
      process.platform === "win32" ? "electron.exe" : "electron",
    ),
  args,
  env,
  chromiumSandbox: true,
  timeout: 20000,
});
const downloads = await noDownloads(app);
/** Stands in for the account server, behind account.py. */
const account = { email: null, asked: [] };
await app.context().route("**/api/account", (route) => {
  const { action, email, server, ...sent } = route.request().postDataJSON();
  account.asked.push(action);
  account.sent = sent;
  if (action === "sign-in" || action === "recover") Object.assign(account, { email, server });
  if (action === "sign-out") account.email = null;
  const answers = {
    status: { email: account.email, account: account.email && "A" },
    "sign-in": { email, account: "A" },
    recover: { email, account: "A" },
    local: { rides: {}, workouts: {}, state: null },
    sync: { version: 0, changes: [], more: false, refused: [] },
    overview: {
      devices: [
        { id: "1", name: "Desk", platform: "desktop", seen: Date.now(), here: true },
        { id: "2", name: "Pixel", platform: "android", seen: Date.now(), here: false },
      ],
    },
  };
  return route.fulfill({ json: answers[action] ?? {} });
});
const errors = [];
const httpFailures = [];
try {
  const w = await app.firstWindow({ timeout: 15000 });
  w.on("pageerror", (err) => {
    console.error(err);
    errors.push(err.message);
  });
  w.on("console", (msg) => {
    if (
      msg.type() !== "error" ||
      msg.text().startsWith("Failed to load resource:")
    )
      return;
    errors.push(msg.text().slice(0, 300));
  });
  w.on("response", (res) => {
    if (res.status() >= 400)
      httpFailures.push([new URL(res.url()).pathname, res.status()]);
  });
  await w.waitForLoadState("domcontentloaded");
  w.setDefaultTimeout(5500);
  const shot = async (name) => {
    if (process.env.AERO_SHOTS)
      await w.screenshot({ path: join(process.env.AERO_SHOTS, name + ".png") });
  };
  await w.waitForTimeout(1300);
  console.log("profile", dir);
  const clickWait = (w, label) =>
    w.getByRole("button", { name: label, exact: true }).first().waitFor();
  const click = async (label) =>
    w.getByRole("button", { name: label, exact: true }).first().click();
  const desk = await w.evaluate(() => window.aero.displays());
  const b = (name) => w.getByRole("button", { name }).first();
  const waitText = (t) => w.getByText(t, { exact: false }).first().waitFor();
  const key = async (name, modifiers = []) => {
    await app.evaluate(
      ({ BrowserWindow }, args) => {
        const main = BrowserWindow.getAllWindows().find(
          (m) => m.getTitle() === "Aero Trainer",
        );
        main.focus();
        for (const type of ["keyDown", "keyUp"])
          main.webContents.sendInputEvent({
            type,
            keyCode: args[0],
            modifiers: args[1],
          });
      },
      [name, modifiers],
    );
    await w.waitForTimeout(180);
  };
  const body = () => w.evaluate(() => document.body.innerText);
  // Exercise the renderer side of the controller bridge without real hardware.
  const navigate = async (key, quick = false) => {
    await app.evaluate(
      ({ BrowserWindow }, event) => {
        const main = BrowserWindow.getAllWindows().find(
          (m) => m.getTitle() === "Aero Trainer",
        );
        main.webContents.send("aero:event", event);
      },
      { type: "navigate", key, quick },
    );
    await w.waitForTimeout(100);
  };
  const windows = () =>
    app.evaluate(({ BrowserWindow, screen }) =>
      Object.fromEntries(
        BrowserWindow.getAllWindows().map((x) => [
          x.getTitle(),
          String(screen.getDisplayMatching(x.getBounds()).id),
        ]),
      ),
    );
  // The first start asks which connections to use, and gets the workout library.
  const setup = w.getByRole("dialog", { name: "Set up Aero" });
  const next = (name) => setup.getByRole("button", { name, exact: true }).click();
  await setup.waitFor();
  assert.equal(downloads.imports, process.env.AERO_CATALOG ? 0 : 1);
  await shot("setup");
  await next("Sign in or create");
  assert.ok(await setup.getByRole("button", { name: "Sign in", exact: true }).isDisabled());
  await shot("setup-account");
  await next("Later");
  await next("Connect it");
  assert.ok(await setup.getByRole("button", { name: "Connect", exact: true }).isDisabled());
  await next("Back");
  await next("No thanks");
  // The rider profile. Nothing looks filled in before the rider did it.
  const go = setup.getByRole("button", { name: "Continue", exact: true });
  const weight = setup.getByLabel("Weight");
  assert.equal(await weight.inputValue(), "");
  assert.ok(await go.isDisabled());
  await next("Metric");
  await setup.getByLabel("Name").fill("Ada");
  await weight.fill("68,5");
  await shot("setup-rider");
  await next("Continue");
  assert.ok(await go.isDisabled());
  await setup.getByLabel("FTP").fill("245");
  await shot("setup-ftp");
  await next("Continue");
  const rider = await w.evaluate(() => JSON.parse(localStorage.getItem("aero:profile")));
  assert.deepEqual(
    [rider.name, rider.weightKg, rider.ftp, rider.saved, rider.imperial, rider.maxHr],
    ["Ada", 68.5, 245, true, false, 184],
  );
  await next("Back");
  assert.equal(await setup.getByLabel("FTP").inputValue(), "245");
  await setup.getByLabel("FTP").fill("200");
  await next("Continue");
  await next("Set it up");
  await setup.getByLabel("Service").selectOption("Anthropic");
  await setup.getByLabel("API key").fill("fixture-key");
  await shot("setup-coach");
  // The browser opens the provider's own page, and no other address.
  await app.evaluate(({ shell }) => {
    globalThis.pages = [];
    shell.openExternal = async (url) => void globalThis.pages.push(url);
  });
  await setup.getByRole("button", { name: /^Get a key/ }).click();
  await w.evaluate(() => window.aero.openKeyPage("https://example.com"));
  assert.deepEqual(await app.evaluate(() => globalThis.pages), [
    "https://platform.claude.com/settings/keys",
  ]);
  await setup.getByLabel("API key").fill("");
  await setup.getByLabel("Service").selectOption("Gemini");
  await next("Later");
  assert.match(await setup.innerText(), /Intervals\.icu\s+Off\s+AI coach\s+Not set up/);
  await next("Let’s ride");
  await setup.waitFor({ state: "detached" });
  const seen = async () => await w.locator("main").innerText();
  assert.doesNotMatch(await seen(), /HRV|Sleep/);
  await click("Settings");
  await waitText("Controller & keyboard");
  const own = w.getByRole("region", { name: "Aero account" });
  await own.getByLabel("Email").fill(" Ada@Example.com ");
  await own.getByLabel("Password").fill("correct horse battery");
  await shot("account-sign-in");
  await own.getByRole("button", { name: "Sign in", exact: true }).click();
  await own.getByText("Synced just now").waitFor();
  await own.getByText("Pixel").waitFor();
  await shot("account");
  assert.equal(account.email, "ada@example.com");
  assert.match(account.server, /^https:/);
  assert.ok(account.asked.includes("sync"));
  await own.getByRole("button", { name: /^Change password/ }).click();
  await own.getByRole("button", { name: "Back", exact: true }).click();
  await own.getByRole("button", { name: /^Sign out Your rides/ }).click();
  await own.getByText("I have one").waitFor();
  assert.equal(await w.getByLabel(/Auto-sync completed workouts/).count(), 0);
  await w.getByLabel("Use an AI coach").uncheck();
  assert.equal(await w.getByLabel("Coach provider").count(), 0);
  // With both off, neither fitness numbers nor a coach. The plan stays.
  const page = async () => await w.locator("body").innerText();
  const FITNESS = /CTL|ATL|TSB|HRV|Sleep|Readiness/i;
  await click("Today");
  assert.doesNotMatch(await page(), FITNESS);
  assert.doesNotMatch(await page(), /coach|API Keys/i);
  assert.match(await seen(), /No plan yet\s+Build Plan/);
  assert.match(await seen(), /\d+ kcal/);
  await shot("today-both-off");
  await click("Settings");
  await w.getByLabel("Use an AI coach").check();
  await click("Today's Coach");
  assert.doesNotMatch(await page(), FITNESS);
  assert.match(await seen(), /Local coach/i);
  await click("Settings");
  await w.getByLabel("Use Intervals.icu").check();
  await w.getByLabel("Use an AI coach").uncheck();
  await click("Today");
  assert.match(await seen(), /Fitness \(CTL\)[\s\S]*HRV[\s\S]*Readiness/i);
  assert.doesNotMatch(await page(), /coach/i);
  await shot("today-only-intervals");
  await click("Settings");
  await w.getByLabel("Use an AI coach").check();
  await click("Today's Coach");
  assert.match(await seen(), /HRV/);
  await shot("today");
  await clickWait(w, "Open Plex");
  await navigate("back");
  await waitText("Controller & keyboard");
  const enablePlex = w.getByLabel("Enable secondary Plex screen", {
    exact: true,
  });
  assert.equal(
    await enablePlex.evaluate((el) => document.activeElement === el),
    true,
  );
  await navigate("a");
  await clickWait(w, "Plex off");
  await navigate("a");
  await clickWait(w, "Open Plex");
  await navigate("down");
  assert.ok(
    await w
      .getByLabel(/Auto-sync completed workouts/)
      .evaluate((el) => document.activeElement === el),
  );
  await navigate("down");
  assert.equal(await w.locator(":focus").innerText(), "Open FIT folder");
  await navigate("down");
  for (
    let n = 0;
    n < 5 &&
    (await w.locator(":focus").getAttribute("aria-label")) !== "First button";
    n++
  )
    await navigate("down");
  assert.equal(
    await w.locator(":focus").getAttribute("aria-label"),
    "First button",
  );
  await navigate("b");
  assert.equal(
    await w.locator(":focus").getAttribute("data-pad-page"),
    "settings",
  );
  await navigate("lb");
  await clickWait(w, "Save profile");
  await click("Workout Library");
  await w.getByLabel("Workout source").selectOption("Trainer tests");
  for (const minutes of [15, 30, 45])
    await waitText("Trainer Check " + minutes);
  await click("Show all");
  const slider = (name) => w.getByRole("slider", { name, exact: true });
  const duration = slider("Duration"),
    stress = slider("Training stress"),
    level = slider("Level");
  const changeRange = async (el, n) =>
    el.evaluate((control, v) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set.call(control, String(v));
      control.dispatchEvent(new Event("input", { bubbles: true }));
    }, n);
  for (const el of [duration, stress, level])
    assert.equal(await el.getAttribute("aria-valuetext"), "Off");
  await changeRange(duration, 15);
  assert.equal(await duration.getAttribute("aria-valuetext"), "≤ 15 min");
  await changeRange(duration, 60);
  assert.equal(await duration.getAttribute("aria-valuetext"), "60 ± 15 min");
  await changeRange(duration, 180);
  assert.equal(await duration.getAttribute("aria-valuetext"), "≥ 3 h");
  await changeRange(stress, 60);
  await changeRange(level, 4);
  await w.getByText("Minimums & exact ranges").click();
  await w.getByLabel("Minimum TSS").fill("41");
  await changeRange(stress, 15);
  assert.equal(await w.getByLabel("Minimum TSS").inputValue(), "");
  assert.equal(await level.getAttribute("aria-valuetext"), "4 ± 1");
  assert.equal(await duration.getAttribute("aria-valuetext"), "≥ 3 h");
  await w.getByText("Minimums & exact ranges").click();
  await click("Show all");
  await w
    .getByLabel("Search workouts")
    .fill("45 min threshold or longer Sweet Spot");
  await waitText("Longer first");
  await shot("library");
  await click("Show all");
  if (process.env.AERO_CATALOG) {
    await changeRange(duration, 105);
    const rideCards = w.locator("[data-workout-seconds]");
    await rideCards.first().waitFor();
    for (const card of await rideCards.all())
      assert.equal(await card.getAttribute("data-workout-seconds"), "6300");
    await click("Show all");
    await w
      .getByLabel("Search workouts")
      .fill("an hour thirty threshold effort");
    await waitText("Target 90 min · Threshold");
    await waitText("min in Threshold");
    await click("Alternatives");
    for (const kind of ["Similar", "Easier", "Harder", "Shorter", "Longer"]) {
      await click(kind);
      assert.equal(
        await w
          .getByRole("button", { name: kind, exact: true })
          .getAttribute("aria-pressed"),
        "true",
      );
    }
    await click("Back to results");
    await waitText("Target 90 min · Threshold");
  }
  await click("Show all");
  await click("Today's Coach");
  // The question before a ride. An easier ride is one tap away.
  const survey = w.getByRole("dialog", { name: "How do you feel?" });
  await b(/START WORKOUT/).click();
  await survey.waitFor();
  assert.equal(await survey.getByLabel("Tell your coach").count(), 0);
  await w.keyboard.press("Escape");
  await survey.waitFor({ state: "detached" });
  await b(/START WORKOUT/).click();
  await survey.getByRole("button", { name: "Tired" }).click();
  await shot("tired");
  await survey.getByRole("button", { name: /^Ride at 90%/ }).click();
  await waitText("WAITING FOR POWER");
  await waitText("90%");
  await key("Q");
  await click("Exit workout");
  await click("Confirm end");
  await click("Settings");
  await waitText("Controller & keyboard");
  const panel = w.getByRole("region", { name: "Aero account" });
  await panel.getByLabel("Email").fill(" Ada@Example.com ");
  await panel.getByLabel("Password").fill("correct horse battery");
  await shot("account-sign-in");
  await panel.getByRole("button", { name: "Sign in", exact: true }).click();
  await panel.getByText("Synced just now").waitFor();
  await panel.getByText("Pixel").waitFor();
  await shot("account");
  assert.equal(account.email, "ada@example.com");
  assert.match(account.server, /^https:/);
  assert.ok(account.asked.includes("sync"));
  await panel.getByRole("button", { name: /^Change password/ }).click();
  await panel.getByRole("button", { name: "Back", exact: true }).click();
  await panel.getByRole("button", { name: /^Sign out Your rides/ }).click();
  await panel.getByText("I have one").waitFor();
  await panel.getByRole("button", { name: "Forgot password?" }).click();
  await panel.getByRole("button", { name: "Send code" }).click();
  await panel.getByText("Emailed to ada@example.com").waitFor();
  assert.equal(account.sent.for, "password");
  await panel.getByLabel(/^Code/).fill("1234 5678");
  await panel.getByLabel(/^New password/).fill("another good one");
  await shot("account-code");
  await panel.getByRole("button", { name: "Save and sign in" }).click();
  await panel.getByText("Synced just now").waitFor();
  assert.ok(account.asked.includes("recover"));
  await panel.getByRole("button", { name: /^Sign out Your rides/ }).click();
  await panel.getByRole("button", { name: "New", exact: true }).click();
  await shot("account-new");
  await panel.getByRole("button", { name: "I have one" }).click();
  await shot("settings");
  await click("Workout Play / pause shortcut");
  await w.keyboard.press("Control+KeyJ");
  await w.waitForTimeout(200);
  const config = async () =>
    w.evaluate(async () => (await window.aero.displays()).config);
  assert.equal((await config()).workoutKeys.playPause, "Ctrl+KeyJ");
  await click("Plex HTPC");
  await click("Controller");
  await w
    .getByLabel("Plex HTPC A action", { exact: true })
    .selectOption("home");
  await w.waitForTimeout(150);
  assert.equal((await config()).htpcMap.a, "home");
  assert.equal((await config()).mediaMap.a, "playPause");
  await shot("pad");
  await click("Reset all controls");
  await w.waitForTimeout(150);
  assert.equal((await config()).workoutKeys.playPause, "Space");
  assert.equal((await config()).htpcMap.a, "select");
  await click("Today's Coach");
  await click("Connect devices");
  await waitText("Trainer not connected");
  await shot("devices");
  assert.equal(
    await w.getByLabel("Power source", { exact: true }).inputValue(),
    "trainer",
  );
  await click("Open Plex");
  await w.waitForTimeout(1550);
  const initial = await windows();
  console.log("placement", initial);
  if (desk.displays.length === 2) {
    assert.notEqual(initial["Aero Trainer"], initial["Aero Media"]);
    // With Workout set to Auto, explicitly selecting the primary output for
    // media must move the workout out of the way.
    await w
      .getByLabel("Media display", { exact: true })
      .selectOption(initial["Aero Trainer"]);
    await w.waitForTimeout(1750);
    const swapped = await windows();
    assert.equal(swapped["Aero Trainer"], initial["Aero Media"]);
    assert.equal(swapped["Aero Media"], initial["Aero Trainer"]);
    await click("Swap displays");
    await w.waitForTimeout(1500);
    assert.deepEqual(await windows(), initial);
  }
  const media = app.windows().find((x) => x !== w);
  assert.equal(
    await media.evaluate(() => !!window.aero || !!window.require),
    false,
  );
  await media.evaluate(async () => {
    const v = document.querySelector("video"),
      c = document.createElement("canvas");
    c.width = 120;
    c.height = 90;
    v.srcObject = c.captureStream(5);
    v.muted = true;
    v.volume = 0.5;
    setInterval(() => {
      const ctx = c.getContext("2d");
      ctx.fillRect(0, 0, 120, 90);
    }, 100);
    await v.play();
  });
  await click("Athlete Profile");
  await click("Imperial");
  assert.equal(await w.locator('[name="weightKg"]').inputValue(), "151");
  await w.locator('[name="weightKg"]').fill("175");
  await w.locator("form button").last().click();
  await click("Metric");
  assert.equal(await w.locator('[name="weightKg"]').inputValue(), "79.4");
  await click("Imperial");
  await shot("profile");
  await click("Today's Coach");
  await click("API Keys & Sync");
  await w.getByLabel("Coach provider").selectOption("Gemini");
  await click("Test connection");
  await waitText("Enter your Gemini API key");
  // Exercise delayed, successful and failed provider results entirely locally.
  let releaseResponse;
  const held = new Promise((resolve) => {
    releaseResponse = resolve;
  });
  const oldProbe = Promise.withResolvers();
  await w.route("**/api/coach", async (r) => {
    const req = r.request().postDataJSON();
    assert.equal(req.provider, "Gemini");
    if (req.model === "old-model") {
      await oldProbe.promise;
      return r.fulfill({ json: { model: "old-model", minutes: 90 } });
    }
    if (req.note === "45 minutes sweet spot") await held;
    if (req.note === "30 minutes recovery")
      return r.fulfill({
        status: 400,
        json: { error: "Quota or rate limit reached (HTTP 429)" },
      });
    await r.fulfill({
      json: { model: "test-model", focus: "sweet", minutes: 45 },
    });
  });
  await w.getByLabel("Gemini API key").fill("fixture-key");
  await w.getByLabel("Model ID").fill("old-model");
  const probeStarted = w.waitForRequest("**/api/coach");
  await click("Test connection");
  await probeStarted;
  await w.getByLabel("Model ID").fill("test-model");
  await click("Test connection");
  await waitText(/Connected • test-model • 45 min • \d+ ms/);
  oldProbe.resolve();
  await w.waitForTimeout(150);
  assert.doesNotMatch(await body(), /Connected • old-model/);
  await waitText("Connected • test-model");
  // The rider can also tell the coach. A failure still finds a workout.
  await b(/START WORKOUT/).click();
  const tell = async (note) => {
    await survey.getByLabel("Tell your coach").fill(note);
    await survey.getByRole("button", { name: "Ask", exact: true }).click();
  };
  await tell("45 minutes sweet spot");
  await waitText("Asking Google Gemini…");
  releaseResponse();
  await survey.getByRole("button", { name: /Suggested/ }).waitFor();
  await shot("coach");
  await tell("30 minutes recovery");
  await waitText("Quota or rate limit reached (HTTP 429)");
  await survey.getByRole("button", { name: /Suggested/ }).waitFor();
  await survey.getByRole("button", { name: "Close" }).click();
  await w.unroute("**/api/coach");
  await w.route("**/api/wellness", (r) =>
    r.fulfill({
      json: { ctl: 40, atl: 61, hrv: 60, restingHR: 52, sleepSecs: 25200 },
    }),
  );
  await w.route("**/api/activities", (r) => r.fulfill({ json: [] }));
  let athleteCalls = 0;
  await w.route("**/api/athlete", (r) => {
    athleteCalls++;
    return r.fulfill({
      json: { name: "Fixture Rider", ftp: 235, weightKg: 80, maxHr: 190 },
    });
  });
  await w
    .getByLabel("Intervals.icu API key", { exact: true })
    .fill("fixture-icu");
  const updateProfile = w.getByLabel("Update athlete profile and suggest FTP");
  await updateProfile.uncheck();
  await click("Refresh Intervals.icu");
  await waitText("Wellness refreshed");
  await waitText("60ms / 52");
  await waitText("7h");
  assert.equal(athleteCalls, 0);
  await updateProfile.check();
  await click("Refresh Intervals.icu");
  await waitText("FTP unchanged • 235 W");
  await waitText("Recent load is above baseline");
  await click("Athlete Profile");
  const field = (name) => w.locator(`input[name="${name}"]`).inputValue();
  assert.equal(await field("name"), "Fixture Rider");
  assert.equal(await field("ftp"), "200");
  await click("Plan Builder");
  // Without a plan, the Plan Builder asks step by step.
  const planSetup = w.getByRole("dialog", { name: "Make a plan" });
  const nextStep = () => planSetup.getByRole("button", { name: "Continue" }).click();
  await planSetup.getByLabel("Start", { exact: true }).fill("");
  assert.ok(await planSetup.getByRole("button", { name: "Continue" }).isDisabled());
  await planSetup.getByLabel("Start", { exact: true }).fill("2027-01-04");
  await shot("plan-goal");
  await nextStep();
  const planDay = (name) => planSetup.getByRole("button", { name, exact: true }).click();
  await planDay("Sun");
  await planSetup.getByRole("slider", { name: "Tue" }).fill("45");
  await planSetup.getByText("3 h 15 a week • Long ride Sat • Harder rides Tue, Thu").waitFor();
  await shot("plan-days");
  await nextStep();
  await planSetup.getByRole("button", { name: /Use 235 W/ }).click();
  // The field shows the new value a frame later.
  await w.waitForFunction(() =>
    [...document.querySelectorAll('[role="dialog"] input, dialog input')].some((e) => e.value === "235"),
  );
  await nextStep();
  await shot("plan-review");
  await planSetup.getByRole("button", { name: "See every week" }).click();
  // The same settings, and importing the profile doesn't change the FTP by itself.
  const draft = w.locator(".menu-row", { hasText: "FTP" }).locator("input.menu-input").first();
  await draft.fill("215");
  await draft.blur();
  await b(/^Import from Intervals\.icu/).click();
  await w.getByRole("button", { name: /Use 235 W/ }).waitFor();
  await w.waitForFunction(() => !document.body.innerText.includes("Importing…"));
  assert.equal(athleteCalls, 2);
  assert.equal(await draft.inputValue(), "215");
  await draft.fill("200");
  await draft.blur();
  await shot("plan-builder");
  await click("Add to calendar");
  await waitText("Edit Training Plan");
  const planned = await w.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("aero:plans"))));
  assert.deepEqual([...new Set(planned.map((d) => new Date(d + "T12:00").getDay()))].sort(), [2, 4, 6]);
  await click("Athlete Profile");
  assert.equal(await field("ftp"), "200");
  await click("Use Intervals.icu FTP (235 W)");
  assert.equal(await field("ftp"), "235");
  assert.equal(await field("weightKg"), "176.4");
  assert.equal(await field("maxHr"), "190");
  assert.equal(await field("restingHr"), "52"); // Daily wellness fills the missing profile value.
  await click("Today's Coach");
  await w.getByLabel("Intervals.icu API key", { exact: true }).fill("");
  await w
    .getByText("Wellness refreshed", { exact: false })
    .waitFor({ state: "hidden" });
  assert.doesNotMatch(
    await w.evaluate(() => JSON.stringify(localStorage)),
    /fixture-key|fixture-icu/,
  );
  await click("Forget keys");
  await waitText("Stored keys removed");
  assert.equal(await w.getByLabel("Coach provider").inputValue(), "Local");
  await w.getByLabel("Coach provider").selectOption("Gemini");
  assert.equal(await w.getByLabel("Gemini API key").inputValue(), "");
  await w.getByLabel("Coach provider").selectOption("Local");
  // A slow refresh may still be pending when the rider launches a workout.
  const lateProfile = Promise.withResolvers();
  await w.route("**/api/athlete", async (r) => {
    await lateProfile.promise;
    return r.fulfill({ json: { ftp: 315 } });
  });
  await w
    .getByLabel("Intervals.icu API key", { exact: true })
    .fill("fixture-icu");
  const started = w.waitForRequest("**/api/athlete");
  await click("Refresh Intervals.icu");
  await started;
  await click("API Keys & Sync");
  await b(/START WORKOUT/).click();
  await survey.getByRole("button", { name: "Great" }).click();
  await waitText("WAITING FOR POWER");
  lateProfile.resolve();
  await waitText("FTP 235W");
  assert.equal(
    await w.evaluate(
      () => JSON.parse(localStorage.getItem("aero:profile")).ftp,
    ),
    235,
  );
  await click("PLAY");
  await waitText("Open Quick settings");
  await shot("no-signal");
  await key("Q");
  await w.getByRole("dialog").waitFor();
  await shot("quick");
  await click("Exit workout");
  await click("Confirm end");
  await b(/START WORKOUT/).waitFor();
  console.log(
    "no sensor path, profiles, unconfigured Gemini, media platform isolation passed",
  );
  // Replace only the in-process renderer's transport. None of these requests can reach a trainer.
  const state = await w.evaluate(
    async () =>
      await (
        await fetch("/api/status", {
          method: "POST",
          headers: { "X-Aero": "1", "Content-Type": "application/json" },
          body: "{}",
        })
      ).json(),
  );
  Object.assign(state, {
    devices: { trainer: "Indoor Bike", power: "Meter", belt: "Belt" },
    wanted: { trainer: "t", power: "m", belt: "b" },
    raw: {
      trainer: { watts: 177, rpm: 75 },
      power: { watts: 183, rpm: 81 },
      belt: { hr: 129 },
    },
    watts: 177,
    rpm: 81,
    hr: 129,
    kph: 20,
    sources: { watts: "trainer", rpm: "power", hr: "belt", kph: "trainer" },
    features: { erg: true, resistance: true, grade: true },
    owner: false,
  });
  const calls = [];
  const starts = [];
  for (const op of ["status", "route", "control"]) {
    await w.route("**/api/" + op, async (r) => {
      const params = r.request().postDataJSON();
      if (op === "route") {
        Object.assign(state.route, params);
        if (state.route.mode === "match" && state.route.watts === "trainer") state.route.watts = "power";
        state.sources.watts = state.route.watts;
        state.watts = state.raw[state.route.watts].watts;
      }
      if (op === "control") {
        if (params.watts !== null) {
          assert.equal(
            params.start,
            !state.owner,
            "Only Play can begin or resume",
          );
          if (params.start) starts.push(params.owner);
        }
        calls.push(params.watts);
        state.owner = params.watts !== null;
        if (!state.watts && state.owner)
          return r.fulfill({
            status: 400,
            json: { error: "Power signal lost" },
          });
      }
      await r.fulfill({ json: state });
    });
  }
  await b(/START WORKOUT/).click();
  await survey.getByRole("button", { name: "Skip" }).click();
  await waitText(/Current power/i);
  await waitText(/^177\s*W$/);
  await click("PLAY");
  await clickWait(w, "PAUSE");
  await w.waitForTimeout(1200);
  await shot("ride");
  await key("Tab", ["shift"]);
  await clickWait(w, "Plex Control");
  assert.equal(
    (await w.evaluate(() => window.aero.displays())).mediaFocus,
    true,
  );
  await key("Up");
  assert.equal(
    await media.evaluate(() => document.querySelector("video").volume),
    0.55,
  );
  assert.ok((await body()).includes("100%"));
  await key("Space");
  assert.equal(
    await media.evaluate(() => document.querySelector("video").paused),
    true,
  );
  await key("Tab", ["shift"]);
  await clickWait(w, "Workout Control");
  await key("Up");
  assert.ok((await body()).includes("105%"));
  await key("Q");
  await w.getByRole("dialog").waitFor();
  await w.waitForTimeout(250);
  assert.equal(calls.at(-1), null);
  await navigate("rb", true);
  assert.ok(
    await w
      .getByLabel("Interval countdown sounds")
      .evaluate((el) => document.activeElement === el),
  );
  await navigate("a", true);
  assert.equal(
    await w.getByLabel("Interval countdown sounds").isChecked(),
    false,
  );
  await navigate("down", true);
  await navigate("right", true);
  assert.equal(await w.getByLabel("Power display").inputValue(), "3");
  await navigate("b", true);
  await clickWait(w, "PLAY");
  assert.equal(calls.at(-1), null);
  await key("Q");
  await w.getByRole("dialog").waitFor();
  await w.route("**/api/scan", (r) => {
    const { on } = r.request().postDataJSON();
    state.scanning = on;
    state.found = {
      spare: {
        name: "Spare strap",
        source: "Live",
        roles: ["belt"],
        rssi: -57,
      },
      nearby: { name: "Nearby TV", source: "Live", roles: [] },
    };
    return r.fulfill({ json: state });
  });
  await w.route("**/api/connect", (r) => {
    assert.equal(state.owner, false);
    if (r.request().postDataJSON().address === "pedals") {
      assert.equal(r.request().postDataJSON().kind, "powerB");
      state.wanted.powerB = "pedals";
      state.devices.powerB = "Pedals";
      state.raw.powerB = {watts:197, rpm:78};
      return r.fulfill({json:state});
    }
    assert.deepEqual(r.request().postDataJSON(), {
      kind: "belt",
      address: "spare",
    });
    state.wanted.belt = "spare";
    state.devices.belt = "Spare strap";
    return r.fulfill({ json: state });
  });
  await click("Scan Bluetooth");
  await waitText("Spare strap");
  assert.ok(!(await body()).includes("Nearby TV"));
  await click("Replace Heart rate with Spare strap");
  await waitText("Live · Spare strap");
  assert.equal(calls.at(-1), null);
  // The scan went on, and hears a sensor that woke up late.
  await waitText("Scanning Bluetooth…");
  state.found.pedals = {name:"Pedals",source:"Live",roles:["power"],rssi:-55};
  await click("Connect Pedals");
  await waitText("197 W");
  await click("Stop scan");
  await clickWait(w, "Scan Bluetooth");
  await w.getByLabel("Power source", {exact:true}).selectOption("powerB");
  await click("Use this meter for PowerMatch");
  await w.waitForFunction(() =>
    document.querySelector('[aria-label="Trainer control"]').value === "match" &&
    document.querySelector('[aria-label="Power source"]').value === "powerB"
  );
  await shot("comparison");
  const response = w.getByLabel("PowerMatch response", { exact: true });
  assert.equal(await response.inputValue(), "balanced");
  for (const mode of ["smooth", "responsive", "balanced"]) {
    await response.selectOption(mode);
    await w.waitForFunction(
      (m) => JSON.parse(localStorage.getItem("aero:route"))?.sensitivity === m,
      mode,
    );
    assert.equal(state.route.watts, "powerB");
  }
  await w.getByLabel("Power source", {exact:true}).selectOption("power");
  await w.waitForFunction(
    () =>
      document.querySelector('[aria-label="Power source"]').value === "power",
  );
  await w.getByLabel("Cadence source", { exact: true }).selectOption("power");
  await w.waitForTimeout(400);
  await click("Stay paused");
  await clickWait(w, "PLAY");
  const n = calls.length;
  await w.waitForTimeout(1200);
  assert.equal(n, calls.length);
  await click("PLAY");
  await w.waitForTimeout(1450);
  state.watts = null;
  await waitText("Power signal lost");
  await clickWait(w, "PLAY");
  await waitText("WAITING FOR POWER");
  assert.equal(calls.at(-1), null);
  assert.equal(starts.length, 2);
  const paused = calls.length;
  state.watts = 183;
  await w.waitForTimeout(1800);
  assert.equal(
    calls.length,
    paused,
    "A returning meter must not resume a ride",
  );
  // Reload after a power stop to simulate a renderer restart. Changing the
  // athlete profile must leave the saved ride and its targets untouched.
  await w.reload();
  await waitText("Interrupted ride");
  await click("Athlete Profile");
  await w.locator('input[name="ftp"]').fill("250");
  await click("Save profile");
  await waitText("Athlete profile saved");
  await click("Resume paused");
  await waitText("Confirm FTP 235 W");
  assert.ok((await body()).includes("105%"));
  assert.equal(calls.length, paused);
  await click("Quick settings");
  await click("End ride");
  await click("Confirm end");
  await click("Save ride locally");
  await clickWait(w, "Export FIT");
  const recordings = await w.evaluate(async () => {
    const api = async (action, id) =>
      await (
        await fetch("/api/record", {
          method: "POST",
          headers: { "X-Aero": "1", "Content-Type": "application/json" },
          body: JSON.stringify({ action, id }),
        })
      ).json();
    const records = await api("logs", "");
    return {
      ride: await api("get", records[0].id),
      pending: await api("get", "pending"),
      count: records.length,
    };
  });
  await waitText("Sensor CSV");
  assert.equal(recordings.count, 1);
  assert.ok(recordings.ride.samples.some(row => row[7].meters.powerB?.watts === 197 && row[7].meters.power.watts === 183));

  assert.equal(recordings.ride.log.ftp, 235);
  const fit = await w.evaluate(async (id) => {
    const res = await fetch("/api/fit", {
      method: "POST",
      headers: { "X-Aero": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    return atob((await res.json()).fit).slice(8, 12);
  }, recordings.ride.log.id);
  assert.equal(fit, ".FIT");
  await click("Settings");
  await w
    .getByLabel("Intervals.icu API key", { exact: true })
    .fill("fixture-icu");
  await click("Athlete Profile");
  let upload;
  await w.route("**/api/upload", (r) => {
    upload = r.request().postDataJSON();
    return r.fulfill({ json: { duplicate: false } });
  });
  await click("Upload to Intervals.icu");
  await waitText("Uploaded to Intervals.icu");
  assert.equal(upload.key, "fixture-icu");
  assert.match(upload.tcx, /<Watts>177<\/Watts>/);
  assert.match(upload.tcx, /<Watts>183<\/Watts>/);
  assert.doesNotMatch(upload.tcx, /<Watts>197<\/Watts>|Pedals/);
  assert.doesNotMatch(
    readFileSync(join(dir, "diagnostics.jsonl"), "utf8"),
    /fixture-key|fixture-icu|Only 45 minutes|Indoor Bike/,
  );
  assert.equal(recordings.pending, null);
  assert.ok(
    recordings.ride.samples.every(
      (row) =>
        row[7].meter === 183 &&
        row[7].trainer === 177 &&
        row[7].cadenceSource === "power",
    ),
  );
  assert.deepEqual(
    [...new Set(recordings.ride.samples.map((x) => x[1]))],
    [177, 183],
  );
  console.log(
    "recorded",
    recordings.ride.samples.length,
    "active seconds. Quick settings, loss, power selection, Plex control and workout focus passed",
  );
  await w.evaluate(() => window.aero.closeMedia());
  await w.evaluate(async ({ workout, samples }) => {
    const r = await fetch("/api/record", {
      method: "POST",
      headers: { "X-Aero": "1", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "put",
        id: "pending",
        data: {
          workout,
          samples,
          intervals: workout.intervals,
          elapsedSec: workout.durationSec,
          intensityPct: 100,
          ftp: 200,
        },
      }),
    });
    if (!r.ok) throw Error("Could not prepare recovery checkpoint");
  }, recordings.ride);
  // A workout that the plan stretched to 60 minutes isn't in the library by that id.
  const day = await w.evaluate(async () => {
    const day = new Date().toLocaleDateString("sv");
    const { plans } = await window.aero.readProfile();
    await window.aero.savePreference("plans", { ...plans, [day]: "w-z2-flush-45@60" });
    return day;
  });
  await w.reload();
  await waitText("Interrupted ride");
  assert.equal(await w.getByText("Resume paused").count(), 0);
  await click("Settings");
  await w
    .getByLabel("Intervals.icu API key", { exact: true })
    .fill("fixture-icu");
  let attempts = 0;
  await w.route("**/api/upload", (r) => {
    assert.equal(r.request().postDataJSON().key, "fixture-icu");
    attempts++;
    return attempts === 1
      ? r.fulfill({ status: 400, json: { error: "Simulated outage" } })
      : r.fulfill({ json: { duplicate: false } });
  });
  await click("Today's Coach");
  await click("Save recorded ride");
  await click("Save ride & sync to Intervals.icu");
  await waitText("sync queued");
  await waitText("2 Sessions Logged");
  await click("Calendar");
  await click("Upload previous rides (1)");
  await waitText("Uploaded to Intervals.icu");
  assert.equal(attempts, 2);
  assert.equal(await b("Upload previous rides").count(), 0);
  await click("Month & history");
  assert.match(await w.getByRole("button", { name: day, exact: true }).innerText(), /Aerobic Flush/);
  assert.equal(calls.length, paused);
  console.log(
    "Paused recovery, original FTP, completed checkpoint and save without control passed",
  );
  assert.deepEqual(
    httpFailures,
    [
      ["/api/coach", 400],
      ["/api/control", 400],
      ["/api/upload", 400],
    ],
    "Only the simulated quota, power loss and upload errors are expected",
  );
  assert.deepEqual(errors, []);
} finally {
  await app.close();
}
