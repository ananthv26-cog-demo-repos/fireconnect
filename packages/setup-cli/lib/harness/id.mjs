/** @typedef {"" | "claude" | "opencode" | "codex" | "pi" | "cursor" | "vscode" | "deepseek"} HarnessArg */

export const HARNESS = Object.freeze({
  CLAUDE: "claude",
  OPENCODE: "opencode",
  CODEX: "codex",
  PI: "pi",
  CURSOR: "cursor",
  VSCODE: "vscode",
  DEEPSEEK: "deepseek",
});

export const HARNESSES = Object.freeze(Object.values(HARNESS));

/** Human-readable product name each harness reports as request attribution. */
export const HARNESS_TITLES = Object.freeze({
  [HARNESS.CLAUDE]: "Claude Code",
  [HARNESS.OPENCODE]: "OpenCode",
  [HARNESS.CODEX]: "Codex",
  [HARNESS.PI]: "Pi",
  [HARNESS.CURSOR]: "Cursor",
  [HARNESS.VSCODE]: "VS Code Chat",
  [HARNESS.DEEPSEEK]: "DeepSeek",
});

/** Codex, OpenCode, Pi, and DeepSeek Harness — file-based configs (literal or legacy env ref). */
export const FILE_CONFIG_HARNESS_IDS = Object.freeze([
  HARNESS.CODEX,
  HARNESS.OPENCODE,
  HARNESS.PI,
  HARNESS.DEEPSEEK,
]);

export const FILE_CONFIG_HARNESS_SET = new Set(FILE_CONFIG_HARNESS_IDS);

/**
 * @param {string} value
 * @returns {HarnessId}
 */
export function parseHarnessId(value) {
  if (!HARNESSES.includes(value)) {
    throw new Error(`Unknown harness: ${value}. Choose one of: ${HARNESSES.join(", ")}`);
  }
  return value;
}

/**
 * @param {string} value
 * @returns {HarnessId[]}
 */
export function parseHarnessIdList(value) {
  const ids = value.split(",").map((part) => part.trim()).filter(Boolean);
  if (ids.length === 0) {
    throw new Error("At least one harness id is required");
  }
  return ids.map(parseHarnessId);
}
