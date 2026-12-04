import os from "node:os";
import path from "node:path";

/** Separate database so tests never touch development data. Override with TEST_DATABASE_URL (e.g. in CI). */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://documind:documind@localhost:5435/documind_test?schema=public";

export const TEST_UPLOAD_DIR = path.join(os.tmpdir(), "documind-test-uploads");

export const testEnv = {
  NODE_ENV: "test",
  DATABASE_URL: TEST_DATABASE_URL,
  JWT_SECRET: "test-secret-that-is-definitely-longer-than-32-chars",
  // Fake key: every Gemini call is mocked in tests; embeddings use the offline local-hash provider
  GEMINI_API_KEY: "test-key",
  EMBEDDINGS_PROVIDER: "local-hash",
  UPLOAD_DIR: TEST_UPLOAD_DIR,
  START_WORKER: "false",
  AUTO_SUMMARIZE: "false",
  MAX_UPLOAD_MB: "1",
  CLIENT_URL: "http://localhost:3000",
  REDIS_URL: "redis://localhost:6379/15", // never used: the queue is mocked
};
