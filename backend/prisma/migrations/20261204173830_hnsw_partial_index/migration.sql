-- Recreate the HNSW index as a partial index. Besides matching the retrieval query
-- (`embedding IS NOT NULL`), Prisma's schema diff ignores partial indexes, so future
-- `prisma migrate dev` runs won't try to drop it (Prisma can't model HNSW indexes).
DROP INDEX IF EXISTS "DocumentChunk_embedding_hnsw_idx";
CREATE INDEX "DocumentChunk_embedding_hnsw_idx"
  ON "DocumentChunk" USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64)
  WHERE embedding IS NOT NULL;
