import { parse } from "cookie";
import type { CookieOptions, RequestHandler } from "express";
import type { AuthConfig } from "../config/env.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { authenticateSession, isSessionToken } from "../services/session.service.js";
import type { AdminLocals } from "../types/auth.js";
import { AppError } from "../utils/app-error.js";

export type AdminHandler = RequestHandler<Record<string, string>, unknown, unknown, unknown, AdminLocals>;

export function readSessionCookie(header: string | undefined, name: string): string | undefined {
  const value = header ? parse(header, { decode: (value) => value })[name] : undefined;
  return isSessionToken(value) ? value : undefined;
}

export function sessionCookieOptions(config: AuthConfig["session"]): CookieOptions {
  return { httpOnly: true, secure: config.secure, sameSite: "strict", path: "/api/v1" };
}

export function requireAdmin(prisma: PrismaClient, config: AuthConfig["session"], trackActivity = true): AdminHandler {
  return async (request, response, next) => {
    const token = readSessionCookie(request.headers.cookie, config.cookieName);
    const admin = token ? await authenticateSession(prisma, token, config, trackActivity) : null;

    if (!admin) {
      throw new AppError(401, "AUTHENTICATION_REQUIRED", "Autenticação administrativa necessária.");
    }

    response.locals.admin = admin;
    next();
  };
}
