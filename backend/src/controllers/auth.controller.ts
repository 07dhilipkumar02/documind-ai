import type { Request, Response } from "express";
import * as authService from "../services/auth.service.js";
import { AUTH_COOKIE, authCookieOptions, signToken } from "../lib/jwt.js";

function startSession(res: Response, user: authService.PublicUser) {
  const token = signToken({ sub: user.id, email: user.email });
  res.cookie(AUTH_COOKIE, token, authCookieOptions);
}

export async function register(req: Request, res: Response) {
  const user = await authService.register(req.body);
  startSession(res, user);
  res.status(201).json({ user });
}

export async function login(req: Request, res: Response) {
  const user = await authService.login(req.body);
  startSession(res, user);
  res.json({ user });
}

export function logout(_req: Request, res: Response) {
  const { maxAge: _maxAge, ...opts } = authCookieOptions;
  res.clearCookie(AUTH_COOKIE, opts);
  res.status(204).end();
}

export async function me(req: Request, res: Response) {
  res.json({ user: await authService.getUser(req.user!.id) });
}

export async function updateProfile(req: Request, res: Response) {
  res.json({ user: await authService.updateProfile(req.user!.id, req.body.name) });
}

export async function changePassword(req: Request, res: Response) {
  await authService.changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword);
  res.status(204).end();
}
