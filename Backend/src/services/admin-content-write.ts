import { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../utils/app-error.js";
import { slugFromName, slugMaxLength } from "../utils/slug.js";

export function prismaErrorCode(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
}

export async function adminWrite<T>(write: () => Promise<T>, errors: Record<string, AppError> = {}): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const code = prismaErrorCode(error);
    if (code === "P2034" || code === "P1008") {
      throw new AppError(409, "CONCURRENT_CONTENT_CHANGE", "O conteúdo foi alterado simultaneamente. Tente novamente.");
    }
    const mapped = code === undefined ? undefined : errors[code];
    throw mapped ?? error;
  }
}

export async function createWithSlug<T>(
  name: string,
  explicitSlug: string | undefined,
  create: (slug: string) => Promise<T>,
  reservedSlug?: string,
): Promise<T> {
  if (explicitSlug !== undefined) return create(explicitSlug);

  const base = slugFromName(name);
  if (!base) {
    throw new AppError(400, "VALIDATION_ERROR", "Informe um slug válido para este conteúdo.");
  }

  for (let attempt = 1; ; attempt += 1) {
    const suffix = attempt === 1 ? "" : "-" + attempt;
    const slug = base.slice(0, slugMaxLength - suffix.length).replace(/-$/, "") + suffix;
    if (slug === reservedSlug) continue;

    try {
      return await create(slug);
    } catch (error) {
      if (prismaErrorCode(error) !== "P2002") throw error;
    }
  }
}
