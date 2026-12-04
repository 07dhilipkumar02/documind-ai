import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import * as comparisonService from "../services/comparison.service.js";
import { comparisonReport } from "../services/export.service.js";
import { sendReport } from "../lib/report.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { exportQuery } from "../validators/document.schema.js";

const idParam = z.object({ id: z.string().min(1).max(64) });
const createBody = z.object({
  documentIds: z
    .array(z.string().min(1).max(64))
    .min(2, "Choose at least 2 documents")
    .max(comparisonService.MAX_COMPARE, `Choose at most ${comparisonService.MAX_COMPARE} documents`),
  focus: z.string().trim().max(300, "Keep the focus under 300 characters").optional(),
});
const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// A comparison sends up to ~150k tokens of document text to the model
const compareLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many comparisons. Please wait a few minutes." },
});

export const comparisonRouter = Router();
comparisonRouter.use(requireAuth);

comparisonRouter.get("/", async (req, res) => {
  res.json(await comparisonService.list(req.user!.id, listQuery.parse(req.query)));
});

comparisonRouter.post("/", compareLimiter, validateBody(createBody), async (req, res) => {
  res.status(201).json({ comparison: await comparisonService.create(req.user!.id, req.body) });
});

comparisonRouter.get("/:id", async (req, res) => {
  res.json({ comparison: await comparisonService.get(req.user!.id, idParam.parse(req.params).id) });
});

comparisonRouter.get("/:id/export", async (req, res) => {
  const report = await comparisonReport(req.user!.id, idParam.parse(req.params).id);
  await sendReport(res, report.blocks, { ...report, format: exportQuery.parse(req.query).format });
});

comparisonRouter.delete("/:id", async (req, res) => {
  await comparisonService.remove(req.user!.id, idParam.parse(req.params).id);
  res.status(204).end();
});
