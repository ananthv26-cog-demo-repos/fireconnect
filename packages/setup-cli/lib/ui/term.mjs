import process, { stdout } from "node:process";
import { spawn } from "node:child_process";

import { withSpinner as withSpinnerBase } from "./spinner.mjs";

export { colorsEnabled as colorEnabled } from "./color.mjs";
export { accent, bold, check } from "./style.mjs";
export { hyperlinksEnabled, link } from "./links.mjs";

/** Login narrates on stdout; model-list spinners use stderr (ui.mjs default). */
export function withSpinner(text, work) {
  return withSpinnerBase(text, work, { stream: stdout });
}

/**
 * Only http(s) is ever worth handing to a platform opener: `file:` and custom
 * protocol handlers turn an opener call into arbitrary local navigation. URLs
 * reach here from remote services (the device-auth verification URL), so treat
 * them as untrusted. Whitespace, quotes and control characters are rejected
 * too — they are the tokens that let a single argv entry split apart again in
 * the Windows command-line round trip.
 * @param {unknown} url
 * @returns {boolean}
 */
export function isOpenableUrl(url) {
  if (typeof url !== "string" || /[\s"'`\\\u0000-\u001f\u007f]/.test(url)) {
    return false;
  }
  let protocol;
  try {
    ({ protocol } = new URL(url));
  } catch {
    return false;
  }
  return protocol === "http:" || protocol === "https:";
}

/**
 * Open a URL with the platform opener. Rejects anything that isn't a plain
 * http(s) URL; on Windows the opener is url.dll's protocol handler rather than
 * `cmd /c start`, so the URL is never parsed by a shell.
 * @param {string} url
 * @param {{ platform?: string, spawnFn?: typeof spawn, graceMs?: number }} [options]
 * @returns {Promise<boolean>}
 */
export function openInBrowser(url, { platform = process.platform, spawnFn = spawn, graceMs = 1500 } = {}) {
  if (!isOpenableUrl(url)) {
    return Promise.resolve(false);
  }

  const [command, args] = platform === "darwin"
    ? ["open", [url]]
    : platform === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
      : ["xdg-open", [url]];

  return new Promise((resolve) => {
    let child;
    try {
      child = spawnFn(command, args, { stdio: "ignore", detached: true });
    } catch {
      resolve(false);
      return;
    }
    let timer = null;
    let settled = false;
    const settle = (ok) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      child.unref();
      resolve(ok);
    };
    child.on("error", () => settle(false));
    child.on("exit", (code) => settle(code === 0));
    timer = setTimeout(() => settle(true), graceMs);
  });
}

/**
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export function copyToClipboard(text) {
  const candidates = process.platform === "darwin"
    ? [["pbcopy", []]]
    : process.platform === "win32"
      ? [["clip", []]]
      : [["wl-copy", []], ["xclip", ["-selection", "clipboard"]]];

  const tryOne = ([command, args]) => new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, { stdio: ["pipe", "ignore", "ignore"] });
    } catch {
      resolve(false);
      return;
    }
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
    child.stdin.on("error", () => {});
    child.stdin.end(text);
  });

  return candidates.reduce(
    (prev, candidate) => prev.then((ok) => (ok ? true : tryOne(candidate))),
    Promise.resolve(false),
  );
}
