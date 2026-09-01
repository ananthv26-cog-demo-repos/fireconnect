import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { userSettingsPath } from "../../lib/harnesses/claude/core.mjs";
import { opencodeConfigPath } from "../../lib/harnesses/opencode/core.mjs";
import { globalConfigPath } from "../../lib/config/global-config.mjs";
import { runFireconnect } from "../helpers.mjs";

async function pathExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

/** A home with Claude and OpenCode routed through Fireworks. */
async function connectedHome(prefix) {
  const home = await mkdtemp(path.join(os.tmpdir(), `fc-off-${prefix}-`));
  await mkdir(path.join(home, ".claude"), { recursive: true });
  await mkdir(path.join(home, ".config/opencode"), { recursive: true });

  const claudeOriginal = JSON.stringify({ env: { ANTHROPIC_API_KEY: "sk-ant-original" } });
  await writeFile(userSettingsPath(home), claudeOriginal);
  const opencodeOriginal = `${JSON.stringify({ model: "openai/gpt-4" }, null, 2)}\n`;
  await writeFile(opencodeConfigPath(home), opencodeOriginal);

  await runFireconnect(["claude", "on", "--api-key", "fw_test_key_12345"], { HOME: home });
  await runFireconnect(["opencode", "on", "--api-key", "fw_test_key_12345"], { HOME: home });

  return { home, opencodeOriginal };
}

describe("off", () => {
  it("restores every connected harness and keeps FireConnect installed", async () => {
    const { home, opencodeOriginal } = await connectedHome("restore");

    const result = await runFireconnect(["off"], { HOME: home });
    assert.equal(result.code, 0);
    assert.match(result.stdout, /Claude Code\s+restored/);
    assert.match(result.stdout, /OpenCode\s+restored/);

    const claude = JSON.parse(await readFile(userSettingsPath(home), "utf8"));
    assert.equal(claude.env.ANTHROPIC_API_KEY, "sk-ant-original");
    assert.equal(await readFile(opencodeConfigPath(home), "utf8"), opencodeOriginal);

    // The whole point of `off` over `uninstall`: state survives, so the next
    // `<harness> on` needs neither a login nor a mapping wizard.
    assert.equal(await pathExists(globalConfigPath(home)), true);
    assert.equal(await pathExists(path.join(home, ".fireconnect")), true);

    const status = await runFireconnect(["claude", "status"], { HOME: home });
    assert.doesNotMatch(status.stdout, /Provider: Fireworks/);
  });

  it("reports nothing to restore when no harness is connected", async () => {
    const home = await mkdtemp(path.join(os.tmpdir(), "fc-off-none-"));

    const result = await runFireconnect(["off"], { HOME: home });
    assert.equal(result.code, 0);
    assert.match(result.stdout, /nothing to restore/i);
  });

  it("lists restored harnesses with --json", async () => {
    const { home } = await connectedHome("json");

    const result = await runFireconnect(["off", "--json"], { HOME: home });
    assert.equal(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.deepEqual(payload.restored, ["claude", "opencode"]);
    assert.deepEqual(payload.failures, []);
    assert.deepEqual(
      payload.harnesses.map(({ id, outcome }) => ({ id, outcome })),
      [
        { id: "claude", outcome: "restored" },
        { id: "opencode", outcome: "restored" },
      ],
    );
  });

  it("is idempotent", async () => {
    const { home } = await connectedHome("idempotent");

    assert.equal((await runFireconnect(["off"], { HOME: home })).code, 0);
    const second = await runFireconnect(["off", "--json"], { HOME: home });
    assert.equal(second.code, 0);
    assert.deepEqual(JSON.parse(second.stdout).restored, []);
  });

  it("rejects positional arguments", async () => {
    const result = await runFireconnect(["off", "claude"], { HOME: os.tmpdir() });
    assert.notEqual(result.code, 0);
    assert.match(result.stderr, /does not accept positional arguments/);
  });
});
