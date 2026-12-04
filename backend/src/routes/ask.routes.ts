import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { clientAbortSignal, openEventStream } from "../lib/sse.js";
import { answerQuestion, type AskInput } from "../services/rag.service.js";

export const askSchema = z.object({
  question: z.string().trim().min(2, "Ask a question (at least 2 characters)").max(2000, "Question is too long"),
  documentIds: z.array(z.string().min(1).max(64)).max(50).optional(),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) }))
    .max(20)
    .optional(),
});

// Each question = 1 embedding + 1–2 LLM calls
const askLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "You're asking too quickly. Please wait a moment." },
});

export const askRouter = Router();

/**
 * Stateless RAG question (Phase 6). Streams events: status, sources, model, delta…, done | error.
 * Chat with saved history (Phase 7) reuses the same pipeline.
 */
askRouter.post("/", requireAuth, askLimiter, validateBody(askSchema), async (req, res) => {
  const input = req.body as AskInput;
  // Client closed the tab / pressed stop → cancel the Gemini call (don't pay for unread tokens)
  const signal = clientAbortSignal(res);

  const stream = openEventStream(res);
  try {
    for await (const event of answerQuestion(req.user!.id, input, signal)) {
      stream.send(event.type, event);
    }
  } catch (err) {
    if (!signal.aborted) {
      console.error("[ask] failed:", err);
      stream.send("error", { type: "error", message: err instanceof Error ? err.message : "Something went wrong answering that." });
    }
  } finally {
    stream.close();
  }
});
