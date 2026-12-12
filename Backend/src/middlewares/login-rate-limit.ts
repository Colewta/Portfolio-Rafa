import { createHash } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import type { AuthConfig } from "../config/env.js";
import type { LoginInput } from "../schemas/auth.schema.js";
import { AppError } from "../utils/app-error.js";

export function loginLimiters(config: AuthConfig["rateLimit"]) {
  const options = {
    windowMs: config.windowMs,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
  } as const;

  const blocked = new AppError(429, "LOGIN_RATE_LIMITED", "Muitas tentativas de login. Tente novamente mais tarde.");

  return {
    byIp: rateLimit({
      ...options,
      limit: config.ipLimit,
      identifier: "login-ip",
      handler(request, _response, next) {
        request.log.warn({ event: "admin.login.rate_limited", scope: "ip" }, "Limite de login atingido");
        next(blocked);
      },
    }),
    byAccount: rateLimit({
      ...options,
      limit: config.accountLimit,
      identifier: "login-account",
      keyGenerator(request) {
        // A rota valida e normaliza o corpo antes deste limitador.
        const { email } = request.body as LoginInput;
        return createHash("sha256").update(email).digest("hex");
      },
      handler(request, _response, next) {
        request.log.warn({ event: "admin.login.rate_limited", scope: "account" }, "Limite de login atingido");
        next(blocked);
      },
    }),
  };
}
