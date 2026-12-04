import fs from "node:fs/promises";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { env } from "../config/env.js";
import { HttpError } from "../middleware/error-handler.js";

/** Absolute root for local file storage (development). Swappable for S3 etc. later. */
export const UPLOAD_ROOT = path.resolve(env.UPLOAD_DIR);
mkdirSync(UPLOAD_ROOT, { recursive: true });

export function userUploadDir(userId: string) {
  const dir = path.join(UPLOAD_ROOT, userId);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** DB stores paths relative to UPLOAD_ROOT ("<userId>/<file>") so the folder can move. */
export function toStoragePath(absPath: string) {
  return path.relative(UPLOAD_ROOT, absPath).split(path.sep).join("/");
}

/** Resolves a stored relative path, refusing anything that escapes UPLOAD_ROOT. */
export function resolveStoragePath(storagePath: string) {
  const abs = path.resolve(UPLOAD_ROOT, storagePath);
  if (abs !== UPLOAD_ROOT && !abs.startsWith(UPLOAD_ROOT + path.sep)) {
    throw new HttpError(400, "Invalid storage path");
  }
  return abs;
}

export async function deleteFileQuietly(absPath: string) {
  await fs.unlink(absPath).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== "ENOENT") console.error(`Failed to delete ${absPath}:`, err);
  });
}
