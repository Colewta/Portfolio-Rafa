import { AppError } from "../utils/app-error.js";

export type DatabaseCheck = () => Promise<void>;

export async function checkHealth(checkDatabase: DatabaseCheck) {
  try {
    await checkDatabase();
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Banco de dados indisponível.");
  }

  return { status: "ok", database: "up", version: "v1" } as const;
}
