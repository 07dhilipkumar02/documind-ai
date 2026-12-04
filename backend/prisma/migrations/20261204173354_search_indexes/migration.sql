-- Approximate nearest-neighbour index for semantic search (cosine distance, matches the <=> operator)
CREATE INDEX "DocumentChunk_embedding_hnsw_idx"
  ON "DocumentChunk" USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- Full-text index for the keyword half of hybrid search
CREATE INDEX "DocumentChunk_content_fts_idx"
  ON "DocumentChunk" USING gin (to_tsvector('english', content));

-- Retrieval always filters chunks by document
CREATE INDEX "DocumentChunk_documentId_idx" ON "DocumentChunk" ("documentId");
