import type { AuthConfig } from "../config/env.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { verifyPassword } from "../lib/password.js";
import type { LoginInput } from "../schemas/auth.schema.js";
import { AppError } from "../utils/app-error.js";
import { adminIdentityFields } from "./admin.service.js";
import { createSession } from "./session.service.js";

function invalidCredentials() {
  return new AppError(401, "INVALID_CREDENTIALS", "E-mail ou senha inválidos.");
}

export async function loginAdmin(prisma: PrismaClient, input: LoginInput, config: AuthConfig["session"]) {
  const user = await prisma.adminUser.findUnique({
    where: { email: input.email },
    select: { id: true, passwordHash: true, isActive: true },
  });
  const passwordMatches = await verifyPassword(input.password, user?.passwordHash);

  if (!user?.isActive || !passwordMatches) throw invalidCredentials();

  return prisma.$transaction(async (transaction) => {
    const admin = await transaction.adminUser.findUnique({
      where: { id: user.id, passwordHash: user.passwordHash, isActive: true },
      select: adminIdentityFields,
    });
    if (!admin) throw invalidCredentials();

    const session = await createSession(transaction, admin.id, config);
    return { admin, ...session };
  });
}
