import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const notFound: RequestHandler = (req, _res, next) => {
  next(new HttpError(404, `Route not found: ${req.method} ${req.originalUrl}`));
};

/** Status + client-safe message for errors that aren't HttpErrors. */
function classify(err: unknown): { status: number; message?: string } {
  const e = err as { type?: string; status?: number; code?: string } | null;
  // body-parser
  if (e?.type === "entity.parse.failed") return { status: 400, message: "The request body isn't valid JSON." };
  if (e?.type === "entity.too.large") return { status: 413, message: "The request body is too large." };
  // Prisma: record vanished between check and write (e.g. deleted concurrently)
  if (e?.code === "P2025") return { status: 404, message: "Not found" };
  if (e?.code === "P2002") return { status: 409, message: "That already exists." };
  if (typeof e?.status === "number" && e.status >= 400 && e.status < 600) return { status: e.status };
  return { status: 500 };
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // Response already started (e.g. an SSE stream): Express can only close the connection
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof ZodError) {
    // { email: "Enter a valid email address", ... }: first message per field
    const fieldErrors: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join(".") || "_";
      fieldErrors[key] ??= issue.message;
    }
    res.status(400).json({ error: "Please fix the highlighted fields", fieldErrors });
    return;
  }

  const { status, message } = err instanceof HttpError ? { status: err.status, message: err.message } : classify(err);

  // Deliberate HttpErrors carry user-facing messages (e.g. 502 "The AI service is overloaded");
  // anything else is unexpected and its details stay in the logs
  if (status >= 500 && !(err instanceof HttpError)) {
    console.error(`[error] ${req.method} ${req.originalUrl} failed (request ${req.id}):`, err);
    // Never leak internals; give the user a reference to quote instead
    res.status(status).json({ error: "Something went wrong on our side. Please try again.", requestId: req.id });
    return;
  }
  res.status(status).json({ error: message ?? (err instanceof Error ? err.message : "Request failed") });
};
