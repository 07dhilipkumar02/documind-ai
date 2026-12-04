import type { Worker } from "bullmq";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { documentQueue } from "./lib/queue.js";
import { startDocumentWorker } from "./workers/document.worker.js";

const SHUTDOWN_TIMEOUT_MS = 15_000;

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`DocuMind API listening on http://localhost:${env.PORT}`);
});
server.on("error", (err: NodeJS.ErrnoException) => {
  console.error(err.code === "EADDRINUSE" ? `Port ${env.PORT} is already in use.` : "Server error:", err.message);
  process.exit(1);
});

// Dev convenience: process documents in the API process. In production run `npm run worker` instead.
const worker: Worker | null = env.START_WORKER ? startDocumentWorker() : null;

let shuttingDown = false;
async function shutdown(signal: string, code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down...`);
  // Don't hang forever on a stuck connection or job
  setTimeout(() => {
    console.error("Shutdown timed out, forcing exit.");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();

  // Stop accepting; give in-flight requests a few seconds, then cut long-lived ones (SSE streams)
  const closed = new Promise<void>((resolve) => server.close(() => resolve()));
  server.closeIdleConnections();
  setTimeout(() => server.closeAllConnections(), 5_000).unref();
  await closed;
  await worker?.close().catch((err) => console.error("Worker close failed:", err));
  await documentQueue.close().catch(() => {});
  await prisma.$disconnect().catch(() => {});
  process.exit(code);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

// A bug somewhere async shouldn't silently corrupt state: log it; crash on truly unexpected exceptions
process.on("unhandledRejection", (reason) => console.error("[fatal] Unhandled promise rejection:", reason));
process.on("uncaughtException", (err) => {
  console.error("[fatal] Uncaught exception:", err);
  void shutdown("uncaughtException", 1);
});
