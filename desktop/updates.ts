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
      !row.assets?.some(
        (a: { name: string }) => a.name === "Aero-Linux-x64.tar.gz",
      )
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
