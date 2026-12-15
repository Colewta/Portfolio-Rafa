import { createHash } from "node:crypto";
import { pino } from "pino";
import request, { type Response } from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { createLogger } from "../src/lib/logger.js";
import { verifyPassword } from "../src/lib/password.js";
import { createPrismaClient } from "../src/lib/prisma.js";
import { createAdmin, resetAdminPassword } from "../src/services/admin.service.js";
import { purgeExpiredSessions } from "../src/services/session.service.js";
import { createTestDatabase } from "./fixtures/database.js";

const origin = "http://localhost:5173";
const base = "/api/v1/auth";
const account = { name: "Conta fictícia", email: "admin@example.test", password: " frase fictícia com espaços! " };
const secondAccount = { ...account, name: "Outra conta fictícia", email: "other@example.test" };
const inactiveAccount = { ...account, email: "inactive@example.test" };
const wrongPassword = "frase fictícia incorreta";

let fixture: Awaited<ReturnType<typeof createTestDatabase>>;
let admin: Awaited<ReturnType<typeof createAdmin>>;
let api: ReturnType<typeof request>;

function makeClient(overrides: NodeJS.ProcessEnv = {}, logger = createLogger("silent"), prisma = fixture.prisma) {
  const config = parseEnv({ NODE_ENV: "test", DATABASE_URL: fixture.databaseUrl, ...overrides });
  return request(createApp({
    logger,
    prisma,
    auth: config.auth,
    frontendOrigins: config.frontendOrigins,
    checkDatabase: async () => {},
  }));
}

function signIn(client = api, email = account.email, password = account.password) {
  return client.post(base + "/login").set("Origin", origin).send({ email, password });
}

function setCookie(response: Response): string {
  const values = response.headers["set-cookie"] as string[] | undefined;
  const header = values?.[0];
  if (!header) throw new Error("A autenticação não retornou Set-Cookie.");
  return header;
}

function cookiePair(response: Response): string {
  return setCookie(response).split(";", 1)[0] ?? "";
}

function tokenHash(cookie: string) {
  return createHash("sha256").update(cookie.slice(cookie.indexOf("=") + 1)).digest("hex");
}

function expectCode(response: Response, code: string) {
  expect(response.body).toEqual({
    error: { code, message: expect.any(String), requestId: response.headers["x-request-id"] },
  });
}

beforeAll(async () => {
  fixture = await createTestDatabase();
  admin = await createAdmin(fixture.prisma, account);
  await createAdmin(fixture.prisma, secondAccount);
  const inactive = await createAdmin(fixture.prisma, inactiveAccount);
  await fixture.prisma.adminUser.update({ where: { id: inactive.id }, data: { isActive: false } });
});

beforeEach(async () => {
  await fixture.prisma.session.deleteMany();
  api = makeClient();
});

afterAll(async () => {
  await fixture?.dispose();
});

