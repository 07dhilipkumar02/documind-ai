import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import * as chatService from "../services/chat.service.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { clientAbortSignal, openEventStream } from "../lib/sse.js";
import { sendReport } from "../lib/report.js";
import { chatReport } from "../services/export.service.js";
import { exportQuery } from "../validators/document.schema.js";

const idParam = z.object({ id: z.string().min(1).max(64) });
const documentIds = z.array(z.string().min(1).max(64)).max(50);

const listQuery = z.object({
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});
const createBody = z.object({ title: z.string().trim().max(120).optional(), documentIds: documentIds.optional() });
const updateBody = z
  .object({ title: z.string().trim().min(1).max(120).optional(), documentIds: documentIds.optional() })
  .refine((b) => b.title !== undefined || b.documentIds !== undefined, "Nothing to update");
const messageBody = z.object({
  content: z.string().trim().min(2, "Ask a question (at least 2 characters)").max(4000, "Message is too long"),
});
const feedbackBody = z.object({ feedback: z.enum(["UP", "DOWN"]).nullable() });

// Each message = 1 embedding + 1–3 LLM calls (rewrite, answer, title)
const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "You're sending messages too quickly. Please wait a moment." },
});

export const chatRouter = Router();
chatRouter.use(requireAuth);

chatRouter.get("/", async (req, res) => {
  res.json(await chatService.list(req.user!.id, listQuery.parse(req.query)));
});

chatRouter.post("/", validateBody(createBody), async (req, res) => {
  res.status(201).json({ chat: await chatService.create(req.user!.id, req.body) });
});

chatRouter.get("/:id", async (req, res) => {
  res.json({ chat: await chatService.get(req.user!.id, idParam.parse(req.params).id) });
});

chatRouter.get("/:id/export", async (req, res) => {
  const report = await chatReport(req.user!.id, idParam.parse(req.params).id);
  await sendReport(res, report.blocks, { ...report, format: exportQuery.parse(req.query).format });
});

chatRouter.patch("/:id", validateBody(updateBody), async (req, res) => {
  res.json({ chat: await chatService.update(req.user!.id, idParam.parse(req.params).id, req.body) });
});

chatRouter.delete("/:id", async (req, res) => {
  await chatService.remove(req.user!.id, idParam.parse(req.params).id);
  res.status(204).end();
});

chatRouter.patch("/:id/messages/:messageId/feedback", validateBody(feedbackBody), async (req, res) => {
  const { id } = idParam.parse(req.params);
  const messageId = z.string().min(1).max(64).parse(req.params.messageId);
  res.json({ message: await chatService.setFeedback(req.user!.id, id, messageId, req.body.feedback) });
});

/** Streams the answer as SSE. Ownership/validation errors are returned as JSON before streaming starts. */
async function streamReply(req: import("express").Request, res: import("express").Response, content: string | null) {
  const { id } = idParam.parse(req.params);
  const signal = clientAbortSignal(res);
  const events = chatService.reply(req.user!.id, id, content, signal);

  // Run until the first event so 404s / bad requests can still be sent as normal JSON errors
  const first = await events.next();
  const stream = openEventStream(res);
  try {
    if (!first.done) stream.send(first.value.type, first.value);
    for await (const ev of events) stream.send(ev.type, ev);
  } catch (err) {
    if (!signal.aborted) {
      console.error("[chat] reply failed:", err);
      stream.send("error", { type: "error", message: err instanceof Error ? err.message : "Something went wrong." });
    }
  } finally {
    stream.close();
  }
}

chatRouter.post("/:id/messages", messageLimiter, validateBody(messageBody), (req, res) =>
  streamReply(req, res, req.body.content)
);

chatRouter.post("/:id/regenerate", messageLimiter, (req, res) => streamReply(req, res, null));
