import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { healthRouter } from "./routes/health.routes.js";
import { authRouter } from "./routes/auth.routes.js";
import { documentsRouter } from "./routes/document.routes.js";
import { searchRouter } from "./routes/search.routes.js";
import { askRouter } from "./routes/ask.routes.js";
import { chatRouter } from "./routes/chat.routes.js";
import { comparisonRouter } from "./routes/comparison.routes.js";
import { errorHandler, notFound } from "./middleware/error-handler.js";
import { requestId } from "./middleware/request-id.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1); // correct client IPs for rate limiting behind a proxy
  app.disable("x-powered-by");
  app.use(requestId);
  // same-site: lets the frontend (localhost:3000) embed served files, e.g. the PDF viewer
  app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
  // exposedHeaders: lets the frontend show the request id from failed responses
  app.use(cors({ origin: env.CLIENT_URL, credentials: true, exposedHeaders: ["X-Request-Id"] }));
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  if (env.NODE_ENV !== "test") app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));

  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/search", searchRouter);
  app.use("/api/ask", askRouter);
  app.use("/api/chats", chatRouter);
  app.use("/api/comparisons", comparisonRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
