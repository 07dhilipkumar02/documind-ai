import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  CLIENT_URL: z.string().url().default("http://localhost:3000"),
  PROCESSOR_URL: z.string().url().default("http://localhost:8000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_EMBED_MODEL: z.string().default("gemini-embedding-001"),
  // Answer models, tried in order: the next one is used only if the previous fails before streaming
  GEMINI_CHAT_MODELS: z
    .string()
    .default("gemini-3.8-flash,gemini-3.5-flash-lite")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
  // Small/fast model for helper steps (rewriting follow-up questions)
  GEMINI_FAST_MODEL: z.string().default("gemini-3.5-flash-lite"),
  RAG_TOP_K: z.coerce.number().int().min(1).max(20).default(8),
  // Looser than SEARCH_MIN_SIMILARITY: let the model see borderline context; off-topic questions still retrieve nothing
  RAG_MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.55),
  // "local-hash" = deterministic offline embeddings for tests/CI only (no semantic understanding)
  EMBEDDINGS_PROVIDER: z.enum(["gemini", "local-hash"]).default("gemini"),
  // Chunking (characters). ~1200 chars ≈ 300 tokens: small enough to be precise, big enough for context.
  CHUNK_SIZE: z.coerce.number().int().min(200).max(8000).default(1200),
  CHUNK_OVERLAP: z.coerce.number().int().min(0).max(2000).default(200),
  // Chunks found *only* by vector search below this cosine similarity are dropped as noise.
  // Model-dependent: tune after looking at real scores (Gemini text embeddings rarely go below ~0.4).
  SEARCH_MIN_SIMILARITY: z.coerce.number().min(0).max(1).optional(),
  // Summarize each document in the background once it's processed (1 LLM call per document, more for very long ones)
  AUTO_SUMMARIZE: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  UPLOAD_DIR: z.string().default("./uploads"),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(25),
  // z.coerce.boolean() would treat "false" as true, so parse explicitly
  START_WORKER: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  PROCESSOR_TIMEOUT_MS: z.coerce.number().int().positive().default(10 * 60 * 1000),
  // Secure (HTTPS-only) session cookie. Defaults to on in production; set false only for plain-HTTP private networks.
  COOKIE_SECURE: z.enum(["true", "false"]).optional().transform((v) => (v === undefined ? undefined : v === "true")),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment variables:", z.treeifyError(parsed.error));
  process.exit(1);
}

if (parsed.data.NODE_ENV === "production" && parsed.data.EMBEDDINGS_PROVIDER !== "gemini") {
  console.error("EMBEDDINGS_PROVIDER=local-hash is for tests only and is not allowed in production.");
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
