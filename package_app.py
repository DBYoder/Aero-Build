"""Build a self-contained desktop directory and archive on Linux or Windows."""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

PACKAGE = json.loads(Path("package.json").read_text())
RELEASE = Path("release") / ("v" + PACKAGE["version"])
MODULES = [
    "account",
    "aero",
    "ant",
    "catalog",
    "coaching",
    "diagnostics",
    "htpc",
    "inputs",
    "sensors",
    "storage",
    "sync",
    "trainer",
]


def copy_runtime(service, runtime, windows):
    if runtime:
        shutil.copytree(
            runtime,
            service,
            ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "bin"),
        )
        for name in MODULES:
            shutil.copy2(name + ".py", service)
        shutil.copytree("dist", service / "dist")
        return
    args = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--onedir",
        "--name",
        "AeroService",
        "--distpath",
        "build/service",
        "--workpath",
        "build/bundler",
        "--specpath",
        ".",
        "--add-data",
        "dist:dist",
        "--collect-submodules",
        "bleak",
        "--collect-submodules",
        "openant",
        "--collect-submodules",
        "usb",
        "--collect-all",
        "libusb_package",
        "--collect-submodules",
        "winrt" if windows else "dbus_fast",
    ]
    if not windows:
        args.extend(["--collect-submodules", "Xlib"])
        sdl = next(
            (
                p
                for p in (
                    Path("/usr/lib/libSDL3.so.0"),
                    Path("/usr/lib/x86_64-linux-gnu/libSDL3.so.0"),
                )
                if p.is_file()
            ),
            None,
        )
        if sdl:
            args.extend(["--add-binary", str(sdl) + ":."])
    subprocess.run([*args, "aero.py"], check=True)
    shutil.copytree("build/service/AeroService", service, symlinks=True)


def build(options):
    for f in [
        "dist/index.html",
        "shell/desktop/main.js",
        "shell/desktop/preload.cjs",
        "shell/package.json",
        "icon.png",
    ]:
        if not Path(f).is_file():
            raise SystemExit("Run npm ci and npm run build first")
    windows = sys.platform == "win32" or bool(options.windows_runtime)
    if bool(options.windows_runtime) != bool(options.windows_electron):
        raise SystemExit(
            "Cross-packaging needs both the embedded Windows runtime and the matching Electron ZIP"
        )
    label = "Windows-x64" if windows else "Linux-x64"
    RELEASE.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=RELEASE) as tmp:
        folder = Path(tmp) / "Aero"
        if options.windows_electron:
            version = json.loads(
                Path("node_modules/electron/package.json").read_text()
            )["version"]
            checksum = json.loads(
                Path("node_modules/electron/checksums.json").read_text()
            )[f"electron-v{version}-win32-x64.zip"]
            digest = hashlib.file_digest(
                options.windows_electron.open("rb"), "sha256"
            ).hexdigest()
            if checksum != digest:
                raise SystemExit("Unexpected Electron checksum")
            with ZipFile(options.windows_electron) as archive:
                archive.extractall(folder)
        else:
            # Electron installs its runtime on first use. A clean build never launches it.
            subprocess.run(["node", "node_modules/electron/install.js"], check=True)
            shutil.copytree("node_modules/electron/dist", folder, symlinks=True)
        suffix = ".exe" if windows else ""
        (folder / ("electron" + suffix)).rename(folder / ("Aero" + suffix))
        (folder / "resources/default_app.asar").unlink(missing_ok=True)
        app = folder / "resources/app"
        app.mkdir(parents=True, exist_ok=True)
        meta = {key: PACKAGE[key] for key in ("name", "version", "main")}
        # Updates come from the repository that built this package. See desktop/updates.ts.
        if repo := os.environ.get("GITHUB_REPOSITORY"):
            meta["releases"] = repo
        if os.environ.get("GITHUB_REF_TYPE") == "tag":
            meta["release"] = os.environ["GITHUB_REF_NAME"]
        (app / "package.json").write_text(
            json.dumps(dict(**meta, productName="Aero Trainer")), encoding="utf8"
        )
        shutil.copytree("shell", app / "shell")
        shutil.copy2("icon.png", app)
        copy_runtime(app / "service", options.windows_runtime, windows)
        for doc in ["README.md", "RESEARCH.md"]:
            shutil.copy2(doc, folder)
        (folder / "docs").mkdir()
        for doc in ["coach.png", "ride.png", "sensor-tests.md"]:
            shutil.copy2(Path("docs") / doc, folder / "docs")
        (folder / "workouts").mkdir()
        for workout in Path("workouts").glob("TEST-ERG-*.zwo"):
            shutil.copy2(workout, folder / "workouts")
        if not windows:
            for f in ["70-aero-ant.rules", "install-linux.sh", "install-plex-htpc.sh"]:
                shutil.copy2(Path("packaging") / f, folder)
        if not options.unpacked:
            archive_name = "Aero-" + label + (".zip" if windows else ".tar.gz")
            out = Path(tmp) / archive_name
            if windows:
                with ZipFile(out, "w", ZIP_DEFLATED, compresslevel=6) as z:
                    for p in sorted(folder.rglob("*")):
                        if p.is_file():
                            z.write(p, p.relative_to(tmp))
                with ZipFile(out) as z:
                    assert z.testzip() is None
            else:
                with tarfile.open(out, "w:gz", compresslevel=6) as z:
                    z.add(folder, arcname="Aero")
            out.replace(RELEASE / archive_name)
            print(RELEASE / archive_name, flush=True)
        destination = RELEASE / label
        if destination.exists():
            destination.rename(Path(tmp) / "previous-build")
        folder.rename(destination)
        print(destination, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--windows-runtime", type=Path)
    parser.add_argument("--windows-electron", type=Path)
    parser.add_argument("--unpacked", action="store_true")
    build(parser.parse_args())
