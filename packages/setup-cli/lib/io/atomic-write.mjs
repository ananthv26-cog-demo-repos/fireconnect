import { randomBytes } from "node:crypto";
import { chmod, mkdir, open, readdir, rename, stat, unlink } from "node:fs/promises";
import path from "node:path";

const STALE_TEMP_AGE_MS = 60 * 60 * 1000;
const isWindows = process.platform === "win32";

async function existingFileMode(filePath) {
  try {
    return (await stat(filePath)).mode & 0o777;
  } catch (error) {
    if (error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

async function writeTempFile(tempPath, data, mode) {
  const handle = await open(tempPath, "wx", mode);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/**
 * fsync the directory so the rename itself is durable. Directory fds cannot be
 * opened for sync on Windows, where rename durability is handled by the OS.
 */
async function syncDirectory(dirPath) {
  if (isWindows) {
    return;
  }
  let handle;
  try {
    handle = await open(dirPath, "r");
    await handle.sync();
  } catch {
    // Best effort: some filesystems reject fsync on directories.
  } finally {
    await handle?.close().catch(() => {});
  }
}

/**
 * Remove `.<basename>.<hex>.tmp` siblings left behind by writes that were
 * interrupted before their rename. Only temps older than an hour are swept so
 * a concurrent writer's in-flight temp file survives.
 */
async function sweepStaleTemps(dirPath, basename) {
  const prefix = `.${basename}.`;
  let entries;
  try {
    entries = await readdir(dirPath);
  } catch {
    return;
  }
  const cutoff = Date.now() - STALE_TEMP_AGE_MS;
  await Promise.all(entries.map(async (entry) => {
    if (!entry.startsWith(prefix) || !entry.endsWith(".tmp")) {
      return;
    }
    const tempPath = path.join(dirPath, entry);
    try {
      if ((await stat(tempPath)).mtimeMs < cutoff) {
        await unlink(tempPath);
      }
    } catch {
      // Another writer may have removed it already.
    }
  }));
}

/**
 * Write a file atomically: write to a temp file in the same directory, then
 * rename over the target. On POSIX the rename is atomic, so readers (e.g.
 * Claude Code loading settings.json) never observe a truncated file even if
 * this process is killed mid-write. The temp file and (on POSIX) the
 * containing directory are fsynced, so the new contents survive a crash or
 * power loss instead of leaving an empty file behind. Stale temp files from
 * interrupted writes are swept on each write. When `mode` is omitted, an
 * existing target's permissions are preserved rather than replaced by the
 * process umask's default.
 *
 * @param {string} filePath
 * @param {string} data
 * @param {{ mode?: number }} [options]
 */
export async function writeFileAtomic(filePath, data, { mode } = {}) {
  const dirPath = path.dirname(filePath);
  const basename = path.basename(filePath);
  await mkdir(dirPath, { recursive: true });
  const targetMode = mode ?? await existingFileMode(filePath);
  await sweepStaleTemps(dirPath, basename);
  const tempPath = path.join(dirPath, `.${basename}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    await writeTempFile(tempPath, data, targetMode);
    await rename(tempPath, filePath);
    await syncDirectory(dirPath);
  } catch (error) {
    await unlink(tempPath).catch(() => {});
    throw error;
  }
  if (targetMode !== undefined) {
    await chmod(filePath, targetMode);
  }
}
