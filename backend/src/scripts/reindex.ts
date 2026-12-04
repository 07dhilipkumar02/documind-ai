/**
 * Re-queues documents for processing.
 *   npm run reindex            → documents that are FAILED or READY without embeddings
 *   npm run reindex -- --all   → every document (e.g. after changing CHUNK_SIZE or the embedding model)
 * The API (or `npm run worker`) must be running to process the jobs.
 */
import { prisma } from "../lib/prisma.js";
import { documentQueue, enqueueDocument } from "../lib/queue.js";

const all = process.argv.includes("--all");

const docs = all
  ? await prisma.document.findMany({ where: { status: { not: "PROCESSING" } }, select: { id: true, originalName: true } })
  : await prisma.$queryRaw<{ id: string; originalName: string }[]>`
      SELECT d.id, d."originalName" FROM "Document" d
      WHERE d.status = 'FAILED'
         OR (d.status = 'READY' AND d."charCount" > 0 AND NOT EXISTS (
              SELECT 1 FROM "DocumentChunk" c WHERE c."documentId" = d.id AND c.embedding IS NOT NULL))`;

for (const doc of docs) {
  await prisma.document.update({ where: { id: doc.id }, data: { status: "UPLOADED", error: null } });
  await enqueueDocument(doc.id);
  console.log(`queued ${doc.id}  ${doc.originalName}`);
}
console.log(`${docs.length} document(s) queued${all ? " (--all)" : ""}.`);

await documentQueue.close();
await prisma.$disconnect();
