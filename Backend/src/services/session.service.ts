import { createHash, randomBytes } from "node:crypto";
import type { AuthConfig } from "../config/env.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { adminIdentityFields } from "./admin.service.js";

type SessionStore = Pick<PrismaClient, "session">;
type SessionConfig = AuthConfig["session"];

const tokenFormat = /^[A-Za-z0-9_-]{43}$/;

export function isSessionToken(value: string | undefined): value is string {
  return value !== undefined && tokenFormat.test(value);
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(prisma: SessionStore, adminUserId: string, config: SessionConfig) {
  const now = new Date();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + config.ttlMs);

  await prisma.session.create({
    data: { adminUserId, tokenHash: hashToken(token), expiresAt, createdAt: now, lastActivityAt: now },
    select: { id: true },
  });
  return { token, expiresAt };
}

export async function authenticateSession(prisma: SessionStore, token: string, config: SessionConfig, trackActivity: boolean) {
  const now = new Date();
  const active = {
    tokenHash: hashToken(token),
    expiresAt: { gt: now },
    lastActivityAt: { gt: new Date(now.getTime() - config.idleMs) },
    adminUser: { isActive: true },
  };
  const select = {
    id: true,
    lastActivityAt: true,
    adminUser: { select: adminIdentityFields },
  } as const;
  const session = await prisma.session.findUnique({ where: active, select });
  if (!session || !trackActivity) return session?.adminUser ?? null;

  const updateBefore = new Date(now.getTime() - config.activityIntervalMs);
  if (session.lastActivityAt <= updateBefore) {
    const updated = await prisma.session.updateMany({
      where: {
        ...active,
        id: session.id,
        lastActivityAt: { ...active.lastActivityAt, lte: updateBefore },
      },
      data: { lastActivityAt: now },
    });

    if (updated.count === 0) {
      const current = await prisma.session.findUnique({ where: active, select });
      return current?.adminUser ?? null;
    }
  }

  return session.adminUser;
}

export async function revokeSession(prisma: SessionStore, token: string) {
  return prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function revokeAdminSessions(prisma: SessionStore, adminUserId: string) {
  return prisma.session.deleteMany({ where: { adminUserId } });
}

export async function purgeExpiredSessions(prisma: SessionStore, idleMs: number, now = new Date()) {
  return prisma.session.deleteMany({
    where: {
      OR: [
        { expiresAt: { lte: now } },
        { lastActivityAt: { lte: new Date(now.getTime() - idleMs) } },
      ],
    },
  });
}
