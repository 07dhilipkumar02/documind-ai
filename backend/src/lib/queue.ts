import { Queue, type ConnectionOptions } from "bullmq";
import { env } from "../config/env.js";

export const DOCUMENT_QUEUE = "document-processing";

// BullMQ needs maxRetriesPerRequest: null so blocking commands survive Redis hiccups
export const redisConnection: ConnectionOptions = { url: env.REDIS_URL, maxRetriesPerRequest: null };

export interface DocumentJobData {
  documentId: string;
}

export const documentQueue = new Queue<DocumentJobData>(DOCUMENT_QUEUE, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5_000 }, // 5s, 10s
    removeOnComplete: { age: 24 * 3600, count: 1000 },
    removeOnFail: { age: 7 * 24 * 3600 },
  },
});

documentQueue.on("error", (err) => console.error("[queue] Redis error:", err.message));

export async function enqueueDocument(documentId: string) {
  // Unique job id per run: re-processing the same document must not collide with an old finished job
  await documentQueue.add("process", { documentId }, { jobId: `${documentId}-${Date.now()}` });
}

/** Background summary after processing: fewer retries, longer backoff (LLM overload passes slowly). */
export async function enqueueSummary(documentId: string) {
  await documentQueue.add(
    "summarize",
    { documentId },
    { jobId: `summary-${documentId}-${Date.now()}`, attempts: 3, backoff: { type: "exponential", delay: 60_000 } } // 1, 2 min
  );
}