describe("Contas administrativas", () => {
  it("normaliza o e-mail e armazena Argon2id com salt e parâmetros configurados", async () => {
    const input = { ...account, email: "  PROVISIONAR@Example.Test  ", name: " Conta criada " };
    const created = await createAdmin(fixture.prisma, input);
    const stored = await fixture.prisma.adminUser.findUniqueOrThrow({ where: { id: created.id } });
    const differentAdmin = await fixture.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });

    expect(created).toEqual({ id: stored.id, email: "provisionar@example.test", name: "Conta criada" });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(stored.passwordHash).not.toBe(differentAdmin.passwordHash);
    await expect(verifyPassword(input.password, stored.passwordHash)).resolves.toBe(true);
    await expect(verifyPassword(input.password.trim(), stored.passwordHash)).resolves.toBe(false);
    await expect(verifyPassword(input.password, "formato-inválido")).resolves.toBe(false);
  });

  it("rejeita e-mails duplicados após normalizar o identificador", async () => {
    await expect(createAdmin(fixture.prisma, { ...account, email: " ADMIN@EXAMPLE.TEST " }))
      .rejects.toMatchObject({ status: 409, code: "ADMIN_EXISTS" });
    expect(await fixture.prisma.adminUser.count({ where: { email: account.email } })).toBe(1);
  });

  it("rejeita senha curta e aceita frase longa com Unicode", async () => {
    await expect(createAdmin(fixture.prisma, { ...account, password: "a".repeat(14) }))
      .rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });

    const longAccount = { ...account, email: "long@example.test", password: "🦋".repeat(128) + " ".repeat(128) };
    const created = await createAdmin(fixture.prisma, longAccount);
    const response = await signIn(api, longAccount.email, longAccount.password).expect(200);
    expect(response.body).toEqual({ data: created });
    await signIn(api, longAccount.email, longAccount.password + "a").expect(400);
  });

  it("redefine a senha com revogação de todas as sessões da conta em uma operação", async () => {
    const resetAccount = { ...account, email: "reset@example.test" };
    const created = await createAdmin(fixture.prisma, resetAccount);
    const first = cookiePair(await signIn(api, resetAccount.email).expect(200));
    const second = cookiePair(await signIn(api, resetAccount.email).expect(200));
    const other = cookiePair(await signIn(api, secondAccount.email).expect(200));
    const newPassword = " nova frase de teste 42 ";
    const result = await resetAdminPassword(fixture.prisma, {
      email: " RESET@EXAMPLE.TEST ", password: newPassword,
    });

    expect(result).toEqual({ adminId: created.id, revokedSessions: 2 });
    await api.get(base + "/me").set("Cookie", first).expect(401);
    await api.get(base + "/me").set("Cookie", second).expect(401);
    await api.get(base + "/me").set("Cookie", other).expect(200);
    await signIn(api, resetAccount.email, resetAccount.password).expect(401);
    await signIn(api, resetAccount.email, newPassword).expect(200);
  });
});

describe("Login e cookies", () => {
  it("cria uma sessão por login e guarda somente o hash do token", async () => {
    const response = await signIn(api, " ADMIN@EXAMPLE.TEST ")
      .set("Cookie", "portfolio_session=" + "A".repeat(43))
      .expect("Cache-Control", "no-store")
      .expect("Access-Control-Allow-Origin", origin)
      .expect("Access-Control-Allow-Credentials", "true")
      .expect(200);
    const cookie = cookiePair(response);
    const header = setCookie(response);
    const session = await fixture.prisma.session.findFirstOrThrow();
    const next = await signIn().expect(200);

    expect(response.body).toEqual({ data: admin });
    expect(cookie).toMatch(/^portfolio_session=[a-zA-Z0-9_-]{43}$/);
    expect(cookie).not.toBe("portfolio_session=" + "A".repeat(43));
    expect(cookiePair(next)).not.toBe(cookie);
    expect(session.adminUserId).toBe(admin.id);
    expect(session.tokenHash).toBe(tokenHash(cookie));
    expect(session.expiresAt.getTime() - session.createdAt.getTime()).toBe(86_400_000);
    expect(header).toContain("Path=/api/v1");
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Strict");
    expect(header).toContain("Expires=" + session.expiresAt.toUTCString());
    expect(header).not.toMatch(/; (Domain=|Secure(?:;|$))/);
    expect(await fixture.prisma.session.count()).toBe(2);
  });

  it("mantém a mesma resposta para senha errada, conta inexistente e conta desativada", async () => {
    const attempts = await Promise.all([
      signIn(api, account.email, wrongPassword),
      signIn(api, "absent@example.test"),
      signIn(api, inactiveAccount.email),
    ]);
    const messages = attempts.map((response) => {
      expect(response.status).toBe(401);
      expect(response.headers["set-cookie"]).toBeUndefined();
      expectCode(response, "INVALID_CREDENTIALS");
      return response.body.error.message;
    });

    expect(new Set(messages)).toEqual(new Set(["E-mail ou senha inválidos."]));
    expect(await fixture.prisma.session.count()).toBe(0);
  });

  it("envia e remove cookie Secure de escopo idêntico em produção", async () => {
    const productionOrigin = "https://portfolio.example";
    const production = makeClient({
      NODE_ENV: "production", FRONTEND_ORIGIN: productionOrigin, SESSION_COOKIE_NAME: "session_prod",
    });
    const created = await production.post(base + "/login").set("Origin", productionOrigin)
      .send({ email: account.email, password: account.password }).expect(200);
    const cleared = await production.post(base + "/logout").set("Origin", productionOrigin)
      .set("Cookie", cookiePair(created)).expect(200);

    expect(cookiePair(created)).toMatch(/^session_prod=/);
    expect(cookiePair(cleared)).toBe("session_prod=");
    for (const response of [created, cleared]) {
      expect(setCookie(response)).toContain("Path=/api/v1");
      expect(setCookie(response)).toContain("Secure");
      expect(setCookie(response)).toContain("HttpOnly");
      expect(setCookie(response)).toContain("SameSite=Strict");
      expect(setCookie(response)).not.toContain("Domain=");
    }
    expect(setCookie(cleared)).toContain("Expires=Thu, 01 Jan 1970");
  });

  it.each([
    { email: "invalido", password: "x" },
    { email: account.email, password: "" },
    { email: account.email, password: "x", isActive: true },
  ])("retorna 400 para corpo de login inválido", async (body) => {
    const response = await api.post(base + "/login").set("Origin", origin).send(body).expect(400);
    expectCode(response, "VALIDATION_ERROR");
  });

  it("exige Content-Type de JSON para login", async () => {
    const response = await api.post(base + "/login").set("Origin", origin)
      .type("form").send({ email: account.email, password: account.password }).expect(415);
    expectCode(response, "UNSUPPORTED_MEDIA_TYPE");
  });
});

