import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";
import { AiConfigError } from "./errors.js";

let client: GoogleGenAI | null = null;

export const isAiConfigured = () => Boolean(env.GEMINI_API_KEY);

/** Lazily created so the app (and keyword search) still runs without a key. */
export function gemini(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new AiConfigError("AI is not configured: set GEMINI_API_KEY in backend/.env and restart the server.");
  }
  client ??= new GoogleGenAI({
    apiKey: env.GEMINI_API_KEY,
    httpOptions: {
      // The SDK otherwise retries up to 5× with backoff of up to 60 s per request. We retry
      // ourselves (embeddings) or fall back to another model (chat), which fails over much faster.
      retryOptions: { attempts: 1 },
      timeout: 60_000,
    },
  });
  return client;
}
