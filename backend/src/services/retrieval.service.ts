import { Prisma, type DocumentType, type PageUnit } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { AiConfigError } from "../lib/errors.js";
import { embedQuery, embeddingsAvailable, toVectorLiteral } from "./embedding.service.js";

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentName: string;
  documentType: DocumentType;
  pageUnit: PageUnit;
  pageNumber: number | null;
  content: string;
  /** Cosine similarity 0..1 (null if the chunk was only found by keyword) */
  similarity: number | null;
  /** Fused rank score (higher = more relevant) */
  score: number;
  matchedBy: ("semantic" | "keyword")[];
}

export interface SearchResult {
  mode: "hybrid" | "keyword";
  notice?: string;
  results: RetrievedChunk[];
}

interface SearchOptions {
  documentIds?: string[];
  limit?: number;
  /** Override the noise cutoff for semantic-only matches (RAG may want it looser). */
  minSimilarity?: number;
}

/**
 * Default noise cutoff. Calibrated on gemini-embedding-001 (768-d): unrelated queries top out
 * around 0.52–0.53, relevant passages (even paraphrases) score 0.62–0.69.
 */
const defaultMinSimilarity = () =>
  env.SEARCH_MIN_SIMILARITY ?? (env.EMBEDDINGS_PROVIDER === "local-hash" ? 0.1 : 0.58);

const CANDIDATES = 40; // per retriever, before fusion
const RRF_K = 60; // standard Reciprocal Rank Fusion constant

function documentFilter(documentIds?: string[]) {
  return documentIds?.length ? Prisma.sql`AND c."documentId" = ANY(${documentIds}::text[])` : Prisma.empty;
}

async function semanticCandidates(userId: string, vector: number[], documentIds?: string[]) {
  const vec = toVectorLiteral(vector);
  return prisma.$transaction(async (tx) => {
    // Filtered HNSW search: keep scanning until enough rows pass the user/document filter (pgvector ≥ 0.8)
    await tx.$executeRaw`SET LOCAL hnsw.iterative_scan = relaxed_order`;
    await tx.$executeRaw`SET LOCAL hnsw.ef_search = 100`;
    const rows = await tx.$queryRaw<{ id: string; distance: number }[]>`
      SELECT c.id, (c.embedding <=> ${vec}::vector)::float8 AS distance
      FROM "DocumentChunk" c
      JOIN "Document" d ON d.id = c."documentId"
      WHERE d."userId" = ${userId} AND d.status = 'READY' AND c.embedding IS NOT NULL
        ${documentFilter(documentIds)}
      ORDER BY c.embedding <=> ${vec}::vector
      LIMIT ${CANDIDATES}`;
    return rows.sort((a, b) => a.distance - b.distance); // relaxed_order may be slightly unordered
  });
}

async function keywordCandidates(userId: string, query: string, documentIds?: string[]) {
  return prisma.$queryRaw<{ id: string; rank: number }[]>`
    SELECT c.id, ts_rank_cd(to_tsvector('english', c.content), q)::float8 AS rank
    FROM "DocumentChunk" c
    JOIN "Document" d ON d.id = c."documentId",
         websearch_to_tsquery('english', ${query}) q
    WHERE d."userId" = ${userId} AND d.status = 'READY'
      AND to_tsvector('english', c.content) @@ q
      ${documentFilter(documentIds)}
    ORDER BY rank DESC
    LIMIT ${CANDIDATES}`;
}

/**
 * Hybrid retrieval: semantic (pgvector cosine) + keyword (Postgres full-text), fused with
 * Reciprocal Rank Fusion. Falls back to keyword-only if embeddings are unavailable.
 */
export async function searchChunks(userId: string, query: string, opts: SearchOptions = {}): Promise<SearchResult> {
  const limit = opts.limit ?? 10;
  let mode: SearchResult["mode"] = "hybrid";
  let notice: string | undefined;

  let semantic: { id: string; distance: number }[] = [];
  if (embeddingsAvailable()) {
    try {
      semantic = await semanticCandidates(userId, await embedQuery(query), opts.documentIds);
    } catch (err) {
      mode = "keyword";
      notice =
        err instanceof AiConfigError
          ? err.message
          : "Semantic search is temporarily unavailable, showing keyword matches only.";
      console.warn("[search] semantic retrieval failed:", (err as Error).message);
    }
  } else {
    mode = "keyword";
    notice = "Semantic search is off until GEMINI_API_KEY is configured. Showing keyword matches only.";
  }
  const keyword = await keywordCandidates(userId, query, opts.documentIds);

  // Reciprocal Rank Fusion: score = Σ 1 / (k + rank)
  const fused = new Map<string, { score: number; similarity: number | null; matchedBy: RetrievedChunk["matchedBy"] }>();
  semantic.forEach((row, i) => {
    fused.set(row.id, { score: 1 / (RRF_K + i + 1), similarity: 1 - row.distance, matchedBy: ["semantic"] });
  });
  keyword.forEach((row, i) => {
    const entry = fused.get(row.id) ?? { score: 0, similarity: null, matchedBy: [] };
    entry.score += 1 / (RRF_K + i + 1);
    entry.matchedBy.push("keyword");
    fused.set(row.id, entry);
  });

  const minSimilarity = opts.minSimilarity ?? defaultMinSimilarity();
  const top = [...fused.entries()]
    // Keyword matches are always kept; pure vector neighbours must be similar enough to be relevant
    .filter(([, m]) => m.matchedBy.includes("keyword") || (m.similarity ?? 0) >= minSimilarity)
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, limit);
  if (!top.length) return { mode, notice, results: [] };

  const rows = await prisma.documentChunk.findMany({
    where: { id: { in: top.map(([id]) => id) } },
    select: {
      id: true,
      content: true,
      pageNumber: true,
      document: { select: { id: true, originalName: true, type: true, pageUnit: true } },
    },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));

  const results = top.flatMap(([id, meta]): RetrievedChunk[] => {
    const r = byId.get(id);
    if (!r) return []; // deleted between queries
    return [
      {
        chunkId: r.id,
        documentId: r.document.id,
        documentName: r.document.originalName,
        documentType: r.document.type,
        pageUnit: r.document.pageUnit,
        pageNumber: r.pageNumber,
        content: r.content,
        similarity: meta.similarity,
        score: meta.score,
        matchedBy: meta.matchedBy,
      },
    ];
  });
  return { mode, notice, results };
}
