import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, stat, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { writeFileAtomic } from "../../lib/io/atomic-write.mjs";

test("writes file content", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "atomic-"));
  const target = path.join(dir, "settings.json");
  await writeFileAtomic(target, '{"a":1}\n');
  assert.equal(await readFile(target, "utf8"), '{"a":1}\n');
});

test("creates parent directories", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "atomic-"));
  const target = path.join(dir, "nested", "deep", "config.json");
  await writeFileAtomic(target, "x");
  assert.equal(await readFile(target, "utf8"), "x");
});

test("replaces existing file", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "atomic-"));
  const target = path.join(dir, "f.json");
  await writeFileAtomic(target, "old");
  await writeFileAtomic(target, "new");
  assert.equal(await readFile(target, "utf8"), "new");
});

test("applies mode", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "atomic-"));
  const target = path.join(dir, "secret");
  await writeFileAtomic(target, "s3cret", { mode: 0o600 });
  const { mode } = await stat(target);
  assert.equal(mode & 0o777, 0o600);
});

test("preserves an existing target's mode when mode is omitted", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "atomic-"));
  const target = path.join(dir, "secret");
  await writeFile(target, "old", { mode: 0o600 });
  await writeFileAtomic(target, "new");
  assert.equal((await stat(target)).mode & 0o777, 0o600);
});

test("leaves no temp files behind", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "atomic-"));
  const target = path.join(dir, "f.json");
  await writeFileAtomic(target, "a");
  await writeFileAtomic(target, "b");
  const entries = await readdir(dir);
  assert.deepEqual(entries, ["f.json"]);
});

test("sweeps stale temp files but keeps fresh ones", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "atomic-"));
  const target = path.join(dir, "f.json");
  const stale = path.join(dir, ".f.json.deadbeefcafe.tmp");
  const fresh = path.join(dir, ".f.json.abc123abc123.tmp");
  const otherTarget = path.join(dir, ".g.json.deadbeefcafe.tmp");
  for (const temp of [stale, fresh, otherTarget]) {
    await writeFile(temp, "partial");
  }
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  await utimes(stale, twoHoursAgo, twoHoursAgo);
  await utimes(otherTarget, twoHoursAgo, twoHoursAgo);

  await writeFileAtomic(target, "a");

  const entries = await readdir(dir);
  assert.deepEqual(
    entries.sort(),
    [".f.json.abc123abc123.tmp", ".g.json.deadbeefcafe.tmp", "f.json"],
  );
});

test("cleans up temp file when write fails", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "atomic-"));
  // Target is a directory → rename fails; temp must be removed.
  const target = path.join(dir, "sub");
  await writeFileAtomic(path.join(target, "placeholder"), "x"); // creates dir "sub"
  await assert.rejects(writeFileAtomic(target, "boom"));
  const entries = await readdir(dir);
  assert.deepEqual(entries.sort(), ["sub"]);
});
