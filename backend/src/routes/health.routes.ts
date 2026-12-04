import { Router } from "express";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { isAiConfigured } from "../lib/gemini.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  const [database, processor] = await Promise.all([
    prisma.$queryRaw`SELECT 1`.then(() => "up" as const).catch(() => "down" as const),
    fetch(`${env.PROCESSOR_URL}/health`, { signal: AbortSignal.timeout(2000) })
      .then((r) => (r.ok ? ("up" as const) : ("down" as const)))
      .catch(() => "down" as const),
  ]);
  const ok = database === "up";
  res.status(ok ? 200 : 503).json({
    status: ok ? "ok" : "degraded",
    service: "documind-backend",
    database,
    processor,
    ai: isAiConfigured() ? "configured" : "missing GEMINI_API_KEY",
    time: new Date().toISOString(),
  });
});
