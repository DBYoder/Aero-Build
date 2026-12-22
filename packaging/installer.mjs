/** Packs the folder that package_app.py made into an installer: Setup for Windows, or a .deb
 * for Debian and Ubuntu. desktop/updates.ts installs newer ones from inside the app. */
import { copyFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { build } from "electron-builder";

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const windows = process.platform === "win32";
const release = "release/v" + read("package.json").version;
const output = join(release, "installer");
const artifactName = windows ? "Aero-Setup-x64.exe" : "Aero-Linux-x64.deb";

await build({
  prepackaged: join(release, windows ? "Windows-x64" : "Linux-x64"),
  x64: true,
  [windows ? "win" : "linux"]: [windows ? "nsis" : "deb"],

  config: {
    appId: "app.aero.trainer",
    productName: "Aero Trainer",
    electronVersion: read("node_modules/electron/package.json").version,
    directories: { output, buildResources: "packaging" },
    extraMetadata: {
      author: "Aero contributors",
      description: "Indoor training, smart trainers and dual-screen Plex",
      homepage: "https://github.com/VirgilOvid/Aero-Build",
    },
    icon: "icon.png",
    publish: null,
    executableName: "Aero",
    nsis: {
      artifactName,
      // For this user only, so neither Setup nor an update asks for an administrator.
      oneClick: true,
      perMachine: false,
      differentialPackage: false,
      // Rides, plan and profile stay when Aero is removed.
      deleteAppDataOnUninstall: false,
    },
    linux: {
      maintainer: "Aero contributors <noreply@github.com>",
      category: "Sports",
      synopsis: "Indoor cycling trainer",
      desktop: { entry: { Keywords: "Cycling;Bike;Training;ERG;Plex;", StartupWMClass: "aero-trainer" } },
    },
    deb: {
      artifactName,
      packageName: "aero-trainer",
      // Quick to test with. A release takes the time for a smaller file.
      compression: process.env.CI ? "xz" : "gz",
      // ANT+ sticks work without a command in the terminal.
      fpm: ["packaging/70-aero-ant.rules=/usr/lib/udev/rules.d/70-aero-ant.rules"],
    },
  },
});
copyFileSync(join(output, artifactName), join(release, artifactName));
rmSync(output, { recursive: true });
console.log(join(release, artifactName));
