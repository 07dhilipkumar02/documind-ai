import type { RequestHandler } from "express";
import { AUTH_COOKIE, verifyToken } from "../lib/jwt.js";
import { HttpError } from "./error-handler.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: { id: string; email: string };
    }
  }
}

/** Accepts the httpOnly auth cookie (browser) or an `Authorization: Bearer` header (API clients). */
export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  const token =
    (req.cookies?.[AUTH_COOKIE] as string | undefined) ??
    (header?.startsWith("Bearer ") ? header.slice(7) : undefined);

  if (!token) throw new HttpError(401, "Not authenticated");

  try {
    const payload = verifyToken(token);
    req.user = { id: payload.sub, email: payload.email };
  } catch {
    throw new HttpError(401, "Session expired or invalid. Please sign in again.");
  }
  next();
};
