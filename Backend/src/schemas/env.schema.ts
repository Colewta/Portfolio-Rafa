import { z } from "zod";

export const databaseUrlSchema = z.string().trim().regex(/^file:(?!\?)[^\r\n]+$/, {
  message: "Use uma URL file: com o caminho de um banco SQLite.",
});

const originSchema = z.string().trim()
  .regex(/^https?:\/\/[^/@?#\\\s]+\/?$/i, {
    message: "Informe uma origem HTTP(S) sem credenciais, caminho ou parâmetros.",
  })
  .pipe(z.url({ protocol: /^https?$/ }))
  .transform((value) => new URL(value).origin);

const defaultOrigins = ["http://localhost:5173"];
const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const minute = 60_000;

function boundedInteger(minimum: number, maximum: number, fallback: number) {
  return z.string().trim().regex(/^\d+$/).transform(Number)
    .pipe(z.number().int().min(minimum).max(maximum)).default(fallback);
}

function requiresSecureCookie(environment: string, origins: string[]) {
  return environment === "production" || origins.some((origin) => {
    const url = URL.parse(origin);
    return url !== null && !localHosts.has(url.hostname);
  });
}

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: boundedInteger(1, 65_535, 3000),
  DATABASE_URL: databaseUrlSchema,
  FRONTEND_ORIGIN: z.string().transform((value) => value.split(","))
    .pipe(z.array(originSchema)).optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  SESSION_COOKIE_NAME: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/).optional(),
  SESSION_TTL_HOURS: boundedInteger(1, 24, 24),
  SESSION_IDLE_TIMEOUT_MINUTES: boundedInteger(1, 60, 60),
  SESSION_ACTIVITY_UPDATE_INTERVAL_SECONDS: boundedInteger(1, 120, 30),
  AUTH_RATE_LIMIT_WINDOW_MINUTES: boundedInteger(1, 60, 15),
  AUTH_RATE_LIMIT_MAX_ATTEMPTS: boundedInteger(1, 30, 10),
  AUTH_RATE_LIMIT_MAX_IP_ATTEMPTS: boundedInteger(1, 120, 30),
}).superRefine((env, context) => {
  if (env.NODE_ENV === "production" && !env.FRONTEND_ORIGIN?.every((origin) => origin.startsWith("https://"))) {
    context.addIssue({
      code: "custom",
      path: ["FRONTEND_ORIGIN"],
      message: "Configure explicitamente origens HTTPS em produção.",
    });
  }

  if (env.SESSION_ACTIVITY_UPDATE_INTERVAL_SECONDS >= env.SESSION_IDLE_TIMEOUT_MINUTES * 60) {
    context.addIssue({
      code: "custom",
      path: ["SESSION_ACTIVITY_UPDATE_INTERVAL_SECONDS"],
      message: "O intervalo de atualização deve ser menor que o tempo máximo de inatividade.",
    });
  }

  const name = env.SESSION_COOKIE_NAME ?? "";
  const secure = requiresSecureCookie(env.NODE_ENV, env.FRONTEND_ORIGIN ?? defaultOrigins);
  if (/^__(host|http)-/i.test(name) || (!secure && /^__secure-/i.test(name))) {
    context.addIssue({
      code: "custom",
      path: ["SESSION_COOKIE_NAME"],
      message: "O prefixo do cookie precisa ser compatível com seus atributos.",
    });
  }
}).transform((env) => {
  const frontendOrigins = env.FRONTEND_ORIGIN ?? defaultOrigins;
  const secure = requiresSecureCookie(env.NODE_ENV, frontendOrigins);

  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    databaseUrl: env.DATABASE_URL,
    frontendOrigins,
    logLevel: env.LOG_LEVEL,
    auth: {
      session: {
        cookieName: env.SESSION_COOKIE_NAME ?? (secure ? "__Secure-portfolio_session" : "portfolio_session"),
        secure,
        ttlMs: env.SESSION_TTL_HOURS * 60 * minute,
        idleMs: env.SESSION_IDLE_TIMEOUT_MINUTES * minute,
        activityIntervalMs: env.SESSION_ACTIVITY_UPDATE_INTERVAL_SECONDS * 1000,
      },
      rateLimit: {
        windowMs: env.AUTH_RATE_LIMIT_WINDOW_MINUTES * minute,
        accountLimit: env.AUTH_RATE_LIMIT_MAX_ATTEMPTS,
        ipLimit: env.AUTH_RATE_LIMIT_MAX_IP_ATTEMPTS,
      },
    },
  };
});
