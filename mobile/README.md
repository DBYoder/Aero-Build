# Android spike

A first Android build of Aero. It runs the existing React UI in a Capacitor app, with a TypeScript port of the Bluetooth parts of the Python hardware service. See [docs/android-plan.md](../docs/android-plan.md) for the plan this follows.

## What works

- **Bluetooth scan and connect** for an FTMS trainer, up to three Cycling Power meters, a heart rate strap, and speed and cadence sensors. Assigned sensors reconnect after a dropout.
- **Per-metric source routing**, exactly as on the desktop.
- **Trainer modes:** ERG, PowerMatch, grade, resistance and Free ride.
- **The same safety rules as the desktop:** only Play starts control, a late heartbeat never reapplies resistance, and a 4-second watchdog releases the trainer.
- **PowerMatch,** as in desktop 0.4.10: the three response profiles, time-aligned power, and a learned correction that lasts for one ride with the same trainer and meter.
- **Ride recordings,** stored in the app's database. The first builds kept them in `localStorage`, which filled up during the second hour-long ride. Those rides move over at the first start.
- **Workout library:** **Import Domestique** downloads about 19 MB, once, and keeps about 4,000 workouts on the phone for offline use. **Import ZWO / ERG / MRC** opens the Android file picker. Both read files exactly as the desktop does. Importing Domestique waits until you pause the ride.
- **Intervals.icu:** profile, wellness and activity import, and ride upload. As on the desktop, finished rides upload by themselves unless you turn that off in Athlete Profile.
- **Portrait and landscape,** on phones and tablets. Portrait has a bottom bar, landscape a side rail, and the ride screen has a layout for each. Turning the phone never restarts a ride.
- **Back** closes the open sheet or dialog, then returns to the previous screen. During a ride it pauses, releases the trainer and opens Quick settings, so it can't end a ride or leave the app by accident.
- **While riding,** the screen stays on and the system bars hide. Swipe from an edge to see them.
- **Saved API keys,** encrypted with a key in the Android Keystore and left out of backups.

## Not yet

- **Missing features:** FIT export, the coach providers, ANT+, Zwift controllers and Plex. The app says so when you try them.
- **Background rides:** control runs in the WebView, so the ride screen keeps the display on and the app must stay in front. If you switch apps, Android may slow or freeze the WebView's timers. If they only slow down, the watchdog releases the trainer. If they freeze completely, the trainer holds its last target until you come back. Which one happens needs testing on a phone.
- **Backup:** rides and workouts exist only on the phone. Uninstalling the app deletes them.
- **Swapping a sensor:** the desktop keeps the old sensor until its replacement is ready. The app disconnects the old one first.

## How it fits together

| File | Role |
| --- | --- |
| `install.ts` | Entry for `vite build --mode mobile`. Installs the in-app service before the UI starts. |
| `service.ts` | The same operations and response shapes as `aero.py`, so `api()` in `services.mjs` works unchanged. |
| `trainer.ts` | Port of `trainer.py`: routing, setup, reconnects, control and watchdog. |
| `powermatch.ts`, `protocol.ts` | Ports of `sensors.py` and the packet parsers. |
| `capacitor-radio.ts` | Bluetooth through `@capacitor-community/bluetooth-le`. |
| `intervals.ts` | Intervals.icu requests, from `aero.py`, through Capacitor's native HTTP client. |
| `KeyVault.java`, `KeyVaultPlugin.java` | Encrypted storage for API keys (in `android/app/src/main`). |
| `bridge.ts` | Android stand-in for the desktop's `window.aero`. |
| `DevicePlugin.java` | Splash screen, system bars, keeping the screen on, and touch feedback. |
| `../platform.mjs`, `../back.mjs` | Whether this is the Android build, and who handles the Back button. |
| `../AndroidShell.jsx` | App bar, navigation bar and rail, and sheets. |
| `../MobileRide.jsx` | The ride screen. `WorkoutHUD.jsx` still holds all ride state. |
| `store.ts` | The on-device database (IndexedDB). A write saves every change or none. |
| `records.ts` | Ride recordings, and the move out of `localStorage`. |
| `catalog.ts` | Port of `catalog.py`: the Domestique download, and ZWO, ERG and MRC files. |

The desktop build doesn't include any of this. `main.tsx` loads `install.ts` only in mobile mode, and Vite drops the Android branches of shared screens. Both orientations use one set of elements, placed by the media queries in the Android section of `styles.css`.

## Tests

- `npm test` runs `tests/mobile-*.test.mjs`. They replay `tests/vectors/*.json`, which hold outputs of the Python `PowerMatch`, `PowerBuffer`, packet parsers, workout file parsers and heart rate handling, plus three whole PowerMatch rides through the Python `Trainer`. They also repeat the Python control and routing tests against fake Bluetooth links.
- `python -m unittest discover -s tests` fails if the vectors fall out of date with the Python code. Regenerate them with `python tests/test_vectors.py`.
- `npm run check:mobile` type-checks this folder.
- `cd android && ./gradlew :app:connectedDebugAndroidTest` tests key storage, ride storage, the library download, the file picker, both orientations and the Back button on a connected phone or emulator. It needs internet access, and it deletes any keys saved in the app. CI runs it on an emulator and attaches screenshots to the run.

`CapacitorHttp` is enabled in `capacitor.config.json`, so `fetch` streams through Android's own HTTP client. GitHub's archive server doesn't allow requests from a web page.

Capacitor's logging is off (`loggingBehavior` in `capacitor.config.json`), because it prints request headers, API keys included.

## Build

**From CI:** the Android debug APK workflow (`.github/workflows/android.yml`) builds an APK for pull requests to `main`, and for pushes to `main` and `claude/android-*` branches. Download `aero-android-debug` from the run's artifacts; artifacts are kept for 90 days. The run's Inspect APK step prints the package, SDK levels, permissions and bundled web files, and fails if the web app or the Bluetooth plugin is missing. On a fork, enable workflows first, under the Actions tab.

**Locally:** you need Node 24, JDK 21 and the Android SDK, for example from Android Studio.

```sh
npm ci
npm run android:sync          # build the UI in mobile mode and copy it into android/
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

To install, run `adb install -r app-debug.apk`, or copy the file to the phone and allow installs from that source.

## Hardware test plan

Use one phone, one trainer and one power meter. Record:
- phone model and Android version
- trainer and meter models and firmware
- the time from scan to first live reading
- any failures

1. **Scan and assign.** Open **Devices & Plex**, scan, and assign the trainer, meter and heart rate strap. Check that the live readings and source names are right.
2. **ERG.** Ride Trainer Check 15 in ERG with trainer power. Does each change settle, and does pause release the trainer?
3. **Meter power.** Repeat with the meter selected for power, then with **Use this meter for PowerMatch**. Compare with the desktop's A/B/C runs in [docs/sensor-tests.md](../docs/sensor-tests.md).
4. **Reconnect.** Turn the meter off for 10 seconds mid-ride, then back on. The ride should pause, and the meter should reconnect.
5. **Leave the app.** Switch away for 10 seconds, then come back. Note whether the trainer released or held its target while you were away, and check that Play resumes cleanly.
6. **Recording.** Check that the ride appears in the ride history.
