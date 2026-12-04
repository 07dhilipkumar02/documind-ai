import { UnrecoverableError, Worker, type Job } from "bullmq";
import { env } from "../config/env.js";
import { DOCUMENT_QUEUE, enqueueSummary, redisConnection, type DocumentJobData } from "../lib/queue.js";
import { prisma } from "../lib/prisma.js";
import { markFailed, processDocument } from "../services/ingest.service.js";
import { runSummaryJob } from "../services/summary.service.js";
import { AiConfigError, PermanentError } from "../lib/errors.js";
import { HttpError } from "../middleware/error-handler.js";

const isLastAttempt = (job: Job) => job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

async function processJob(job: Job<DocumentJobData>) {
  const { documentId } = job.data;
  const started = Date.now();
  try {
    const outcome = await processDocument(documentId);
    console.log(`[worker] ${documentId} ${outcome} in ${Date.now() - started}ms (attempt ${job.attemptsMade + 1})`);
    if (outcome === "done") {
      // Ingest marks the summary PENDING when auto-summaries are on and there is text to summarize
      const doc = await prisma.document.findUnique({ where: { id: documentId }, select: { summaryStatus: true } });
      if (doc?.summaryStatus === "PENDING") {
        await enqueueSummary(documentId).catch(async (err) => {
          console.warn(`[worker] could not queue summary for ${documentId}: ${err.message}`);
          await prisma.document.update({ where: { id: documentId }, data: { summaryStatus: "NONE" } }).catch(() => {});
        });
      }
    }
    return outcome;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Processing failed";
    const permanent = err instanceof PermanentError; // bad file, missing API key, ...
    if (permanent || isLastAttempt(job)) {
      await markFailed(documentId, message);
      console.warn(`[worker] ${documentId} FAILED: ${message}`);
    } else {
      console.warn(`[worker] ${documentId} attempt ${job.attemptsMade + 1} failed, will retry: ${message}`);
    }
    // UnrecoverableError tells BullMQ to skip the remaining retries
    throw permanent ? new UnrecoverableError(message) : err;
  }
}

async function summaryJob(job: Job<DocumentJobData>) {
  const { documentId } = job.data;
  const started = Date.now();
  try {
    const outcome = await runSummaryJob(documentId, isLastAttempt(job));
    console.log(`[worker] summary ${documentId} ${outcome} in ${Date.now() - started}ms`);
    return outcome;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Summary failed";
    console.warn(`[worker] summary ${documentId} attempt ${job.attemptsMade + 1} failed: ${message}`);
    const permanent = err instanceof AiConfigError || err instanceof HttpError;
    throw permanent ? new UnrecoverableError(message) : err;
  }
}

export function startDocumentWorker() {
  const worker = new Worker<DocumentJobData>(
    DOCUMENT_QUEUE,
    (job) => (job.name === "summarize" ? summaryJob(job) : processJob(job)),
    { connection: redisConnection, concurrency: env.WORKER_CONCURRENCY }
  );

  worker.on("error", (err) => console.error("[worker] error:", err.message));
  console.log(`[worker] listening on "${DOCUMENT_QUEUE}" (concurrency ${env.WORKER_CONCURRENCY})`);
  return worker;
}
