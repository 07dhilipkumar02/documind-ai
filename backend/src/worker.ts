// Standalone worker entry: `npm run worker`. Use with START_WORKER=false on the API to scale separately.
import { startDocumentWorker } from "./workers/document.worker.js";
import { documentQueue } from "./lib/queue.js";
import { prisma } from "./lib/prisma.js";

const worker = startDocumentWorker();

async function shutdown(signal: string) {
  console.log(`${signal} received, finishing active jobs...`);
  await worker.close(); // waits for in-flight jobs
  await documentQueue.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
