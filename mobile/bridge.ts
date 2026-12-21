// Android stand-in for window.aero (desktop/preload.cts). Plex, displays,
// updates and the OS key vault are desktop features: the config below turns
// the Plex controls off, and actions a rider can trigger say they are missing.
const missing = (what: string) => () =>
  Promise.reject(new Error(`${what} is not available on Android yet`));
const done = () => Promise.resolve();

export function installBridge(target: Record<string, unknown>) {
  target.aero = {
    platform: "android",
    displays: () =>
      Promise.resolve({
        displays: [],
        config: { plexEnabled: false, diagnostics: false },
        open: false,
      }),
    listen: () => () => {},
    // The WebView keeps localStorage, so the profile is already there.
    readProfile: () => Promise.resolve({}),
    savePreference: () => Promise.resolve(true),
    secrets: () => Promise.resolve({}),
    save: missing("Saving provider keys"),
    ride: done,
    uiError: done,
    recordShortcut: done,
    media: done,
    configure: missing("Display settings"),
    open: missing("Plex"),
    closeMedia: done,
    toggle: missing("Plex"),
    screen: missing("Display placement"),
    identify: missing("Display identification"),
    diagnostics: missing("Diagnostics export"),
    checkUpdates: missing("In-app updates"),
    downloadUpdate: missing("In-app updates"),
    installUpdate: missing("In-app updates"),
    openReleases: missing("GitHub Releases"),
    openRidesFolder: missing("The rides folder"),
  };
}
