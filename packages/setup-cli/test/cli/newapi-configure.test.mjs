import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { globalConfigPath } from "../../lib/config/global-config.mjs";
import { readClaudeSettings, seedOnCommandCatalog } from "../helpers.mjs";

const CLI = path.join(import.meta.dirname, "..", "..", "bin", "fireconnect.mjs");
const NEWAPI_ENDPOINT = "http://localhost:3000/v1";
const NEWAPI_KEY = "sk-newapi-test-token";

function runFireconnect(args, env = {}) {
  return new Promise((resolve, reject) => {
    if (args.includes("on")) { seedOnCommandCatalog(env.HOME, args); }
    const child = spawn(process.execPath, [CLI, ...args], {
      env: { ...process.env, FIREWORKS_API_KEY: "", AZURE_API_KEY: "", FIRECONNECT_SECRET_STORE: "memory", FIRECONNECT_TEST: "1", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.on("error", reject);
  });
}

async function withHome(fn) {
  const home = await mkdtemp(path.join(os.tmpdir(), "fc-newapi-cfg-"));
  try {
    return await fn(home);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

async function configureNewapi(home, extraArgs = ["--api-key", NEWAPI_KEY]) {
  return runFireconnect(
    ["configure", "--provider", "newapi", "--base-url", NEWAPI_ENDPOINT, ...extraArgs],
    { HOME: home },
  );
}

describe("configure newapi gateway (top-level provider)", () => {
  it("stores the endpoint, token, and provider in global config", async () => {
    await withHome(async (home) => {
      const result = await configureNewapi(home);
      assert.equal(result.code, 0, result.stderr);

      const config = JSON.parse(await readFile(globalConfigPath(home), "utf8"));
      assert.equal(config.provider, "newapi");
      assert.equal(config.newapi.baseUrl, NEWAPI_ENDPOINT);
      assert.equal(config.newapi.apiKey, NEWAPI_KEY);
      assert.equal((await stat(globalConfigPath(home))).mode & 0o777, 0o600);
    });
  });

  it("normalizes an endpoint without the version segment", async () => {
    await withHome(async (home) => {
      const result = await runFireconnect(
        ["configure", "--provider", "newapi", "--base-url", "http://localhost:3000/", "--api-key", NEWAPI_KEY],
        { HOME: home },
      );
      assert.equal(result.code, 0, result.stderr);
      const config = JSON.parse(await readFile(globalConfigPath(home), "utf8"));
      assert.equal(config.newapi.baseUrl, NEWAPI_ENDPOINT);
    });
  });

  it("rejects Fireworks-shaped keys as gateway tokens", async () => {
    await withHome(async (home) => {
      for (const key of ["fw_not_a_gateway_token", "fpk_not_a_gateway_token"]) {
        const result = await configureNewapi(home, ["--api-key", key]);
        assert.notEqual(result.code, 0);
        assert.match(result.stderr, /cannot be a Fireworks key/);
      }
    });
  });

  it("fails without an endpoint", async () => {
    await withHome(async (home) => {
      const result = await runFireconnect(
        ["configure", "--provider", "newapi", "--api-key", NEWAPI_KEY],
        { HOME: home },
      );
      assert.notEqual(result.code, 0);
      assert.match(result.stderr, /No new-api endpoint/);
    });
  });

  it("fails without a token", async () => {
    await withHome(async (home) => {
      const result = await configureNewapi(home, []);
      assert.notEqual(result.code, 0);
      assert.match(result.stderr, /No new-api token/);
    });
  });
});

describe("claude on/off/status with the configured newapi gateway", () => {
  it("routes Claude Code through the gateway and restores it on off", async () => {
    await withHome(async (home) => {
      assert.equal((await configureNewapi(home)).code, 0);

      const on = await runFireconnect(["claude", "on"], { HOME: home });
      assert.equal(on.code, 0, on.stderr);
      const settings = await readClaudeSettings(home);
      // Claude Code appends /v1/messages, so the stored base drops the version.
      assert.equal(settings.env.ANTHROPIC_BASE_URL, "http://localhost:3000");
      assert.equal(settings.env.ANTHROPIC_API_KEY, NEWAPI_KEY);

      const config = JSON.parse(await readFile(globalConfigPath(home), "utf8"));
      assert.equal(config.provider, "newapi");
      assert.equal(config.harnesses.claude.enabled, true);
      assert.equal(config.harnesses.claude.provider, "newapi");

      const status = await runFireconnect(["claude", "status", "--json"], { HOME: home });
      assert.equal(status.code, 0, status.stderr);
      assert.equal(JSON.parse(status.stdout).provider, "newapi");

      const off = await runFireconnect(["claude", "off"], { HOME: home });
      assert.equal(off.code, 0, off.stderr);
      // `off` restores the pre-FireConnect baseline: this home had no settings file.
      await assert.rejects(readClaudeSettings(home), /ENOENT/);
      const afterOff = JSON.parse(await readFile(globalConfigPath(home), "utf8"));
      assert.equal(afterOff.harnesses.claude.enabled, false);
    });
  });

  it("persists a --base-url override so status still reports the gateway", async () => {
    await withHome(async (home) => {
      assert.equal((await configureNewapi(home)).code, 0);

      const on = await runFireconnect(
        ["claude", "on", "--base-url", "http://gateway.internal:8080/v1"],
        { HOME: home },
      );
      assert.equal(on.code, 0, on.stderr);
      const settings = await readClaudeSettings(home);
      assert.equal(settings.env.ANTHROPIC_BASE_URL, "http://gateway.internal:8080");

      const config = JSON.parse(await readFile(globalConfigPath(home), "utf8"));
      assert.equal(config.newapi.baseUrl, "http://gateway.internal:8080/v1");

      const status = await runFireconnect(["claude", "status", "--json"], { HOME: home });
      assert.equal(JSON.parse(status.stdout).provider, "newapi");
    });
  });

  it("refuses to route a harness that has no gateway support", async () => {
    await withHome(async (home) => {
      assert.equal((await configureNewapi(home)).code, 0);
      const on = await runFireconnect(["opencode", "on"], { HOME: home });
      assert.notEqual(on.code, 0);
      assert.match(on.stderr, /does not support the new-api gateway yet/);
    });
  });

  it("fails when the configured gateway token was cleared", async () => {
    await withHome(async (home) => {
      assert.equal((await configureNewapi(home)).code, 0);
      const configPath = globalConfigPath(home);
      const config = JSON.parse(await readFile(configPath, "utf8"));
      config.newapi.apiKey = "";
      await writeFile(configPath, JSON.stringify(config), { mode: 0o600 });

      const on = await runFireconnect(["claude", "on"], { HOME: home });
      assert.notEqual(on.code, 0);
      assert.match(on.stderr, /No new-api token/);
    });
  });
});
