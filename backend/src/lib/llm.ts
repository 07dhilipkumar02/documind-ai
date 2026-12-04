import { ApiError, type Content, type GenerateContentConfig } from "@google/genai";
import { env } from "../config/env.js";
import { AiConfigError } from "./errors.js";
import { gemini } from "./gemini.js";

// Give up on a model that hasn't started answering: quickly if a fallback exists,
// generously for the last model in the chain (nothing better to switch to).
const FIRST_TOKEN_TIMEOUT_MS = 12_000;
const LAST_MODEL_FIRST_TOKEN_TIMEOUT_MS = 45_000;
const STREAM_TIMEOUT_MS = 90_000; // whole answer
const BASE_COOLDOWN_MS = 2 * 60_000;
const MAX_COOLDOWN_MS = 30 * 60_000;

/**
 * Circuit breaker per model: after a failure the model is skipped for a while; repeated failures
 * double the pause (2 → 4 → 8 → 16 → 30 min) so a persistently overloaded model stops costing
 * every user a timeout. A success resets it.
 */
const breaker = new Map<string, { until: number; failures: number }>();

function tripBreaker(model: string) {
  const failures = (breaker.get(model)?.failures ?? 0) + 1;
  const pause = Math.min(BASE_COOLDOWN_MS * 2 ** (failures - 1), MAX_COOLDOWN_MS);
  breaker.set(model, { until: Date.now() + pause, failures });
  return pause;
}

export interface GenerateOptions {
  contents: Content[] | string;
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  /** JSON Schema: the model must answer with JSON matching it */
  responseJsonSchema?: unknown;
  /** Whole-response timeout (default 90 s) */
  timeoutMs?: number;
  /** How long to wait for the first token before failing over (default 12 s; 45 s for the last model) */
  firstTokenTimeoutMs?: number;
}

export type StreamEvent =
  | { type: "model"; model: string }
  | { type: "text"; text: string }
  | { type: "end"; finishReason?: string; usage?: { inputTokens?: number; outputTokens?: number } };

/** Errors that mean "try another model": overload, rate limit, server errors, timeouts. */
function isTransient(err: unknown) {
  if (err instanceof ApiError) return err.status === 429 || err.status === 408 || err.status >= 500;
  return err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError" || /timed? ?out|fetch failed|ECONN/i.test(err.message));
}

function toFriendlyError(err: unknown): Error {
  if (err instanceof AiConfigError) return err;
  if (err instanceof ApiError) {
    if (err.status === 400 && /api key/i.test(err.message)) return new AiConfigError("The Gemini API key is invalid.");
    if (err.status === 401 || err.status === 403) return new AiConfigError("The Gemini API key was rejected.");
    if (err.status === 429) return new Error("The AI service is rate-limiting requests. Please try again in a minute.");
    if (err.status >= 500) return new Error("The AI service is overloaded right now. Please try again shortly.");
  }
  return new Error("The AI service didn't respond. Please try again.");
}

function buildConfig(opts: GenerateOptions, signal: AbortSignal): GenerateContentConfig {
  return {
    systemInstruction: opts.systemInstruction,
    temperature: opts.temperature ?? 0.2,
    maxOutputTokens: opts.maxOutputTokens ?? 2048,
    abortSignal: signal,
    httpOptions: { timeout: opts.timeoutMs ?? STREAM_TIMEOUT_MS },
    ...(opts.responseJsonSchema !== undefined && {
      responseMimeType: "application/json",
      responseJsonSchema: opts.responseJsonSchema,
    }),
  };
}

/**
 * Streams a completion, failing over across GEMINI_CHAT_MODELS. A model is abandoned only if it
 * fails before producing text, so an answer is never stitched together from two models.
 */
