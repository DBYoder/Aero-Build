import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  activateRelease,
  managedInstall,
  installedRelease,
  newerLinuxBuild,
  releaseAsset,
  verifyAndExtract,
} from "../shell/desktop/updates.js";

const name = "Aero-Linux-x64.tar.gz";
const tag = "v0.4.5-build.2";
const asset = {
  name,
  state: "uploaded",
  digest: "sha256:" + "1".repeat(64),
  size: 4,
};
const release = { tag_name: tag, assets: [asset] };
function temporary(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), "aero-test-update-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test("Only the offered Linux release with an uploaded, verifiable asset is accepted", () => {
  assert.equal(releaseAsset(release, tag).size, 4);
  for (const row of [
    { ...release, draft: true },
    { ...release, tag_name: "v0.4.5-build.3" },
    ...[
      { name: "Aero-source.zip" },
      { digest: "" },
      { state: "new" },
      { size: 0 },
    ].map((x) => ({ ...release, assets: [{ ...asset, ...x }] })),
  ])
    assert.throws(() => releaseAsset(row, tag));
});
test("Truncated and corrupt downloads stop before extraction", async (t) => {
  const dir = temporary(t);
  fs.writeFileSync(join(dir, name), "bad");
  await assert.rejects(verifyAndExtract(dir, tag, asset), /Incomplete/);
  fs.writeFileSync(join(dir, name), "bad!");
  await assert.rejects(verifyAndExtract(dir, tag, asset), /Digest mismatch/);
  assert.deepEqual(fs.readdirSync(dir), [name]);
});
test("A same-version rebuild is remembered and not offered again", (t) => {
  const dir = temporary(t);
  fs.writeFileSync(join(dir, ".release-tag"), tag);
  assert.equal(installedRelease(dir, "0.4.4"), "0.4.4");
  assert.equal(newerLinuxBuild([release], installedRelease(dir, "0.4.5")), "");
});
test("An unmanaged copy cannot activate a staged release", (t) => {
  const dir = temporary(t);
  const exe = join(dir, process.platform === "win32" ? "Aero.exe" : "Aero");
  fs.writeFileSync(exe, "portable");
  assert.equal(managedInstall(dir, exe), false);
  assert.throws(
    () => activateRelease(dir, exe, join(dir, "staging"), () => assert.fail()),
    /Installation changed/,
  );
  assert.equal(fs.readFileSync(exe, "utf8"), "portable");
});

// Only the Linux installer uses an atomic directory symlink swap.
test(
  "Linux activation rejects unrelated copies and rolls back failed relaunches",
  {
    skip: process.platform !== "linux" && "Linux managed installs only",
  },
  (t) => {
    const dir = temporary(t),
      old = join(dir, "version-old"),
      stage = join(dir, "staging"),
      next = join(stage, "Aero"),
      exe = join(old, "Aero");
    fs.mkdirSync(old);
    fs.mkdirSync(next, { recursive: true });
    fs.writeFileSync(exe, "old");
    fs.writeFileSync(join(next, "Aero"), "new");
    fs.symlinkSync(old, join(dir, "current"));
    assert.equal(managedInstall(dir, exe), true);
    assert.throws(
      () =>
        activateRelease(dir, join(next, "Aero"), stage, () => assert.fail()),
      /Installation changed/,
    );
    assert.throws(
      () =>
        activateRelease(dir, exe, stage, () => {
          throw Error("restart failed");
        }),
      /restart failed/,
    );
    assert.equal(managedInstall(dir, exe), true);
    activateRelease(dir, exe, stage, (path) => {
      assert.equal(managedInstall(dir, path), true);
      assert.equal(fs.readFileSync(path, "utf8"), "new");
    });
    assert.equal(fs.readFileSync(exe, "utf8"), "old");
    assert.equal(managedInstall(dir, exe), false);
  },
);
