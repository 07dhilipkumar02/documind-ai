import jwt, { type SignOptions } from "jsonwebtoken";
import type { CookieOptions } from "express";
import { env, isProd } from "../config/env.js";

export const AUTH_COOKIE = "documind_token";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface JwtPayload {
  sub: string; // user id
  email: string;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  });
}

export function verifyToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (typeof decoded === "string" || !decoded.sub) throw new Error("Malformed token");
  return { sub: decoded.sub, email: String(decoded.email) };
}

export const authCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE ?? isProd,
  sameSite: "lax",
  path: "/",
  maxAge: SEVEN_DAYS_MS,
};
