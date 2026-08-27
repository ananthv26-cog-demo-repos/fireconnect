/**
 * Strip terminal escapes and control characters from untrusted text before
 * writing it to a TTY (session titles, prompts, model ids, etc.), and mask
 * API keys so failures never echo a live key onto a shared screen.
 */

import { API_KEY_PREFIXES } from "../keys/key-type.mjs";

const KEY_PATTERN = new RegExp(
  `(${API_KEY_PREFIXES.map((prefix) => prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})([A-Za-z0-9_-]{8,})`,
  "g",
);

/**
 * @param {unknown} text
 * @returns {string}
 */
export function sanitize(text) {
  return String(text ?? "")
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?/g, "")
    .replace(/\u001b\[[0-9;?]*[ -\/]*[@-~]/g, "")
    .replace(/\u001b[@-Z\\-_]/g, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "");
}

/**
 * Mask API keys in text, keeping the prefix and the last four characters
 * (`fw_...abcd`) so a key stays identifiable without being usable.
 *
 * @param {unknown} text
 * @returns {string}
 */
export function redactSecrets(text) {
  return String(text ?? "").replace(KEY_PATTERN, (_match, prefix, body) => `${prefix}...${body.slice(-4)}`);
}
