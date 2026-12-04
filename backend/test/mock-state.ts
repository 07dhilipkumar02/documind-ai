import type { GenerateOptions } from "../src/lib/llm.js";

/** Scriptable stand-ins for Gemini and the Python processor (see setup.ts). */
export const llm = {
  /** Streamed answer text, sent in small pieces */
  reply: "The answer is in the document [1].",
  model: "mock-model",
  /** Thrown before any text (like an overloaded model) */
  error: null as Error | null,
  /** Value returned by generateJson (before the caller's validation) */
  json: null as unknown,
  /** Text returned by generateText (rewrites, titles); "" makes callers fall back */
  text: "",
  calls: [] as GenerateOptions[],
};

export const processor = {
  /** Thrown by extractDocument instead of extracting */
  error: null as Error | null,
};

export function resetMocks() {
  llm.reply = "The answer is in the document [1].";
  llm.model = "mock-model";
  llm.error = null;
  llm.json = null;
  llm.text = "";
  llm.calls = [];
  processor.error = null;
}
