import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import multer from "multer";
import type { RequestHandler } from "express";
import type { DocumentType } from "@prisma/client";
import { env } from "../config/env.js";
import { deleteFileQuietly, userUploadDir } from "../lib/storage.js";
import { HttpError } from "./error-handler.js";

/** Supported formats. Browsers report unreliable MIME types (esp. on Windows), so we trust
 *  the extension + the file's real signature (magic bytes) instead, and store a canonical MIME. */
export const FILE_TYPES: Record<string, { type: DocumentType; mime: string }> = {
  ".pdf": { type: "PDF", mime: "application/pdf" },
  ".docx": { type: "DOCX", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  ".pptx": { type: "PPTX", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
  ".txt": { type: "TXT", mime: "text/plain" },
};

const MAX_BYTES = env.MAX_UPLOAD_MB * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (req, _file, cb) => cb(null, userUploadDir(req.user!.id)),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const multerUpload = multer({
  storage,
  defParamCharset: "utf8", // browsers send UTF-8 filenames (e.g. "Résumé.pdf"); multer defaults to latin1
  limits: { fileSize: MAX_BYTES, files: 1, fields: 5 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!FILE_TYPES[ext]) {
      cb(new HttpError(415, `Unsupported file type "${ext || "unknown"}". Use PDF, DOCX, TXT or PPTX.`));
      return;
    }
    cb(null, true);
  },
}).single("file");

/** Checks the first bytes of the saved file match its claimed extension. */
async function hasValidSignature(absPath: string, ext: string): Promise<boolean> {
  const fh = await fs.open(absPath, "r");
  try {
    const buf = Buffer.alloc(8192);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    const head = buf.subarray(0, bytesRead);
    switch (ext) {
      case ".pdf":
        return head.subarray(0, 5).toString("latin1") === "%PDF-";
      case ".docx":
      case ".pptx": // Office Open XML = ZIP container
        return head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
      case ".txt":
        return bytesRead > 0 && !head.includes(0x00); // binary files contain NUL bytes
      default:
        return false;
    }
  } finally {
    await fh.close();
  }
}

/** Multer upload + error translation + content verification. Sets req.file. */
export const uploadDocument: RequestHandler = (req, res, next) => {
  multerUpload(req, res, async (err: unknown) => {
    try {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") throw new HttpError(413, `File is too large. Maximum size is ${env.MAX_UPLOAD_MB} MB.`);
        if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE")
          throw new HttpError(400, 'Upload exactly one file in the "file" field.');
        throw new HttpError(400, err.message);
      }
      if (err) throw err;
      if (!req.file) throw new HttpError(400, 'No file uploaded. Send it in the "file" field.');

      const ext = path.extname(req.file.originalname).toLowerCase();
      if (req.file.size === 0 || !(await hasValidSignature(req.file.path, ext))) {
        await deleteFileQuietly(req.file.path);
        throw new HttpError(415, `The file content doesn't match a valid ${ext.slice(1).toUpperCase()} file.`);
      }
      next();
    } catch (e) {
      next(e);
    }
  });
};
