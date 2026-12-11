import { z } from "zod";

export const databaseUrlSchema = z.string().trim().regex(/^file:(?!\?)[^\r\n]+$/, {
  message: "Use uma URL file: com o caminho de um banco SQLite.",
});

const originSchema = z.string().trim()
  .regex(/^https?:\/\/[^/@?#]+\/?$/i, {
    message: "Informe uma origem HTTP(S) sem credenciais, caminho ou parâmetros.",
  })
  .pipe(z.url({ protocol: /^https?$/ }))
  .transform((value) => new URL(value).origin);

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.string().trim().regex(/^\d+$/).transform(Number)
    .pipe(z.number().int().min(1).max(65_535)).default(3000),
  DATABASE_URL: databaseUrlSchema,
  FRONTEND_ORIGIN: z.string().transform((value) => value.split(","))
    .pipe(z.array(originSchema)).optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
}).superRefine((env, context) => {
  if (env.NODE_ENV === "production" && env.FRONTEND_ORIGIN === undefined) {
    context.addIssue({
      code: "custom",
      path: ["FRONTEND_ORIGIN"],
      message: "Configure a origem do frontend em produção.",
    });
  }
}).transform((env) => ({
  nodeEnv: env.NODE_ENV,
  port: env.PORT,
  databaseUrl: env.DATABASE_URL,
  frontendOrigins: env.FRONTEND_ORIGIN ?? ["http://localhost:5173"],
  logLevel: env.LOG_LEVEL,
}));
