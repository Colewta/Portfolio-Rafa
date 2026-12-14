import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

const validEnv = { DATABASE_URL: "file:./prisma/test.db" };

describe("Configuração de ambiente", () => {
  it("carrega os padrões de desenvolvimento", () => {
    expect(parseEnv(validEnv)).toEqual({
      nodeEnv: "development",
      port: 3000,
      databaseUrl: "file:./prisma/test.db",
      frontendOrigins: ["http://localhost:5173"],
      logLevel: "info",
      media: {
        storagePath: "./storage",
        minFreeBytes: 268_435_456,
        tempTtlMs: 86_400_000,
        maxFileBytes: 26_214_400,
        maxFiles: 4,
        maxTotalBytes: 104_857_600,
        maxPixels: 50_000_000,
        maxDimension: 12_000,
        concurrency: 2,
      },
      auth: {
        session: {
          cookieName: "portfolio_session",
          secure: false,
          ttlMs: 86_400_000,
          idleMs: 3_600_000,
          activityIntervalMs: 30_000,
        },
        rateLimit: { windowMs: 900_000, accountLimit: 10, ipLimit: 30 },
      },
    });
  });

  it("aceita origens explícitas e outras configurações em produção", () => {
    expect(parseEnv({
      ...validEnv,
      NODE_ENV: "production",
      PORT: "8080",
      FRONTEND_ORIGIN: "https://portfolio.example/, https://www.portfolio.example",
      LOG_LEVEL: "warn",
    })).toMatchObject({
      nodeEnv: "production",
      port: 8080,
      frontendOrigins: ["https://portfolio.example", "https://www.portfolio.example"],
      logLevel: "warn",
    });
  });

  it.each([
    ["NODE_ENV", "qa"],
    ["PORT", "65536"],
    ["PORT", "0"],
    ["PORT", "3e3"],
    ["DATABASE_URL", "file:"],
    ["DATABASE_URL", "postgresql://localhost/db"],
    ["FRONTEND_ORIGIN", "*"],
    ["FRONTEND_ORIGIN", "https://portfolio.example/projetos"],
    ["LOG_LEVEL", "verbose"],
  ])("rejeita %s=%s", (name, value) => {
    expect(() => parseEnv({ ...validEnv, [name]: value })).toThrow(name);
  });

  it("exige a URL do SQLite", () => {
    expect(() => parseEnv({})).toThrow("DATABASE_URL");
  });

  it("exige origem explícita em produção", () => {
    expect(() => parseEnv({ ...validEnv, NODE_ENV: "production" })).toThrow("FRONTEND_ORIGIN");
  });
});
