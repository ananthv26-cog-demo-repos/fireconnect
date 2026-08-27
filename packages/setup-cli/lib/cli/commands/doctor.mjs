import process from "node:process";

import { readGlobalConfig } from "../../config/global-config.mjs";
import { keyStorageSummaryLine } from "../../keys/storage-report.mjs";
import { verifyKeyExportWorks } from "../../keys/selfcheck.mjs";
import { detectEnvironment } from "../../system/environment.mjs";
import { readLocalVersion } from "../../system/version.mjs";
import { HARNESSES } from "../../harness/id.mjs";
import { formatOnOff, printField, printSectionHeader } from "../../harness/status-display.mjs";
import { accent } from "../../ui/term.mjs";
import { bold, muted, symbols } from "../../ui.mjs";

/**
 * `fireconnect doctor`: one diagnostics report instead of running `login`,
 * `key`, and per-harness `status` separately. Reports the host (Node,
 * platform), the CLI version, where a key is stored and whether one actually
 * resolves the way the shell hook loads it, and each configured harness's
 * on/off state. Exits non-zero when key resolution fails, so scripts and
 * support threads can gate on a single command.
 *
 * @param {import("../../harness/types.mjs").HarnessContext} ctx
 */
export async function runDoctorCommand(ctx) {
  const home = ctx.home || (process.env.HOME ?? "");
  if (!home) {
    throw new Error("HOME is not set; pass --home or set HOME");
  }

  const environment = detectEnvironment({ home });
  const version = readLocalVersion();
  const { backend } = await keyStorageSummaryLine(home);
  const key = await checkKeyResolves(home);
  const config = await readGlobalConfig(home);
  const harnesses = HARNESSES
    .filter((id) => config.harnesses[id])
    .map((id) => ({ id, enabled: config.harnesses[id].enabled === true }));

  const report = {
    ok: key.ok,
    cliVersion: version,
    node: environment.node.version,
    platform: `${environment.os.platform}/${environment.os.arch}`,
    keyStorage: {
      backend: backend.backend,
      label: backend.label,
      location: backend.location ?? null,
    },
    key,
    harnesses,
  };

  if (ctx.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printReport(report);
  }

  if (!key.ok) {
    process.exitCode = 1;
  }
}

/**
 * Does a key actually resolve? `FIREWORKS_API_KEY` in the shell wins at
 * runtime, so it counts on its own; otherwise exercise the secret-store path
 * exactly as the shell hook does.
 *
 * @param {string} home
 * @returns {Promise<{ ok: boolean, source: "env"|"stored"|"none", reason: string }>}
 */
async function checkKeyResolves(home) {
  if (process.env.FIREWORKS_API_KEY?.trim()) {
    return { ok: true, source: "env", reason: "" };
  }
  const result = await verifyKeyExportWorks(home);
  return result.ok
    ? { ok: true, source: "stored", reason: "" }
    : { ok: false, source: "none", reason: result.reason ?? "no Fireworks API key resolved" };
}

/**
 * @param {{
 *   cliVersion: string,
 *   node: string,
 *   platform: string,
 *   keyStorage: { backend: string, label: string, location: string|null },
 *   key: { ok: boolean, source: string, reason: string },
 *   harnesses: Array<{ id: string, enabled: boolean }>,
 * }} report
 */
function printReport(report) {
  printSectionHeader("System");
  printField("Node", report.node);
  printField("Platform", report.platform);
  printField("FireConnect", `v${report.cliVersion || "?"}`);

  console.log("");
  printSectionHeader("Key");
  printField("Secret backend", report.keyStorage.label);
  if (report.keyStorage.location) {
    printField("Location", report.keyStorage.location);
  }
  if (report.key.ok) {
    printField("Key resolves", `${symbols.ok} yes (${report.key.source})`);
  } else {
    printField("Key resolves", `${symbols.fail} no`);
    console.log(muted(`${report.key.reason}. Run ${accent("fireconnect login")} to sign in.`));
  }

  console.log("");
  printSectionHeader("Harnesses");
  if (report.harnesses.length === 0) {
    console.log(muted("No harnesses configured yet."));
    return;
  }
  const width = report.harnesses.reduce((m, h) => Math.max(m, h.id.length), 0);
  for (const harness of report.harnesses) {
    console.log(`  ${bold(harness.id.padEnd(width))}  ${formatOnOff(harness.enabled)}`);
  }
}
