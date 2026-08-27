import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { HARNESSES } from "../../lib/harness/id.mjs";
import {
  buildFireconnectTelemetryHeaders,
  mergeFireconnectTelemetryHeaderLines,
  mergeFireconnectTelemetryHeaders,
  stripFireconnectTelemetryHeaderLines,
  stripFireconnectTelemetryHeaders,
} from "../../lib/telemetry/request-headers.mjs";

describe("FireConnect request telemetry", () => {
  it("builds a harness title and versioned FireConnect referrer", () => {
    assert.deepEqual(
      buildFireconnectTelemetryHeaders("claude", {
        fireconnectVersion: "0.8.0+build.host-derived",
      }),
      {
        "X-Title": "Claude Code",
        "HTTP-Referer": "fireconnect/v0.8.0",
        "X-FireConnect-Harness": "claude",
        "X-FireConnect-Version": "0.8.0",
      },
    );
  });

  it("uses canonical harness titles and bounds invalid version data", () => {
    assert.deepEqual(
      buildFireconnectTelemetryHeaders("codex", {
        fireconnectVersion: "host-derived-value",
      }),
      {
        "X-Title": "Codex",
        "HTTP-Referer": "fireconnect/unknown",
        "X-FireConnect-Harness": "codex",
        "X-FireConnect-Version": "unknown",
      },
    );
  });

  it("attributes every known harness id", () => {
    const titles = {
      claude: "Claude Code",
      opencode: "OpenCode",
      codex: "Codex",
      pi: "Pi",
      cursor: "Cursor",
      vscode: "VS Code Chat",
      deepseek: "DeepSeek",
    };
    assert.deepEqual(HARNESSES.slice().sort(), Object.keys(titles).sort());
    for (const harnessId of HARNESSES) {
      assert.deepEqual(
        buildFireconnectTelemetryHeaders(harnessId, { fireconnectVersion: "1.2.3" }),
        {
          "X-Title": titles[harnessId],
          "HTTP-Referer": "fireconnect/v1.2.3",
          "X-FireConnect-Harness": harnessId,
          "X-FireConnect-Version": "1.2.3",
        },
      );
    }
  });

  it("round-trips managed attribution headers back to the native baseline", () => {
    const native = {
      "X-User-Trace": "keep",
      "User-Agent": "cursor/1.2.3",
    };
    for (const harnessId of HARNESSES) {
      const merged = mergeFireconnectTelemetryHeaders(
        native,
        buildFireconnectTelemetryHeaders(harnessId, { fireconnectVersion: "1.2.3" }),
      );
      assert.equal(merged["X-FireConnect-Harness"], harnessId);
      assert.equal(merged["X-FireConnect-Version"], "1.2.3");
      assert.deepEqual(stripFireconnectTelemetryHeaders(merged), native);
    }
  });

  it("round-trips managed attribution header lines back to the native baseline", () => {
    const native = "X-User-Trace: keep\nUser-Agent: deepseek-cli/1.0.0";
    const merged = mergeFireconnectTelemetryHeaderLines(
      native,
      buildFireconnectTelemetryHeaders("deepseek", { fireconnectVersion: "1.2.3" }),
    );
    assert.equal(
      merged,
      [
        "X-Title: DeepSeek",
        "HTTP-Referer: fireconnect/v1.2.3",
        "X-FireConnect-Harness: deepseek",
        "X-FireConnect-Version: 1.2.3",
        native,
      ].join("\n"),
    );
    assert.equal(stripFireconnectTelemetryHeaderLines(merged), native);
  });

  it("preserves a native User-Agent while updating managed object headers", () => {
    const merged = mergeFireconnectTelemetryHeaders({
      "X-User-Trace": "keep",
      "User-Agent": "opencode/1.2.3 ai-sdk/5",
      "X-Title": "old",
      "HTTP-Referer": "https://example.com/old",
    }, {
      "X-Title": "OpenCode",
      "HTTP-Referer": "fireconnect/v0.8.0",
    });
    assert.deepEqual(merged, {
      "X-User-Trace": "keep",
      "User-Agent": "opencode/1.2.3 ai-sdk/5",
      "X-Title": "OpenCode",
      "HTTP-Referer": "fireconnect/v0.8.0",
    });
  });

  it("preserves native User-Agent lines and removes the legacy FireConnect override", () => {
    const current = [
      "X-User-Trace: keep",
      "User-Agent: claude-cli/2.1.19",
      "X-Title: old",
      "X-FireRouter-Harness: claude_code/old",
      "Fireworks-Use-Case: coding",
      "HTTP-Referer: https://example.com/old",
    ].join("\n");
    const merged = mergeFireconnectTelemetryHeaderLines(current, {
      "X-Title": "Claude Code",
      "HTTP-Referer": "fireconnect/v0.8.0",
    });
    assert.equal(
      merged,
      "X-Title: Claude Code\nHTTP-Referer: fireconnect/v0.8.0\nX-User-Trace: keep\nUser-Agent: claude-cli/2.1.19",
    );
    assert.equal(
      stripFireconnectTelemetryHeaderLines(merged),
      "X-User-Trace: keep\nUser-Agent: claude-cli/2.1.19",
    );
    assert.equal(
      stripFireconnectTelemetryHeaderLines(
        "User-Agent: fireconnect/0.8.0\nX-User-Trace: keep",
      ),
      "X-User-Trace: keep",
    );
    assert.equal(
      stripFireconnectTelemetryHeaderLines(
        "User-Agent: fireconnect/9.8.7-custom-native\nX-User-Trace: keep",
      ),
      "User-Agent: fireconnect/9.8.7-custom-native\nX-User-Trace: keep",
    );
  });
});
