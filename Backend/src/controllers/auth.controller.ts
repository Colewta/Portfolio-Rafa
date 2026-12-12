import type { RequestHandler } from "express";
import type { AuthConfig } from "../config/env.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { readSessionCookie, sessionCookieOptions, type AdminHandler } from "../middlewares/auth.js";
import type { LoginInput } from "../schemas/auth.schema.js";
import { loginAdmin } from "../services/auth.service.js";
import { revokeAdminSessions, revokeSession } from "../services/session.service.js";
import type { AdminIdentity } from "../types/auth.js";
import type { ApiSuccess } from "../types/http.js";
import { AppError } from "../utils/app-error.js";

export function authControllers(prisma: PrismaClient, config: AuthConfig["session"]) {
  const cookieOptions = sessionCookieOptions(config);

  const login: RequestHandler<Record<string, string>, ApiSuccess<AdminIdentity>, LoginInput> = async (request, response) => {
    try {
      const { admin, token, expiresAt } = await loginAdmin(prisma, request.body, config);
      response.cookie(config.cookieName, token, { ...cookieOptions, expires: expiresAt });
      request.log.info({ event: "admin.login.succeeded", adminId: admin.id }, "Login administrativo concluído");
      response.json({ data: admin });
    } catch (error) {
      if (error instanceof AppError && error.code === "INVALID_CREDENTIALS") {
        request.log.warn({ event: "admin.login.failed" }, "Credenciais administrativas inválidas");
      }
      throw error;
    }
  };

  const logout: RequestHandler = async (request, response) => {
    const token = readSessionCookie(request.headers.cookie, config.cookieName);
    const revoked = token ? (await revokeSession(prisma, token)).count : 0;

    response.clearCookie(config.cookieName, cookieOptions);
    request.log.info({ event: "admin.logout", revokedSessions: revoked }, "Logout administrativo");
    response.json({ data: null });
  };

  const me: AdminHandler = (_request, response) => {
    response.json({ data: response.locals.admin });
  };

  const logoutAll: AdminHandler = async (request, response) => {
    const { id } = response.locals.admin;
    const revoked = await revokeAdminSessions(prisma, id);
    response.clearCookie(config.cookieName, cookieOptions);
    request.log.info({
      event: "admin.sessions.revoked", adminId: id, revokedSessions: revoked.count,
    }, "Sessões administrativas revogadas");
    response.json({ data: null });
  };

  return { login, logout, me, logoutAll };
}
