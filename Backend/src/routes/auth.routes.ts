import cors from "cors";
import { json, Router } from "express";
import type { AuthConfig } from "../config/env.js";
import { authControllers } from "../controllers/auth.controller.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { requireAdmin } from "../middlewares/auth.js";
import { requireJson, requireTrustedOrigin } from "../middlewares/csrf.js";
import { loginLimiters } from "../middlewares/login-rate-limit.js";
import { validateBody } from "../middlewares/validate.js";
import { loginSchema } from "../schemas/auth.schema.js";

export function authRouter(prisma: PrismaClient, config: AuthConfig, frontendOrigins: string[]) {
  const router = Router();
  const origins = new Set(frontendOrigins);
  const trustedOrigin = requireTrustedOrigin(origins);
  const adminOnly = requireAdmin(prisma, config.session);
  const limits = loginLimiters(config.rateLimit);
  const auth = authControllers(prisma, config.session);

  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });
  router.use(cors({
    origin: (origin, callback) => callback(null, origin !== undefined && origins.has(origin)),
    credentials: true,
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type"],
  }));

  router.post(
    "/login",
    trustedOrigin,
    limits.byIp,
    requireJson,
    json({ limit: "4kb", inflate: false }),
    validateBody(loginSchema),
    limits.byAccount,
    auth.login,
  );
  router.post("/logout", trustedOrigin, auth.logout);
  router.get("/me", adminOnly, auth.me);
  router.post("/logout-all", trustedOrigin, adminOnly, auth.logoutAll);
  return router;
}
