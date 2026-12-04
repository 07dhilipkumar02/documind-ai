import { HttpError } from "../middleware/error-handler.js";

/** A job failure that retrying cannot fix (bad file, missing/invalid API key, ...). */
export class PermanentError extends Error {}

/** The AI provider is not configured or rejected our credentials. */
export class AiConfigError extends PermanentError {}

/**
 * Maps an AI failure to an HTTP error for request handlers: missing/invalid key → 503,
 * model overload/timeouts/bad output → 502 with the (already user-friendly) message.
 */
export function asHttpAiError(err: unknown): Error {
  if (err instanceof HttpError) return err;
  if (err instanceof AiConfigError) return new HttpError(503, err.message);
  return new HttpError(502, err instanceof Error ? err.message : "The AI service failed. Please try again.");
}