export async function* streamWithFallback(opts: GenerateOptions, models = env.GEMINI_CHAT_MODELS): AsyncGenerator<StreamEvent> {
  const now = Date.now();
  // Prefer healthy models, but if all are cooling down, still try them in order
  const healthy = models.filter((m) => (breaker.get(m)?.until ?? 0) <= now);
  const order = healthy.length ? healthy : models;
  let lastError: unknown;

  for (const [i, model] of order.entries()) {
    const isLast = i === order.length - 1;
    if (opts.signal?.aborted) return;
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    opts.signal?.addEventListener("abort", onAbort);
    const firstTokenTimer = setTimeout(
      () => ctrl.abort(new Error("first token timeout")),
      isLast
        ? Math.max(LAST_MODEL_FIRST_TOKEN_TIMEOUT_MS, opts.firstTokenTimeoutMs ?? 0)
        : (opts.firstTokenTimeoutMs ?? FIRST_TOKEN_TIMEOUT_MS)
    );
    let started = false;

    try {
      const stream = await gemini().models.generateContentStream({
        model,
        contents: opts.contents,
        config: buildConfig(opts, ctrl.signal),
      });
      let finishReason: string | undefined;
      let usage: { inputTokens?: number; outputTokens?: number } | undefined;
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          if (!started) {
            started = true;
            clearTimeout(firstTokenTimer);
            breaker.delete(model);
            yield { type: "model", model };
          }
          yield { type: "text", text };
        }
        finishReason = chunk.candidates?.[0]?.finishReason ?? finishReason;
        if (chunk.usageMetadata) {
          usage = { inputTokens: chunk.usageMetadata.promptTokenCount, outputTokens: chunk.usageMetadata.candidatesTokenCount };
        }
      }
      if (!started) throw new Error(`Empty response from ${model} (finish reason: ${finishReason ?? "unknown"})`);
      yield { type: "end", finishReason, usage };
      return;
    } catch (err) {
      if (opts.signal?.aborted) return; // client went away: not a model failure
      if (started) throw toFriendlyError(err); // mid-answer failure: can't switch models now
      lastError = err;
      if (!isTransient(err) && !(err instanceof Error && err.message.startsWith("Empty response"))) {
        throw toFriendlyError(err); // e.g. bad key / bad request: another model won't help
      }
      const pause = tripBreaker(model);
      console.warn(
        `[llm] ${model} unavailable (${(err as Error).message?.slice(0, 100)}); skipping it for ${Math.round(pause / 60_000)} min`
      );
    } finally {
      clearTimeout(firstTokenTimer);
      opts.signal?.removeEventListener("abort", onAbort);
    }
  }
  throw toFriendlyError(lastError);
}

/** Non-streaming helper on the fast model (falls back to the chat models). */
export async function generateText(opts: GenerateOptions): Promise<string> {
  let text = "";
  const models = [...new Set([env.GEMINI_FAST_MODEL, ...env.GEMINI_CHAT_MODELS])];
  for await (const ev of streamWithFallback(opts, models)) {
    if (ev.type === "text") text += ev.text;
  }
  return text.trim();
}

export interface JsonResult<T> {
  data: T;
  model: string | null;
  usage?: { inputTokens?: number; outputTokens?: number };
}

/**
 * Structured output on the chat models: the model is constrained to `jsonSchema`, and the result
 * is validated with `parse` (a Zod schema's parse). A truncated or invalid response is an error.
 */
export async function generateJson<T>(
  opts: GenerateOptions & { responseJsonSchema: unknown },
  parse: (value: unknown) => T,
  models = env.GEMINI_CHAT_MODELS
): Promise<JsonResult<T>> {
  let text = "";
  let model: string | null = null;
  let finishReason: string | undefined;
  let usage: JsonResult<T>["usage"];
  for await (const ev of streamWithFallback(opts, models)) {
    if (ev.type === "model") model = ev.model;
    else if (ev.type === "text") text += ev.text;
    else ({ finishReason, usage } = ev);
  }
  if (finishReason === "MAX_TOKENS") throw new Error("The AI response was too long and got cut off. Try a shorter summary.");
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new Error("The AI returned an unreadable response. Please try again.");
  }
  try {
    return { data: parse(raw), model, usage };
  } catch {
    throw new Error("The AI response was incomplete. Please try again.");
  }
}
