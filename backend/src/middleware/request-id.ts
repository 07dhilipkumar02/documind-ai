import crypto from "node:crypto";
import type { RequestHandler } from "express";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      id: string;
    }
  }
}

const SAFE_ID = /^[\w-]{8,64}$/;

/**
 * Tags every request with an id (reusing a proxy's X-Request-Id if it's well-formed), echoes it
 * in the response and in error logs, so a user's "request abc123 failed" can be found in the logs.
 */
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get("x-request-id");
  req.id = incoming && SAFE_ID.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader("X-Request-Id", req.id);
  next();
};
