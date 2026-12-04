import fs from "node:fs/promises";
import type { DocumentType } from "@prisma/client";
import { env } from "../config/env.js";
import { PermanentError } from "../lib/errors.js";

export interface ExtractionResult {
  page_count: number;
  page_unit: "page" | "slide" | "section";
  used_ocr: boolean;
  pages: { number: number; text: string; ocr: boolean }[];
  title: string | null;
  author: string | null;
  warnings: string[];
}

/** The processor rejected the file itself (corrupt, encrypted...). Retrying won't help. */
export class UnprocessableFileError extends PermanentError {}

export async function extractDocument(absPath: string, type: DocumentType, name: string): Promise<ExtractionResult> {
  const data = await fs.readFile(absPath);
  const form = new FormData();
  form.append("type", type);
  form.append("file", new Blob([data]), name);

  let res: Response;
  try {
    res = await fetch(`${env.PROCESSOR_URL}/extract`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(env.PROCESSOR_TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    throw new Error(timedOut ? "Text extraction timed out." : "The document processing service is unavailable.");
  }

  if (res.status === 422 || res.status === 413) {
    const body = (await res.json().catch(() => ({}))) as { detail?: unknown };
    throw new UnprocessableFileError(typeof body.detail === "string" ? body.detail : "This file could not be read.");
  }
  if (!res.ok) throw new Error(`Processing service error (${res.status}).`);
  return (await res.json()) as ExtractionResult;
}
