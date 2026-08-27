import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { redactSecrets, sanitize } from "../../lib/ui/sanitize.mjs";

const FIREWORKS_KEY = "fw_3ZabcdEFGH1234567890"; // pragma: allowlist secret
const FIRE_PASS_KEY = "fpk_9QrstUVWX0987654321"; // pragma: allowlist secret
const ANTHROPIC_KEY = "sk-ant-api03-abcdefgh12345678"; // pragma: allowlist secret

describe("redactSecrets", () => {
  it("masks each key shape down to prefix + last four characters", () => {
    assert.equal(redactSecrets(FIREWORKS_KEY), "fw_...7890");
    assert.equal(redactSecrets(FIRE_PASS_KEY), "fpk_...4321");
    assert.equal(redactSecrets(ANTHROPIC_KEY), "sk-ant-...5678");
  });

  it("masks keys inside error messages and keeps the surrounding text", () => {
    assert.equal(
      redactSecrets(`Failed to verify key ${FIREWORKS_KEY} against the gateway.`),
      "Failed to verify key fw_...7890 against the gateway.",
    );
  });

  it("masks keys embedded in URLs", () => {
    assert.equal(
      redactSecrets(`https://api.fireworks.ai/v1/models?api_key=${FIREWORKS_KEY}&limit=5`),
      "https://api.fireworks.ai/v1/models?api_key=fw_...7890&limit=5",
    );
  });

  it("masks keys embedded in JSON, including multiple keys in one payload", () => {
    const json = JSON.stringify({ apiKey: FIREWORKS_KEY, anthropic: ANTHROPIC_KEY }, null, 2);
    const redacted = redactSecrets(json);
    assert.ok(!redacted.includes(FIREWORKS_KEY), redacted);
    assert.ok(!redacted.includes(ANTHROPIC_KEY), redacted);
    assert.deepEqual(JSON.parse(redacted), {
      apiKey: "fw_...7890",
      anthropic: "sk-ant-...5678",
    });
  });

  it("leaves non-key text untouched", () => {
    const text = "fireconnect claude --anthropic-api-key <sk-ant-...>\nSee fw_ prefixed keys at app.fireworks.ai";
    assert.equal(redactSecrets(text), text);
  });

  it("handles nullish input", () => {
    assert.equal(redactSecrets(undefined), "");
    assert.equal(redactSecrets(null), "");
  });

  it("does not interfere with escape stripping", () => {
    assert.equal(sanitize(`\u001b[31m${FIREWORKS_KEY}\u001b[0m`), FIREWORKS_KEY);
    assert.equal(redactSecrets(sanitize(`\u001b[31m${FIREWORKS_KEY}\u001b[0m`)), "fw_...7890");
  });
});