describe("Autenticação e revogação", () => {
  it("retorna a identidade mínima em /me e mantém as rotas de portfólio públicas", async () => {
    const cookie = cookiePair(await signIn().expect(200));
    const response = await api.get(base + "/me").set("Cookie", cookie).expect("Cache-Control", "no-store").expect(200);
    expect(response.body).toEqual({ data: admin });

    await api.get("/api/v1/projects").expect(200);
    await api.get("/api/v1/categories").expect(200);
  });

  it.each(["", "portfolio_session=curto", "portfolio_session=" + "B".repeat(43)])(
    "retorna 401 para cookie ausente ou inválido", async (cookie) => {
      const response = await api.get(base + "/me").set("Cookie", cookie).expect("Cache-Control", "no-store").expect(401);
      expectCode(response, "AUTHENTICATION_REQUIRED");
    },
  );

  it("mantém falha de banco no tratamento de infraestrutura", async () => {
    const cookie = cookiePair(await signIn().expect(200));
    const unavailable = createPrismaClient("file::memory:");
    try {
      const broken = makeClient({}, createLogger("silent"), unavailable);
      const response = await broken.get(base + "/me").set("Cookie", cookie).expect(500);
      expectCode(response, "INTERNAL_ERROR");
    } finally {
      await unavailable.$disconnect();
    }
  });

  it.each(["expiresAt", "lastActivityAt"] as const)("rejeita sessão expirada por %s", async (field) => {
    const cookie = cookiePair(await signIn().expect(200));
    await fixture.prisma.session.update({
      where: { tokenHash: tokenHash(cookie) },
      data: { [field]: new Date(Date.now() - 7_200_000) },
    });
    await api.get(base + "/me").set("Cookie", cookie).expect(401);
  });

  it("agrega escritas de atividade administrativa e preserva o prazo absoluto", async () => {
    const cookie = cookiePair(await signIn().expect(200));
    const where = { tokenHash: tokenHash(cookie) };
    const original = await fixture.prisma.session.findUniqueOrThrow({ where });
    await api.get("/api/v1/admin/categories").set("Cookie", cookie).expect(200);
    expect(await fixture.prisma.session.findUniqueOrThrow({ where })).toEqual(original);

    const lastActivityAt = new Date(Date.now() - 45_000);
    await fixture.prisma.session.update({ where, data: { lastActivityAt } });
    await api.get("/api/v1/admin/categories").set("Cookie", cookie).expect(200);
    const touched = await fixture.prisma.session.findUniqueOrThrow({ where });
    expect(touched.lastActivityAt.getTime()).toBeGreaterThan(lastActivityAt.getTime());
    expect(touched.expiresAt).toEqual(original.expiresAt);
  });

  it("valida consultas passivas sem deslocar o prazo de inatividade", async () => {
    const client = makeClient({ SESSION_IDLE_TIMEOUT_MINUTES: "1" });
    const cookie = cookiePair(await signIn(client).expect(200));
    const where = { tokenHash: tokenHash(cookie) };
    const lastActivityAt = new Date(Date.now() - 45_000);
    const original = await fixture.prisma.session.update({ where, data: { lastActivityAt } });
    for (let check = 0; check < 3; check++) {
      await client.get(base + "/me").set("Cookie", cookie).expect(200);
    }
    expect(await fixture.prisma.session.findUniqueOrThrow({ where })).toEqual(original);
    await fixture.prisma.session.update({
      where,
      data: { lastActivityAt: new Date(lastActivityAt.getTime() - 20_000) },
    });
    await client.get(base + "/me").set("Cookie", cookie).expect(401);
    await client.get("/api/v1/admin/categories").set("Cookie", cookie).expect(401);
  });

  it("bloqueia sessões existentes quando a conta é desativada", async () => {
    const cookie = cookiePair(await signIn().expect(200));
    await fixture.prisma.adminUser.update({ where: { id: admin.id }, data: { isActive: false } });
    try {
      await api.get(base + "/me").set("Cookie", cookie).expect(401);
    } finally {
      await fixture.prisma.adminUser.update({ where: { id: admin.id }, data: { isActive: true } });
    }
  });

  it("revoga a sessão atual e torna logout idempotente", async () => {
    const first = cookiePair(await signIn().expect(200));
    const second = cookiePair(await signIn().expect(200));

    for (const cookie of [first, first, ""]) {
      const response = await api.post(base + "/logout").set("Origin", origin).set("Cookie", cookie).expect(200);
      expect(response.body).toEqual({ data: null });
      expect(cookiePair(response)).toBe("portfolio_session=");
    }
    await api.get(base + "/me").set("Cookie", first).expect(401);
    await api.get(base + "/me").set("Cookie", second).expect(200);
    expect(await fixture.prisma.session.count()).toBe(1);
  });

  it("exige sessão em logout-all e revoga somente as sessões daquela conta", async () => {
    const first = cookiePair(await signIn().expect(200));
    const second = cookiePair(await signIn().expect(200));
    const other = cookiePair(await signIn(api, secondAccount.email).expect(200));

    await api.post(base + "/logout-all").set("Origin", origin).expect(401);
    const response = await api.post(base + "/logout-all").set("Origin", origin).set("Cookie", first).expect(200);
    expect(response.body).toEqual({ data: null });
    expect(cookiePair(response)).toBe("portfolio_session=");
    await api.get(base + "/me").set("Cookie", first).expect(401);
    await api.get(base + "/me").set("Cookie", second).expect(401);
    await api.get(base + "/me").set("Cookie", other).expect(200);
    expect(await fixture.prisma.session.count()).toBe(1);
  });

  it("remove sessões com prazo absoluto ou inatividade vencidos", async () => {
    const now = new Date();
    const idleMs = 3_600_000;
    const absolute = cookiePair(await signIn().expect(200));
    const idle = cookiePair(await signIn().expect(200));
    const recent = cookiePair(await signIn().expect(200));

    await fixture.prisma.session.update({
      where: { tokenHash: tokenHash(absolute) },
      data: { expiresAt: now },
    });
    await fixture.prisma.session.update({
      where: { tokenHash: tokenHash(idle) },
      data: { lastActivityAt: new Date(now.getTime() - idleMs) },
    });

    expect(await purgeExpiredSessions(fixture.prisma, idleMs, now)).toEqual({ count: 2 });
    expect((await fixture.prisma.session.findFirstOrThrow()).tokenHash).toBe(tokenHash(recent));
  });
});

