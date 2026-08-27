import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

import { runCli, seedKeychainConfig, withTempHome } from "../helpers.mjs";

const VALID_KEY = "fw_doctor_test_key_0000000000000000";

/** Write a global config with the given harness on/off states. */
async function writeHarnessConfig(home, harnesses) {
  await mkdir(path.join(home, ".fireconnect"), { recursive: true });
  await writeFile(
    path.join(home, ".fireconnect", "config.json"),
    JSON.stringify({ harnesses }, null, 2),
  );
}

describe("fireconnect doctor", () => {
  it("reports every check and exits 0 when a key resolves", async () => {
    await withTempHome("doctor-ok-", async (home) => {
      await seedKeychainConfig(home, VALID_KEY);
      await writeHarnessConfig(home, { claude: { enabled: true }, codex: { enabled: false } });

      const result = await runCli(["doctor"], { home });
      assert.equal(result.code, 0, `stderr: ${result.stderr}`);
      assert.match(result.stdout, /Node:/);
      assert.match(result.stdout, /Platform:/);
      assert.match(result.stdout, /FireConnect: v/);
      assert.match(result.stdout, /Secret backend:/);
      assert.match(result.stdout, /Key resolves:.*yes/);
      assert.match(result.stdout, /claude\s+on/);
      assert.match(result.stdout, /codex\s+off/);
    });
  });

  it("exits 1 and points at login when no key resolves", async () => {
    await withTempHome("doctor-nokey-", async (home) => {
      const result = await runCli(["doctor"], { home });
      assert.equal(result.code, 1);
      assert.match(result.stdout, /Key resolves:.*no/);
      assert.match(result.stdout, /fireconnect login/);
    });
  });

  it("--json emits the diagnostics report", async () => {
    await withTempHome("doctor-json-", async (home) => {
      await writeHarnessConfig(home, { claude: { enabled: true } });
      const result = await runCli(["doctor", "--json"], {
        home,
        env: { FIREWORKS_API_KEY: VALID_KEY },
      });
      assert.equal(result.code, 0, `stderr: ${result.stderr}`);
      const report = JSON.parse(result.stdout);
      assert.equal(report.ok, true);
      assert.equal(report.node, process.version.replace(/^v/, ""));
      assert.equal(typeof report.cliVersion, "string");
      assert.equal(typeof report.platform, "string");
      assert.equal(typeof report.keyStorage.backend, "string");
      assert.deepEqual(report.key, { ok: true, source: "env", reason: "" });
      assert.deepEqual(report.harnesses, [{ id: "claude", enabled: true }]);
    });
  });
});
