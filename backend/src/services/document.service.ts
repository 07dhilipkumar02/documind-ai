import path from "node:path";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { deleteFileQuietly, resolveStoragePath, toStoragePath } from "../lib/storage.js";
import { HttpError } from "../middleware/error-handler.js";
import { FILE_TYPES } from "../middleware/upload.js";
import { enqueueDocument } from "../lib/queue.js";
import type { ListDocumentsQuery } from "../validators/document.schema.js";

// Never expose storagePath / userId to the client
const publicDocument = {
  id: true,
  originalName: true,
  type: true,
  mimeType: true,
  sizeBytes: true,
  pageCount: true,
  status: true,
  error: true,
  usedOcr: true,
  pageUnit: true,
  title: true,
  author: true,
  warnings: true,
  charCount: true,
  processedAt: true,
  summaryStatus: true,
  _count: { select: { chunks: true } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DocumentSelect;

export type PublicDocument = Prisma.DocumentGetPayload<{ select: typeof publicDocument }>;

export async function createFromUpload(userId: string, file: Express.Multer.File): Promise<PublicDocument> {
  const { type, mime } = FILE_TYPES[path.extname(file.originalname).toLowerCase()]!;
  let doc: PublicDocument;
  try {
    doc = await prisma.document.create({
      data: {
        userId,
        originalName: file.originalname.slice(0, 255),
        storagePath: toStoragePath(file.path),
        mimeType: mime,
        type,
        sizeBytes: file.size,
        status: "UPLOADED", // the worker moves it to PROCESSING → READY / FAILED
      },
      select: publicDocument,
    });
  } catch (err) {
    await deleteFileQuietly(file.path); // don't leave orphaned files behind
    throw err;
  }
  return queueOrFail(doc);
}

/** Queues a document for extraction; if Redis is down, the upload still succeeds but is marked FAILED (retryable). */
async function queueOrFail(doc: PublicDocument): Promise<PublicDocument> {
  try {
    await enqueueDocument(doc.id);
    return doc;
  } catch (err) {
    console.error(`Failed to enqueue ${doc.id}:`, err);
    return prisma.document.update({
      where: { id: doc.id },
      data: { status: "FAILED", error: "Could not start processing. Please use Retry." },
      select: publicDocument,
    });
  }
}

/** Re-runs extraction for a FAILED (or never-started UPLOADED) document. */
export async function reprocess(userId: string, id: string): Promise<PublicDocument> {
  // Conditional update = atomic guard against double-clicks / processing a READY doc again
  // FAILED: always retryable. UPLOADED: only if it has sat in the queue for a while (job lost),
  // so a double-click doesn't queue the same document twice.
  const stuckBefore = new Date(Date.now() - 2 * 60_000);
  const { count } = await prisma.document.updateMany({
    where: { id, userId, OR: [{ status: "FAILED" }, { status: "UPLOADED", updatedAt: { lt: stuckBefore } }] },
    data: { status: "UPLOADED", error: null },
  });
  if (count === 0) {
    await findOwned(userId, id); // 404 if it isn't theirs
    throw new HttpError(409, "This document is already processing or has been processed.");
  }
  return queueOrFail(await get(userId, id));
}

/** Extracted text, paginated by page/slide/section. */
export async function pages(userId: string, id: string, from: number, limit: number) {
  const doc = await findOwned(userId, id);
  const items = await prisma.documentPage.findMany({
    where: { documentId: doc.id, pageNumber: { gte: from } },
    orderBy: { pageNumber: "asc" },
    take: limit,
    select: { pageNumber: true, text: true, usedOcr: true },
  });
  return { pageUnit: doc.pageUnit, pageCount: doc.pageCount, status: doc.status, items };
}

export async function list(userId: string, query: ListDocumentsQuery) {
  const where: Prisma.DocumentWhereInput = {
    userId,
    ...(query.q && { originalName: { contains: query.q, mode: "insensitive" } }),
    ...(query.type && { type: query.type }),
    ...(query.status && { status: query.status }),
  };
  const [items, total] = await prisma.$transaction([
    prisma.document.findMany({
      where,
      select: publicDocument,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.document.count({ where }),
  ]);
  return { items, total, page: query.page, pageSize: query.pageSize };
}

/** Ownership check built in: other users' documents look like they don't exist. */
async function findOwned(userId: string, id: string) {
  const doc = await prisma.document.findFirst({ where: { id, userId } });
  if (!doc) throw new HttpError(404, "Document not found");
  return doc;
}

/** Single document, including its AI summary (lists leave the summary out to stay small). */
export async function get(userId: string, id: string) {
  const doc = await prisma.document.findFirst({
    where: { id, userId },
    select: { ...publicDocument, summary: true, summaryError: true },
  });
  if (!doc) throw new HttpError(404, "Document not found");
  return doc;
}

export async function getFile(userId: string, id: string) {
  const doc = await findOwned(userId, id);
  return { doc, absPath: resolveStoragePath(doc.storagePath) };
}

export async function remove(userId: string, id: string) {
  const doc = await findOwned(userId, id);
  await prisma.document.delete({ where: { id: doc.id } }); // cascades chunks + chat links
  await deleteFileQuietly(resolveStoragePath(doc.storagePath));
}

export async function stats(userId: string) {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const userQuestions = { role: "USER", chat: { userId } } satisfies Prisma.MessageWhereInput;

  const [totals, byStatus, docsThisWeek, questions, questionsThisWeek, recentUploads, recentQuestions] =
    await prisma.$transaction([
      prisma.document.aggregate({ where: { userId }, _count: { _all: true }, _sum: { sizeBytes: true } }),
      prisma.document.groupBy({ by: ["status"], where: { userId }, _count: { _all: true }, orderBy: { status: "asc" } }),
      prisma.document.count({ where: { userId, createdAt: { gte: weekAgo } } }),
      prisma.message.count({ where: userQuestions }),
      prisma.message.count({ where: { ...userQuestions, createdAt: { gte: weekAgo } } }),
      prisma.document.findMany({ where: { userId, createdAt: { gte: weekAgo } }, select: { createdAt: true } }),
      prisma.message.findMany({ where: { ...userQuestions, createdAt: { gte: weekAgo } }, select: { createdAt: true } }),
    ]);

  // Answer quality/speed over the last 30 days (only answers the model actually produced)
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  // Completed answers only: stopped/interrupted partial answers say nothing about quality or speed
  const answered = {
    role: "ASSISTANT",
    model: { not: null },
    stopped: false,
    chat: { userId },
    createdAt: { gte: monthAgo },
  } satisfies Prisma.MessageWhereInput;
  const [speed, groundedCount, answeredCount, helpful, rated] = await prisma.$transaction([
    prisma.message.aggregate({ where: answered, _avg: { latencyMs: true } }),
    prisma.message.count({ where: { ...answered, grounded: true } }),
    prisma.message.count({ where: answered }),
    prisma.message.count({ where: { ...answered, feedback: "UP" } }),
    prisma.message.count({ where: { ...answered, feedback: { not: null } } }),
  ]);

  return {
    answers: {
      count: answeredCount,
      avgResponseMs: speed._avg.latencyMs != null ? Math.round(speed._avg.latencyMs) : null,
      // Share of answers backed by at least one citation
      groundedRate: answeredCount ? groundedCount / answeredCount : null,
      // Share of rated answers the user marked helpful
      helpfulRate: rated ? helpful / rated : null,
      ratings: rated,
    },
    documents: totals._count._all,
    documentsThisWeek: docsThisWeek,
    storageBytes: totals._sum.sizeBytes ?? 0,
    byStatus: Object.fromEntries(
      byStatus.map((s) => [s.status, (s._count as { _all: number })._all])
    ),
    questions,
    questionsThisWeek,
    // Raw timestamps: the client buckets them into days in the user's own timezone
    activity: {
      uploads: recentUploads.map((d) => d.createdAt),
      questions: recentQuestions.map((m) => m.createdAt),
    },
  };
}
