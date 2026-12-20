import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const repo = "VirgilOvid/Aero-Build";
const endpoint = "repos/" + repo + "/releases?per_page=100";
export const releasesUrl = "https://github.com/" + repo + "/releases";
const run = promisify(execFile);

function version(tag: string) {
  const parts = /^v?(\d+)\.(\d+)\.(\d+)(?:-build\.(\d+))?$/.exec(tag);
  return parts?.slice(1).map((n) => Number(n || 1));
}

export function newerLinuxBuild(rows: any[], installed: string) {
  let best = version(installed);
  if (!best) throw Error("Unrecognized version");
  let latest = "";
  let found = false;
  for (const row of rows) {
    const v = version(row.tag_name);
    if (
      !v ||
      row.draft ||
      !row.assets?.some((a: { name: string }) => a.name === archiveName)
    )
      continue;
    found = true;
    const i = v.findIndex((n, i) => n !== best![i]);
    if (i >= 0 && v[i] > best[i]) {
      best = v;
      latest = row.tag_name;
    }
  }
  if (!found) throw Error("No Linux releases");
  return latest;
}

export async function checkLinuxUpdate(installed: string) {
  // Let GitHub CLI handle private repository authentication when available.
  // Never read tokens or pass Intervals.icu or coach credentials.
  try {
    const { stdout } = await run(
      "gh",
      ["api", "--hostname", "github.com", endpoint],
      {
        timeout: 10000,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, GH_PROMPT_DISABLED: "1" },
      },
    );
    return { latest: newerLinuxBuild(JSON.parse(stdout), installed) };
  } catch {
    try {
      const response = await fetch("https://api.github.com/" + endpoint, {
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok)
        return { latest: newerLinuxBuild(await response.json(), installed) };
      if ([401, 403, 404].includes(response.status))
        return {
          error:
            "GitHub access required. Sign in with GitHub CLI or open Releases in your browser.",
        };
    } catch {}
    return {
      error:
        "Could not check Linux releases. Check your connection and try again.",
    };
  }
}

const archiveName = "Aero-Linux-x64.tar.gz";

export function installedRelease(dir: string, appVersion: string) {
  try {
    const tag = fs.readFileSync(path.join(dir, ".release-tag"), "utf8").trim();
    if (version(tag) && tag.replace(/^v/, "").split("-")[0] === appVersion)
      return tag;
  } catch {}
  return appVersion;
}

// Only the launcher installed by install-linux.sh participates in updates.
// A portable copy must never silently replace another installation.
export function managedInstall(dest: string, exe: string) {
  const link = path.join(dest, "current");
  try {
    return (
      fs.lstatSync(link).isSymbolicLink() &&
      fs.realpathSync(path.join(link, "Aero")) === fs.realpathSync(exe)
    );
  } catch {
    return false;
  }
}

export function releaseAsset(row: any, expectedTag: string) {
  if (!version(expectedTag) || row?.tag_name !== expectedTag || row.draft)
    throw Error("Release changed");
  const asset = row.assets?.find((a: any) => a.name === archiveName);
  if (
    asset?.state !== "uploaded" ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0
  )
    throw Error("Missing release digest");
  return { size: Number(asset.size), digest: String(asset.digest) };
}

export async function verifyAndExtract(
  folder: string,
  tag: string,
  asset: { size: number; digest: string },
) {
  const file = path.join(folder, archiveName);
  if (fs.statSync(file).size !== asset.size) throw Error("Incomplete download");
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  if ("sha256:" + hash.digest("hex") !== asset.digest)
    throw Error("Digest mismatch");

  await run(
    "tar",
    [
      "-xzf",
      file,
      "--no-same-owner",
      "--no-same-permissions",
      "-C",
      folder,
      "Aero",
    ],
    {
      timeout: 120000,
      env: { ...process.env, TAR_OPTIONS: "" },
    },
  );
  const dir = path.join(folder, "Aero");
  const resources = path.join(dir, "resources/app");
  const meta = JSON.parse(
    fs.readFileSync(path.join(resources, "package.json"), "utf8"),
  );
  if (
    meta.name !== "aero-trainer" ||
    meta.version !== tag.replace(/^v/, "").split("-")[0]
  )
    throw Error("Wrong package");
  fs.accessSync(path.join(dir, "Aero"), fs.constants.X_OK);
  fs.accessSync(path.join(resources, "service/AeroService"), fs.constants.X_OK);
  fs.accessSync(
    path.join(resources, "shell/desktop/main.js"),
    fs.constants.R_OK,
  );
  fs.writeFileSync(path.join(dir, ".release-tag"), tag, { flag: "wx" });
  fs.unlinkSync(file);
}

export function updateFailure(err: unknown) {
  // Avoid exposing CLI output or signed download URLs in the renderer.
  const e = err as NodeJS.ErrnoException & { stderr?: string };
  if (e.code === "ENOSPC" || e.stderr?.includes("No space left on device"))
    return "Free some disk space, then try the download again.";
  if (e.code === "ENOENT" && e.syscall === "spawn gh")
    return "Install GitHub CLI and sign in to access private releases.";
  if (e.code === "ENOENT" && e.syscall === "spawn tar")
    return "Install tar to unpack the Linux update.";
  if (
    [
      "Incomplete download",
      "Digest mismatch",
      "Missing release digest",
      "Wrong package",
    ].includes(e.message)
  )
    return "Update verification failed. Check for updates again before retrying.";
  return "Could not prepare the update. Check your connection and GitHub CLI access, then retry.";
}

// The renderer cannot supply a URL, path or shell command. Recheck the tag
// against GitHub before downloading and pin the digest before extraction.
export async function stageRelease(
  dest: string,
  tag: string,
  signal: AbortSignal,
) {
  if (!version(tag)) throw Error("Invalid release");
  const env = { ...process.env, GH_PROMPT_DISABLED: "1" };
  const { stdout } = await run(
    "gh",
    [
      "api",
      "--hostname",
      "github.com",
      "repos/" + repo + "/releases/tags/" + tag,
    ],
    { env, signal, timeout: 15000 },
  );
  const asset = releaseAsset(JSON.parse(stdout), tag);
  const folder = fs.mkdtempSync(path.join(dest, ".download-"));
  try {
    await run(
      "gh",
      [
        "release",
        "download",
        tag,
        "--repo",
        "github.com/" + repo,
        "--pattern",
        archiveName,
        "--dir",
        folder,
      ],
      { env, signal, timeout: 600000 },
    );
    await verifyAndExtract(folder, tag, asset);
    signal.throwIfAborted();
    return folder;
  } catch (err) {
    fs.rmSync(folder, { recursive: true, force: true });
    throw err;
  }
}

export function activateRelease(
  dest: string,
  exe: string,
  folder: string,
  restart: (exe: string) => void,
) {
  if (!managedInstall(dest, exe)) throw Error("Installation changed");
  const current = path.join(dest, "current");
  const previous = fs.readlinkSync(current);
  const id = randomUUID();
  const next = path.join(dest, "version-" + id);
  const link = path.join(dest, ".current-" + id);
  const staged = path.join(folder, "Aero");
  const replace = (target: string) => {
    fs.symlinkSync(target, link);
    fs.renameSync(link, current);
  };
  fs.renameSync(staged, next);
  try {
    replace(next);
    try {
      restart(path.join(next, "Aero"));
    } catch (err) {
      replace(previous);
      throw err;
    }
  } catch (err) {
    if (managedInstall(dest, exe)) fs.renameSync(next, staged);
    throw err;
  } finally {
    fs.rmSync(link, { force: true });
  }
}
