import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as auth from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from "../validators/auth.schema.js";

// Slow down credential stuffing / brute force
const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again in a few minutes." },
});

export const authRouter = Router();

authRouter.post("/register", credentialLimiter, validateBody(registerSchema), auth.register);
authRouter.post("/login", credentialLimiter, validateBody(loginSchema), auth.login);
authRouter.post("/logout", auth.logout);

authRouter.get("/me", requireAuth, auth.me);
authRouter.patch("/me", requireAuth, validateBody(updateProfileSchema), auth.updateProfile);
authRouter.post(
  "/change-password",
  requireAuth,
  credentialLimiter,
  validateBody(changePasswordSchema),
  auth.changePassword
);
