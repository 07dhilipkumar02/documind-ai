import { ApiError } from "@google/genai";
import { env } from "../config/env.js";
import { AiConfigError, PermanentError } from "../lib/errors.js";
import { gemini, isAiConfigured } from "../lib/gemini.js";

/** Must match the vector(768) column in the database. */
export const EMBEDDING_DIM = 768;
const BATCH_SIZE = 100; // Gemini batch limit per request
const MAX_ATTEMPTS = 5;

export type EmbeddingTask = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Truncated (non-3072) Gemini embeddings aren't unit length; normalise so cosine distance is consistent. */
function normalize(v: number[]): number[] {
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return norm > 0 ? v.map((x) => x / norm) : v;
}

function classify(err: unknown): Error {
  if (err instanceof ApiError) {
    if (err.status === 400 && /api key/i.test(err.message))
      return new AiConfigError("The Gemini API key is invalid. Check GEMINI_API_KEY in backend/.env.");
    if (err.status === 401 || err.status === 403)
      return new AiConfigError("The Gemini API key was rejected (no permission for the embedding model).");
    if (err.status === 404) return new AiConfigError(`Embedding model "${env.GEMINI_EMBED_MODEL}" was not found.`);
    if (err.status === 400) return new PermanentError(`Gemini rejected the embedding request: ${err.message}`);
  }
  return err instanceof Error ? err : new Error(String(err));
}

const isRetryable = (err: unknown) =>
  !(err instanceof ApiError) || err.status === 429 || err.status >= 500;

async function embedBatch(texts: string[], task: EmbeddingTask): Promise<number[][]> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await gemini().models.embedContent({
        model: env.GEMINI_EMBED_MODEL,
        contents: texts,
        config: { taskType: task, outputDimensionality: EMBEDDING_DIM },
      });
      const vectors = res.embeddings?.map((e) => e.values ?? []) ?? [];
      if (vectors.length !== texts.length || vectors.some((v) => v.length !== EMBEDDING_DIM)) {
        throw new PermanentError(
          `Unexpected embedding response: got ${vectors.length} vectors of size ${vectors[0]?.length ?? 0}.`
        );
      }
      return vectors.map(normalize);
    } catch (err) {
      if (err instanceof PermanentError || !isRetryable(err) || attempt >= MAX_ATTEMPTS) throw classify(err);
      // Rate limited / transient: exponential backoff with jitter (1s, 2s, 4s, 8s)
      const delay = 1000 * 2 ** (attempt - 1) + Math.random() * 500;
      console.warn(`[embed] attempt ${attempt} failed (${(err as Error).message}); retrying in ${Math.round(delay)}ms`);
      await sleep(delay);
    }
  }
}

/**
 * TEST/CI ONLY: feature-hashed bag of words (+ bigrams). Deterministic and offline, so the
 * pipeline and vector SQL can be exercised without an API key. It has no real semantic
 * understanding (synonyms won't match). Never enabled in production (enforced in env.ts).
 */
function localHashEmbedding(text: string): number[] {
  const v = new Array<number>(EMBEDDING_DIM).fill(0);
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const add = (token: string, weight: number) => {
    let h = 2166136261; // FNV-1a
    for (let i = 0; i < token.length; i++) h = Math.imul(h ^ token.charCodeAt(i), 16777619);
    v[(h >>> 1) % EMBEDDING_DIM] += h & 1 ? weight : -weight;
  };
  words.forEach((w, i) => {
    add(w, 1);
    if (i > 0) add(`${words[i - 1]} ${w}`, 0.5);
  });
  return normalize(v);
}

export const embeddingsAvailable = () => env.EMBEDDINGS_PROVIDER === "local-hash" || isAiConfigured();

/** Embeds any number of texts, batching requests. Order of results matches input. */
export async function embedTexts(texts: string[], task: EmbeddingTask): Promise<number[][]> {
  if (env.EMBEDDINGS_PROVIDER === "local-hash") return texts.map(localHashEmbedding);
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    out.push(...(await embedBatch(texts.slice(i, i + BATCH_SIZE), task)));
  }
  return out;
}

export async function embedQuery(text: string): Promise<number[]> {
  const [v] = await embedTexts([text], "RETRIEVAL_QUERY");
  return v;
}

/** pgvector literal: '[0.1,0.2,...]' */
export const toVectorLiteral = (v: number[]) => `[${v.join(",")}]`;
