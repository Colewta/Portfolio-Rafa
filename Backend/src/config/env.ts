import type { z } from "zod";
import { envSchema } from "../schemas/env.schema.js";

export type Config = z.output<typeof envSchema>;
export type AuthConfig = Config["auth"];
export type MediaConfig = Config["media"];

export function parseEnv(input: NodeJS.ProcessEnv): Config {
  const result = envSchema.safeParse(input);

  if (!result.success) {
    const fields = new Set(result.error.issues.map((issue) => issue.path[0]));
    throw new Error(`Variáveis de ambiente ausentes ou inválidas (${[...fields].join(", ")}).`);
  }

  return result.data;
}
