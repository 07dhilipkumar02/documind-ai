import crypto from "node:crypto";
import { Prisma, type PageUnit } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { resolveStoragePath } from "../lib/storage.js";
import { extractDocument } from "./processor.client.js";
import { chunkPages, type Chunk } from "./chunking.js";
import { embedTexts, toVectorLiteral } from "./embedding.service.js";
import { autoSummaryEnabled } from "./summary.service.js";

const UNIT: Record<string, PageUnit> = { page: "PAGE", slide: "SLIDE", section: "SECTION" };
const UNIT_LABEL: Record<PageUnit, string> = { PAGE: "Page", SLIDE: "Slide", SECTION: "Section" };
const INSERT_BATCH = 200;

function isGoneError(err: unknown) {
  // P2025: record not found, P2003: FK violation → the document was deleted mid-processing
  return err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2025" || err.code === "P2003");
}

/**
 * What gets embedded: the chunk plus a short header, so a chunk like "It is 20 days." still
 * carries which document/page it came from. The stored `content` stays the raw chunk.
 */
function embeddingInput(docName: string, unit: PageUnit, chunk: Chunk) {
  return `Document: ${docName}\n${UNIT_LABEL[unit]} ${chunk.pageNumber}\n\n${chunk.content}`;
}

function insertChunks(documentId: string, chunks: Chunk[], vectors: number[][]) {
  const statements: Prisma.PrismaPromise<number>[] = [];
  for (let i = 0; i < chunks.length; i += INSERT_BATCH) {
    const batch = chunks.slice(i, i + INSERT_BATCH);
    const vecs = vectors.slice(i, i + INSERT_BATCH);
    statements.push(prisma.$executeRaw`
      INSERT INTO "DocumentChunk" (id, "documentId", "chunkIndex", "pageNumber", content, "tokenCount", embedding)
      SELECT t.id, ${documentId}, t.idx, t.page, t.content, t.tok, t.emb::vector
      FROM unnest(
        ${batch.map(() => crypto.randomUUID())}::text[],
        ${batch.map((c) => c.chunkIndex)}::int[],
        ${batch.map((c) => c.pageNumber)}::int[],
        ${batch.map((c) => c.content)}::text[],
        ${batch.map((c) => c.tokenCount)}::int[],
        ${vecs.map(toVectorLiteral)}::text[]
      ) AS t(id, idx, page, content, tok, emb)`);
  }
  return statements;
}

/** Extract → chunk → embed → store. Idempotent: a retry replaces earlier output. */
export async function processDocument(documentId: string): Promise<"done" | "skipped"> {
  const doc = await prisma.document.findUnique({ where: { id: documentId } });
  if (!doc) return "skipped"; // deleted before we got to it

  await prisma.document.update({ where: { id: doc.id }, data: { status: "PROCESSING", error: null } });

  // 1. Extract text (Python processor)
  const result = await extractDocument(resolveStoragePath(doc.storagePath), doc.type, doc.originalName);
  const pageUnit = UNIT[result.page_unit] ?? "PAGE";
  const charCount = result.pages.reduce((n, p) => n + p.text.length, 0);
  const warnings = [...result.warnings];

  // 2. Chunk
  const chunks = chunkPages(
    result.pages.map((p) => ({ pageNumber: p.number, text: p.text })),
    { size: env.CHUNK_SIZE, overlap: env.CHUNK_OVERLAP }
  );
  if (!chunks.length) {
    warnings.push("No text could be extracted, so this document can't be searched or asked about.");
  }

  // 3. Embed (outside the DB transaction: network calls can take a while)
  const docName = result.title || doc.originalName;
  const vectors = chunks.length
    ? await embedTexts(chunks.map((c) => embeddingInput(docName, pageUnit, c)), "RETRIEVAL_DOCUMENT")
    : [];

  // 4. Store everything atomically
  try {
    await prisma.$transaction([
      prisma.documentPage.deleteMany({ where: { documentId: doc.id } }),
      prisma.documentPage.createMany({
        data: result.pages.map((p) => ({ documentId: doc.id, pageNumber: p.number, text: p.text, usedOcr: p.ocr })),
      }),
      prisma.documentChunk.deleteMany({ where: { documentId: doc.id } }),
      ...insertChunks(doc.id, chunks, vectors),
      prisma.document.update({
        where: { id: doc.id },
        data: {
          status: "READY",
          pageCount: result.page_count,
          pageUnit,
          usedOcr: result.used_ocr,
          title: result.title?.slice(0, 500) || null,
          author: result.author?.slice(0, 200) || null,
          warnings,
          charCount,
          processedAt: new Date(),
          error: null,
          // The text may have changed: drop the old summary (a fresh one is queued by the worker)
          summary: Prisma.DbNull,
          summaryStatus: chunks.length && autoSummaryEnabled() ? "PENDING" : "NONE",
          summaryError: null,
        },
      }),
    ]);
  } catch (err) {
    if (isGoneError(err)) return "skipped";
    throw err;
  }
  return "done";
}

export async function markFailed(documentId: string, message: string) {
  await prisma.document
    .update({ where: { id: documentId }, data: { status: "FAILED", error: message.slice(0, 500) } })
    .catch((err) => {
      if (!isGoneError(err)) throw err;
    });
}