describe("Proteções da autenticação", () => {
  it.each([undefined, "null", "https://outro.example", "http://localhost:5173/caminho", origin + ", null"])(
    "bloqueia login CSRF com Origin %s",
    async (source) => {
      const login = api.post(base + "/login").set("Referer", origin + "/admin");
      if (source !== undefined) login.set("Origin", source);
      const response = await login.send({ email: account.email, password: account.password }).expect(403);
      expectCode(response, "UNTRUSTED_ORIGIN");
      expect(response.headers["access-control-allow-credentials"]).toBeUndefined();
      expect(await fixture.prisma.session.count()).toBe(0);
    },
  );

  it.each(["logout", "logout-all"])("bloqueia CSRF em %s e mantém a sessão válida", async (route) => {
    const cookie = cookiePair(await signIn().expect(200));
    const response = await api.post(base + "/" + route).set("Origin", "http://localhost:5173.evil.example")
      .set("Cookie", cookie).expect(403);
    expectCode(response, "UNTRUSTED_ORIGIN");
    expect(response.headers["set-cookie"]).toBeUndefined();
    await api.get(base + "/me").set("Cookie", cookie).expect(200);
  });

  it("autoriza preflight com credenciais somente da origem cadastrada", async () => {
    await api.options(base + "/login").set("Origin", origin)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type")
      .expect("Access-Control-Allow-Credentials", "true")
      .expect("Access-Control-Allow-Origin", origin).expect(204);
  });

  it("agrega tentativas pelo e-mail normalizado e mantém outros e-mails independentes", async () => {
    const limited = makeClient({ AUTH_RATE_LIMIT_MAX_ATTEMPTS: "2" });
    await signIn(limited, account.email, wrongPassword).expect(401);
    await signIn(limited, " ADMIN@EXAMPLE.TEST ", wrongPassword).expect(401);
    const response = await signIn(limited).expect(429);
    expectCode(response, "LOGIN_RATE_LIMITED");
    expect(response.headers["retry-after"]).toMatch(/^\d+$/);
    await signIn(limited, secondAccount.email).expect(200);
  });

  it("limita IP mesmo com e-mails e X-Forwarded-For diferentes", async () => {
    const limited = makeClient({ AUTH_RATE_LIMIT_MAX_IP_ATTEMPTS: "2" });
    await signIn(limited, "first@example.test").set("X-Forwarded-For", "192.0.2.1").expect(401);
    await signIn(limited, "second@example.test").set("X-Forwarded-For", "192.0.2.2").expect(401);
    const response = await signIn(limited).set("X-Forwarded-For", "192.0.2.3").expect(429);
    expectCode(response, "LOGIN_RATE_LIMITED");
  });

  it("registra eventos e identificadores sem registrar segredos ou e-mails", async () => {
    const lines: string[] = [];
    const logger = pino({ base: null }, { write: (line: string) => { lines.push(line); } });
    const observed = makeClient({}, logger);
    const response = await signIn(observed).set("Authorization", "Bearer secret-header").expect(200);
    const cookie = cookiePair(response);
    const stored = await fixture.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    await signIn(observed, account.email, wrongPassword).expect(401);
    await observed.post(base + "/logout").set("Origin", origin).set("Cookie", cookie).expect(200);

    const log = lines.join("");
    for (const value of [account.email, account.password, wrongPassword, stored.passwordHash, cookie.slice(cookie.indexOf("=") + 1), tokenHash(cookie), "secret-header"]) {
      expect(log).not.toContain(value);
    }
    expect(lines.map((line) => JSON.parse(line))).toContainEqual(expect.objectContaining({
      event: "admin.login.succeeded",
      req: expect.objectContaining({ id: response.headers["x-request-id"] }),
    }));
    expect(log).toContain("admin.login.failed");
    expect(log).toContain("admin.logout");
  });
});
