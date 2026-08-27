import { isFireworksShapedKey } from "../keys/key-type.mjs";

// A self-hosted new-api gateway (https://github.com/QuantumNous/new-api) speaks
// the OpenAI-compatible API and relays upstream through its own channels — so
// FireConnect can point a harness at it instead of at Fireworks directly, and
// the gateway forwards to Fireworks over its Fireworks channel.

export const NEWAPI_PROVIDER_LABEL = "self-hosted new-api gateway";

export const MISSING_NEWAPI_BASE_URL_MESSAGE =
  "No new-api endpoint found. Pass --base-url with your gateway endpoint "
  + "(e.g. http://localhost:3000/v1).";

export const MISSING_NEWAPI_API_KEY_MESSAGE =
  "No new-api token found. Pass --api-key with a token issued by your new-api gateway.";

export const FIREWORKS_KEY_AS_NEWAPI_MESSAGE =
  "The new-api token cannot be a Fireworks key (fw_... or fpk_...). "
  + "Use a token issued by your gateway (the gateway holds the Fireworks key).";

/**
 * Normalize a gateway endpoint to its OpenAI-compatible base URL — the `/v1`
 * root that new-api serves (`/v1/chat/completions`, `/v1/messages`).
 * @param {string} endpoint
 * @returns {string}
 */
export function normalizeNewapiBaseUrl(endpoint) {
  const raw = String(endpoint ?? "").trim().replace(/\/+$/, "");
  if (!raw) {
    return "";
  }
  return /\/v\d+$/i.test(raw) ? raw : `${raw}/v1`;
}

/**
 * Claude Code appends `/v1/messages` to ANTHROPIC_BASE_URL, so its base is the
 * gateway root without the version segment — the same shape as FIREWORKS_BASE_URL.
 * @param {string} baseUrl
 * @returns {string}
 */
export function claudeBaseUrlFromNewapi(baseUrl) {
  return normalizeNewapiBaseUrl(baseUrl).replace(/\/v\d+$/i, "");
}

/**
 * The gateway token is a new-api token, so the Fireworks key shape check is
 * relaxed here — but a Fireworks key is still the wrong credential for it.
 * @param {string} apiKey
 */
export function assertNewapiApiKey(apiKey) {
  const trimmed = apiKey?.trim() ?? "";
  if (!trimmed) {
    throw new Error(MISSING_NEWAPI_API_KEY_MESSAGE);
  }
  if (isFireworksShapedKey(trimmed)) {
    throw new Error(FIREWORKS_KEY_AS_NEWAPI_MESSAGE);
  }
  return trimmed;
}
