import { expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

const base = { DATABASE_URL: "file:./prisma/test.db" };

it.each([
  ["SESSION_COOKIE_NAME", "sessão inválida"],
  ["SESSION_COOKIE_NAME", "__Host-custom"],
  ["SESSION_COOKIE_NAME", "__Secure-local"],
  ["SESSION_TTL_HOURS", "25"],
  ["SESSION_IDLE_TIMEOUT_MINUTES", "61"],
  ["AUTH_RATE_LIMIT_WINDOW_MINUTES", "0"],
  ["AUTH_RATE_LIMIT_MAX_ATTEMPTS", "31"],
  ["AUTH_RATE_LIMIT_MAX_IP_ATTEMPTS", "0"],
])("rejeita limite ou formato inseguro em %s", (name, value) => {
  expect(() => parseEnv({ ...base, [name]: value })).toThrow(name);
});

it("exige que a janela de escrita seja menor que a expiração por inatividade", () => {
  expect(() => parseEnv({
    ...base, SESSION_IDLE_TIMEOUT_MINUTES: "1", SESSION_ACTIVITY_UPDATE_INTERVAL_SECONDS: "60",
  })).toThrow("SESSION_ACTIVITY_UPDATE_INTERVAL_SECONDS");
});

it("rejeita origem HTTP em produção e configura cookie Secure", () => {
  expect(() => parseEnv({
    ...base, NODE_ENV: "production", FRONTEND_ORIGIN: "http://portfolio.example",
  })).toThrow("FRONTEND_ORIGIN");
  const config = parseEnv({ ...base, NODE_ENV: "production", FRONTEND_ORIGIN: "https://portfolio.example" });
  expect(config.auth.session).toMatchObject({ cookieName: "__Secure-portfolio_session", secure: true });
});
