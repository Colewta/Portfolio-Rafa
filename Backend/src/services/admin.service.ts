import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { hashPassword } from "../lib/password.js";
import { parseInput } from "../middlewares/validate.js";
import { createAdminSchema, resetPasswordSchema } from "../schemas/auth.schema.js";
import { AppError } from "../utils/app-error.js";

export const adminIdentityFields = { id: true, name: true, email: true } satisfies Prisma.AdminUserSelect;

export async function createAdmin(prisma: PrismaClient, input: unknown) {
  const { name, email, password } = parseInput(createAdminSchema, input, "Informe nome, e-mail e uma senha de 15 a 256 caracteres.");
  const passwordHash = await hashPassword(password);

  try {
    return await prisma.adminUser.create({
      data: { name, email, passwordHash },
      select: adminIdentityFields,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "ADMIN_EXISTS", "Já existe uma conta com esse e-mail.");
    }
    throw error;
  }
}

export async function resetAdminPassword(prisma: PrismaClient, input: unknown) {
  const { email, password } = parseInput(resetPasswordSchema, input, "Informe e-mail e uma senha de 15 a 256 caracteres.");
  const passwordHash = await hashPassword(password);

  try {
    return await prisma.$transaction(async (transaction) => {
      const admin = await transaction.adminUser.update({
        where: { email },
        data: { passwordHash },
        select: { id: true },
      });
      const revoked = await transaction.session.deleteMany({ where: { adminUserId: admin.id } });
      return { adminId: admin.id, revokedSessions: revoked.count };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new AppError(404, "ADMIN_NOT_FOUND", "Conta administrativa não encontrada.");
    }
    throw error;
  }
}
