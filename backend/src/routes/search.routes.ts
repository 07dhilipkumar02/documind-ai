import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { searchChunks } from "../services/retrieval.service.js";

const searchQuery = z.object({
  q: z.string().trim().min(2, "Enter at least 2 characters").max(500),
  documentIds: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50) : undefined)),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

// Every semantic search costs an embedding call
const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many searches. Please wait a moment." },
});

export const searchRouter = Router();

searchRouter.get("/", requireAuth, searchLimiter, async (req, res) => {
  const { q, documentIds, limit } = searchQuery.parse(req.query);
  const started = Date.now();
  const result = await searchChunks(req.user!.id, q, { documentIds, limit });
  res.json({ query: q, tookMs: Date.now() - started, ...result });
});
