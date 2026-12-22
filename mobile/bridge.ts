// Android stand-in for window.aero (desktop/preload.cts). Plex, displays,
// and updates are desktop features: the config below turns the Plex controls
// off, and actions a rider can trigger say they are missing.
const missing = (what: string) => () =>
  Promise.reject(new Error(`${what} is not available on Android yet`));
const done = () => Promise.resolve();

/** KeyVaultPlugin.java: one encrypted text, kept by the Android Keystore. */
export interface KeyVault {
  get(): Promise<{ value: string | null }>;
  set(options: { value: string }): Promise<void>;
  clear(): Promise<void>;
}

/** DevicePlugin.java. */
export interface Device {
  ready(): Promise<void>;
  ride(options: { active: boolean }): Promise<void>;
  haptic(options: { kind: "tap" | "confirm" }): Promise<void>;
  status(options: RideStatus): Promise<void>;
  /** An ANT+ trainer comes with the message that releases it, in Base64. */
  hold(options: { address: string; message?: string }): Promise<void>;
  letGo(): Promise<void>;
}

/** The ride notification. */
export interface RideStatus {
  running: boolean;
  title: string;
  text: string;
}

export function installBridge(
  target: Record<string, unknown>,
  vault: KeyVault | null = null,
  device: Device | null = null,
) {
  target.aero = {
    platform: "android",
    displays: () =>
      Promise.resolve({
        displays: [],
        config: { plexEnabled: false, diagnostics: false },
        vault: vault !== null,
        open: false,
      }),
    listen: () => () => {},
    // The WebView keeps localStorage, so the profile is already there.
    readProfile: () => Promise.resolve({}),
    savePreference: () => Promise.resolve(true),
    secrets: async () => {
      const saved = await vault?.get();
      return saved?.value ? JSON.parse(saved.value) : {};
    },
    // As in desktop/main.ts: null forgets the keys, false means no vault.
    save: async (data: unknown) => {
      if (data === null) await vault?.clear();
      else if (!vault) return false;
      else await vault.set({ value: JSON.stringify(data) });
      return true;
    },
    ride: (active: boolean) => device?.ride({ active }) ?? done(),
    ready: () => device?.ready() ?? done(),
    haptic: (kind: "tap" | "confirm") => device?.haptic({ kind }) ?? done(),
    rideStatus: (status: RideStatus) => device?.status(status) ?? done(),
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
