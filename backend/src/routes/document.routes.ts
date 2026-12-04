import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as documents from "../controllers/document.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { uploadDocument } from "../middleware/upload.js";

const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 100,
  keyGenerator: (req) => req.user!.id, // per user, not per IP
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Upload limit reached (100 per hour). Please try again later." },
});

// Each summary is one or more LLM calls over the whole document
const summaryLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many summary requests. Please wait a few minutes." },
});

export const documentsRouter = Router();

documentsRouter.use(requireAuth);

documentsRouter.get("/", documents.list);
documentsRouter.get("/stats", documents.stats);
documentsRouter.post("/", uploadLimiter, uploadDocument, documents.upload);
documentsRouter.get("/:id", documents.get);
documentsRouter.get("/:id/file", documents.file);
documentsRouter.get("/:id/pages", documents.pages);
documentsRouter.post("/:id/summary", summaryLimiter, documents.summarize);
documentsRouter.get("/:id/summary/export", documents.exportSummary);
documentsRouter.post("/:id/reprocess", uploadLimiter, documents.reprocess);
documentsRouter.delete("/:id", documents.remove);
