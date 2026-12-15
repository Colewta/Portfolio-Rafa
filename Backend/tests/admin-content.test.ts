import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pino } from "pino";
import request, { type Response } from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { createLogger } from "../src/lib/logger.js";
import { createAdmin } from "../src/services/admin.service.js";
import { createPortfolioFixture } from "./fixtures/portfolio.js";

const origin = "http://localhost:5173";
const adminPath = "/api/v1/admin";
const credentials = { email: "conteudo@example.test", password: "uma frase fictícia de integração" };
const projectInput = { title: "Habitação e Requalificação Urbana", categoryId: "cat-arquitetura" };
const silent = createLogger("silent");
let fixture: Awaited<ReturnType<typeof createPortfolioFixture>>;
let api: ReturnType<typeof request>;
let admin: Awaited<ReturnType<typeof createAdmin>>;
let cookie: string;

function makeClient(logger = silent) {
  const config = parseEnv({ NODE_ENV: "test", DATABASE_URL: fixture.databaseUrl });
  return request(createApp({
    frontendOrigins: config.frontendOrigins,
    prisma: fixture.prisma,
    auth: config.auth,
    checkDatabase: async () => {},
    logger,
  }));
}

function adminGet(path: string) {
  return api.get(adminPath + path).set("Cookie", cookie);
}

function write(method: "post" | "patch" | "delete", path: string) {
  return api[method](adminPath + path).set("Origin", origin).set("Cookie", cookie);
}

function expectCode(response: Response, code: string) {
  expect(response.body).toEqual({
    error: { code, message: expect.any(String), requestId: response.headers["x-request-id"] },
  });
}

async function makeProject(overrides = {}) {
  const { body } = await write("post", "/projects").send({ ...projectInput, ...overrides }).expect(201);
  return body.data;
}

async function makeCategory(overrides = {}) {
  const { body } = await write("post", "/categories").send({ name: "Área de teste", ...overrides }).expect(201);
  return body.data;
}

beforeEach(async () => {
  fixture = await createPortfolioFixture();
  admin = await createAdmin(fixture.prisma, { name: "Administradora fictícia", ...credentials });
  api = makeClient();
  const login = await api.post("/api/v1/auth/login").set("Origin", origin).send(credentials).expect(200);
  const headers: unknown = login.headers["set-cookie"];
  const sessionCookie: unknown = Array.isArray(headers) ? headers[0] : headers;
  cookie = typeof sessionCookie === "string" ? sessionCookie.split(";", 1)[0] ?? "" : "";
  expect(cookie).toMatch(/^portfolio_session=.+$/);
});

afterEach(async () => {
  await fixture?.dispose();
});

describe("Autorização administrativa", () => {
  it.each(["/projects", "/projects/demo-rascunho", "/categories", "/categories/cat-arquitetura"])(
    "protege o GET %s contra acesso anônimo", async (path) => {
      const response = await api.get(adminPath + path).expect("Cache-Control", "no-store").expect(401);
      expectCode(response, "AUTHENTICATION_REQUIRED");
    },
  );

  it("bloqueia a escrita de um cliente sem sessão", async () => {
    expectCode(await api.post(adminPath + "/projects").set("Origin", origin).send(projectInput).expect(401),
      "AUTHENTICATION_REQUIRED");
  });

  it.each(["invalid", "expired", "revoked", "disabled"] as const)("rejeita sessão %s", async (state) => {
    const where = { tokenHash: createHash("sha256").update(cookie.split("=")[1] ?? "").digest("hex") };

    if (state === "invalid") cookie = "portfolio_session=invalido";
    if (state === "expired") await fixture.prisma.session.update({ where, data: { expiresAt: new Date(0) } });
    if (state === "revoked") await api.post("/api/v1/auth/logout").set("Origin", origin).set("Cookie", cookie).expect(200);
    if (state === "disabled") await fixture.prisma.adminUser.update({ where: { id: admin.id }, data: { isActive: false } });
    expectCode(await adminGet("/projects").expect(401), "AUTHENTICATION_REQUIRED");
  });

  it("autoriza preflight dos métodos administrativos só para a origem confiável", async () => {
    await api.options(adminPath + "/projects/reorder").set("Origin", origin)
      .set("Access-Control-Request-Method", "PATCH").set("Access-Control-Request-Headers", "Content-Type")
      .expect("Access-Control-Allow-Origin", origin).expect("Access-Control-Allow-Credentials", "true")
      .expect("Access-Control-Allow-Methods", /PATCH.*DELETE/).expect(204);
    const unknown = await api.options(adminPath + "/projects/reorder").set("Origin", "https://outro.example")
      .set("Access-Control-Request-Method", "PATCH").expect(401);
    expect(unknown.headers["access-control-allow-credentials"]).toBeUndefined();
  });

  it.each([
    ["post", "/projects"], ["patch", "/projects/demo-casa"], ["delete", "/projects/demo-rascunho"],
    ["post", "/projects/demo-rascunho/publish"], ["patch", "/categories/reorder"],
  ] as const)("exige origem confiável em %s %s", async (method, path) => {
    const missing = await api[method](adminPath + path).set("Cookie", cookie).expect(403);
    expectCode(missing, "UNTRUSTED_ORIGIN");
    const denied = await api[method](adminPath + path).set("Cookie", cookie)
      .set("Origin", "http://localhost:5173.outro.example").expect(403);
    expectCode(denied, "UNTRUSTED_ORIGIN");
    expect(denied.headers["access-control-allow-credentials"]).toBeUndefined();
  });

  it("valida Content-Type e corpos inesperados antes de alterar recursos", async () => {
    await write("post", "/projects").type("form").send(projectInput).expect(415);
    await write("patch", "/categories/cat-arquitetura").type("text").send("dados").expect(415);
    await write("post", "/projects/demo-rascunho/publish").send({ status: "ARCHIVED" }).expect(400);
    expect((await adminGet("/projects/demo-rascunho").expect(200)).body.data.status).toBe("DRAFT");
  });

  it("registra quem alterou o recurso e omite o conteúdo do projeto", async () => {
    const lines: string[] = [];
    const loggedApi = makeClient(pino({ base: null }, { write: (line: string) => { lines.push(line); } }));
    const description = "Texto do memorial para verificar privacidade";
    const response = await loggedApi.post(adminPath + "/projects").set("Origin", origin)
      .set("Cookie", cookie).send({ ...projectInput, description }).expect(201);
    expect(lines.map((line) => JSON.parse(line))).toContainEqual(expect.objectContaining({
      event: "admin.project.create",
      adminId: admin.id,
      resourceId: response.body.data.id,
      outcome: "success",
      req: expect.objectContaining({ id: response.headers["x-request-id"] }),
    }));
    expect(lines.join("")).not.toMatch(/Texto do memorial|portfolio_session=/);
  });
});

describe("Projetos administrativos", () => {
  it("recupera a criação pelo identificador reservado e rejeita nova gravação com o mesmo identificador", async () => {
    const clientId = "5e523f7a-2b9c-4b48-9b06-c6cf40d474b3";
    const input = { ...projectInput, clientId };
    const created = await write("post", "/projects").send(input).expect(201);
    expect(created.body.data).toMatchObject({ id: clientId, status: "DRAFT" });
    await adminGet("/projects/" + clientId).expect(200);
    expectCode(await write("post", "/projects").send({ ...input, title: "Outro título" }).expect(409),
      "PROJECT_CREATE_ID_CONFLICT");
    expect(await fixture.prisma.project.count({ where: { id: clientId } })).toBe(1);
    await write("patch", "/projects/" + clientId).send({ clientId, title: "Alteração" }).expect(400);
  });

  it("lista todos os status, inclui contagem e capa, sem a galeria", async () => {
    const { body } = await adminGet("/projects").expect("Cache-Control", "no-store").expect(200);
    expect(body.pagination).toEqual({ page: 1, limit: 12, total: 5, totalPages: 1 });
    expect(new Set(body.data.map((project: { status: string }) => project.status)))
      .toEqual(new Set(["DRAFT", "PUBLISHED", "ARCHIVED"]));
    const casa = body.data.find((project: { id: string }) => project.id === "demo-casa");
    expect(casa).toMatchObject({
      sortOrder: 1, imageCount: 3, coverImage: { id: "img-02-render" },
      createdAt: expect.any(String), updatedAt: expect.any(String), publishedAt: expect.any(String),
    });
    expect(casa).not.toHaveProperty("images");
  });

  it("combina filtros, busca, ordenação e paginação", async () => {
    const published = await adminGet("/projects?category=arquitetura&status=PUBLISHED&sort=newest&limit=1&page=2").expect(200);
    expect(published.body.data.map(({ id }: { id: string }) => id)).toEqual(["demo-casa"]);
    expect(published.body.pagination).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 });

    const archived = await adminGet("/projects?search=JARDIM&status=ARCHIVED&featured=true&year=2024").expect(200);
    expect(archived.body.data.map(({ id }: { id: string }) => id)).toEqual(["demo-arquivado"]);
    await adminGet("/projects?status=archived").expect(400);
    await adminGet("/projects?limit=51").expect(400);
  });

  it("consulta por ID com a galeria ordenada e rejeita slug como ID", async () => {
    const { body } = await adminGet("/projects/demo-casa").expect(200);
    expect(body.data.images.map(({ id }: { id: string }) => id)).toEqual(["img-01-planta", "img-02-render", "img-03-foto"]);
    expect(body.data.coverImage).toEqual(body.data.images[1]);
    expectCode(await adminGet("/projects/casa-patio").expect(404), "PROJECT_NOT_FOUND");
    await adminGet("/projects/id%20inválido").expect(400);
  });

  it("cria rascunhos com slugs em português e desambiguação determinística", async () => {
    const first = await makeProject({ featured: true, description: "Memorial " + "a".repeat(12_000) });
    const second = await makeProject();
    const reserved = await makeProject({ title: "Featured" });

    expect(first).toMatchObject({
      slug: "habitacao-e-requalificacao-urbana", status: "DRAFT", featured: true, publishedAt: null, coverImage: null,
    });
    expect(second.slug).toBe("habitacao-e-requalificacao-urbana-2");
    expect(reserved.slug).toBe("featured-2");
    await api.get("/api/v1/projects/" + first.slug).expect(404);
  });

  it("mantém slugs automáticos únicos em criações concorrentes", async () => {
    const responses = await Promise.all([
      write("post", "/projects").send(projectInput),
      write("post", "/projects").send(projectInput),
    ]);
    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    expect(responses.map((response) => response.body.data.slug).sort()).toEqual([
      "habitacao-e-requalificacao-urbana", "habitacao-e-requalificacao-urbana-2",
    ]);
  });

  it("rejeita slug explícito duplicado, reservado, slug automático vazio e categoria inexistente", async () => {
    expectCode(await write("post", "/projects").send({ ...projectInput, slug: "casa-patio" }).expect(409),
      "PROJECT_SLUG_CONFLICT");
    await write("post", "/projects").send({ ...projectInput, slug: "featured" }).expect(400);
    await write("post", "/projects").send({ ...projectInput, title: "!!!" }).expect(400);
    expectCode(await write("post", "/projects").send({ ...projectInput, categoryId: "inexistente" }).expect(404),
      "CATEGORY_NOT_FOUND");
  });

  it("atualiza somente os campos enviados, com nulos explícitos e slug estável", async () => {
    const project = await makeProject({ summary: "Resumo", year: 2026, location: "Local", featured: true });
    const response = await write("patch", "/projects/" + project.id).send({ title: "Novo título", summary: null }).expect(200);

    expect(response.body.data).toMatchObject({
      title: "Novo título", slug: project.slug, summary: null, year: 2026, location: "Local", featured: true,
    });
    expectCode(await write("patch", "/projects/" + project.id).send({ categoryId: "inexistente" }).expect(404),
      "CATEGORY_NOT_FOUND");
    expect((await adminGet("/projects/" + project.id).expect(200)).body.data.category.id).toBe("cat-arquitetura");
  });

  it.each([{}, { id: "id" }, { status: "PUBLISHED" }, { publishedAt: "2026-12-13" },
    { createdAt: "2026-12-13" }, { updatedAt: "2026-12-13" }, { title: null }, { featured: "true" }, { images: [] }])(
    "rejeita alterações vazias, desconhecidas ou inválidas em PATCH", async (body) => {
      expectCode(await write("patch", "/projects/demo-rascunho").send(body).expect(400), "VALIDATION_ERROR");
    },
  );

  it("rejeita status em POST e bloqueia mudança de slug até voltar a rascunho", async () => {
    await write("post", "/projects").send({ ...projectInput, status: "PUBLISHED" }).expect(400);
    const conflict = await write("patch", "/projects/demo-casa").send({ slug: "outro-slug" }).expect(409);
    expectCode(conflict, "PROJECT_SLUG_LOCKED");
    await write("post", "/projects/demo-casa/unpublish").expect(200);
    expectCode(await write("patch", "/projects/demo-casa").send({ slug: "vila-jardim" }).expect(409),
      "PROJECT_SLUG_CONFLICT");
    const renamed = await write("patch", "/projects/demo-casa").send({ slug: "outro-slug" }).expect(200);
    expect(renamed.body.data.slug).toBe("outro-slug");
  });

  it("exclui rascunho sem imagens e retorna 404 na repetição", async () => {
    await write("delete", "/projects/demo-rascunho").expect(204);
    expectCode(await write("delete", "/projects/demo-rascunho").expect(404), "PROJECT_NOT_FOUND");
  });

  it("protege projetos publicados, arquivados e rascunhos com imagens", async () => {
    for (const id of ["demo-casa", "demo-arquivado"]) {
      expectCode(await write("delete", "/projects/" + id).expect(409), "PROJECT_DELETE_NOT_ALLOWED");
    }
    await write("post", "/projects/demo-casa/unpublish").expect(200);
    expectCode(await write("delete", "/projects/demo-casa").expect(409), "PROJECT_DELETE_NOT_ALLOWED");
    expect(await fixture.prisma.projectImage.count({ where: { projectId: "demo-casa" } })).toBe(3);
  });
});

describe("Publicação", () => {
  it("publica e despublica imediatamente no detalhe, categorias e destaques públicos", async () => {
    const draft = await makeProject({ featured: true, slug: "novo-destaque" });
    const published = await write("post", "/projects/" + draft.id + "/publish").expect(200);
    expect(published.body.data).toMatchObject({ status: "PUBLISHED", publishedAt: expect.any(String), coverImage: null });
    await api.get("/api/v1/projects/novo-destaque").expect(200);
    expect((await api.get("/api/v1/projects/featured").expect(200)).body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: draft.id })]),
    );
    expect((await api.get("/api/v1/categories").expect(200)).body.data[0].projectCount).toBe(3);

    const unpublished = await write("post", "/projects/" + draft.id + "/unpublish").expect(200);
    expect(unpublished.body.data).toMatchObject({ status: "DRAFT", publishedAt: null, featured: true });
    await api.get("/api/v1/projects/novo-destaque").expect(404);
    expect((await api.get("/api/v1/categories").expect(200)).body.data[0].projectCount).toBe(2);
  });

  it("arquiva preservando dados e restaura para rascunho antes de republicar", async () => {
    const original = (await adminGet("/projects/demo-casa").expect(200)).body.data;
    const archived = (await write("post", "/projects/demo-casa/archive").expect(200)).body.data;
    expect(archived).toEqual({ ...original, status: "ARCHIVED", updatedAt: expect.any(String) });
    await api.get("/api/v1/projects/casa-patio").expect(404);
    expectCode(await write("post", "/projects/demo-casa/publish").expect(409), "INVALID_PROJECT_STATUS_TRANSITION");
    const restored = (await write("post", "/projects/demo-casa/unpublish").expect(200)).body.data;
    expect(restored).toEqual({ ...archived, status: "DRAFT", publishedAt: null, updatedAt: expect.any(String) });
    const republished = (await write("post", "/projects/demo-casa/publish").expect(200)).body.data;
    expect(republished.status).toBe("PUBLISHED");
    expect(Date.parse(republished.publishedAt)).toBeGreaterThan(Date.parse(original.publishedAt));
  });

  it("mantém publish, archive e unpublish idempotentes, inclusive publish concorrente", async () => {
    const concurrent = await Promise.all([
      write("post", "/projects/demo-rascunho/publish"),
      write("post", "/projects/demo-rascunho/publish"),
    ]);
    expect(concurrent.map((response) => response.status)).toEqual([200, 200]);
    expect(concurrent[0]?.body).toEqual(concurrent[1]?.body);
    for (const action of ["archive", "unpublish"]) {
      const first = await write("post", "/projects/demo-rascunho/" + action).expect(200);
      const again = await write("post", "/projects/demo-rascunho/" + action).expect(200);
      expect(again.body).toEqual(first.body);
    }
  });

  it("proíbe arquivar rascunhos e publicar registros legados com slug inválido", async () => {
    expectCode(await write("post", "/projects/demo-rascunho/archive").expect(409), "INVALID_PROJECT_STATUS_TRANSITION");
    await fixture.prisma.project.update({ where: { id: "demo-rascunho" }, data: { slug: "featured" } });
    await write("post", "/projects/demo-rascunho/publish").expect(400);
    expectCode(await write("post", "/projects/inexistente/publish").expect(404), "PROJECT_NOT_FOUND");
  });
});

describe("Categorias e ordenação", () => {
  it("cria e edita categorias, conserva slug ao renomear e verifica unicidade", async () => {
    const category = await makeCategory();
    const duplicate = await makeCategory();
    expect(category).toMatchObject({ slug: "area-de-teste", projectCount: 0, publishedProjectCount: 0 });
    expect(duplicate.slug).toBe("area-de-teste-2");
    expectCode(await write("post", "/categories").send({ name: "Duplicada", slug: category.slug }).expect(409),
      "CATEGORY_SLUG_CONFLICT");
    await write("patch", "/categories/" + category.id).send({}).expect(400);
    await write("patch", "/categories/" + category.id).send({ createdAt: "2026-12-13" }).expect(400);
    const updated = await write("patch", "/categories/" + category.id).send({ name: "Área atualizada", description: null }).expect(200);
    expect(updated.body.data).toMatchObject({ name: "Área atualizada", slug: category.slug, description: null });
    expect((await adminGet("/categories/" + category.id).expect(200)).body).toEqual(updated.body);
    await write("delete", "/categories/" + category.id).expect(204);
    expectCode(await adminGet("/categories/" + category.id).expect(404), "CATEGORY_NOT_FOUND");
  });

  it("conta projetos de todos os status e impede excluir categorias com qualquer associação", async () => {
    const { body } = await adminGet("/categories").expect(200);
    expect(body.data.map(({ projectCount, publishedProjectCount }: { projectCount: number; publishedProjectCount: number }) =>
      [projectCount, publishedProjectCount],
    )).toEqual([[3, 2], [1, 1], [1, 0]]);

    const draftOnly = await makeCategory({ name: "Rascunhos" });
    const draft = await makeProject({ categoryId: draftOnly.id });
    for (const id of ["cat-interiores", "cat-urbanismo", draftOnly.id]) {
      expectCode(await write("delete", "/categories/" + id).expect(409), "CATEGORY_IN_USE");
    }
    expect((await adminGet("/projects/" + draft.id).expect(200)).body.data.category.id).toBe(draftOnly.id);
  });

  it("reordena subconjuntos sem alterar os demais e reflete a nova ordem pública", async () => {
    await write("patch", "/projects/reorder").send({ items: [{ id: "demo-pavilhao", sortOrder: 0 }] }).expect(204);
    await write("patch", "/categories/reorder").send({ items: [{ id: "cat-urbanismo", sortOrder: 0 }] }).expect(204);

    const projects = await api.get("/api/v1/projects").expect(200);
    expect(projects.body.data.map(({ id }: { id: string }) => id)).toEqual(["demo-pavilhao", "demo-casa", "demo-estudio"]);
    expect((await adminGet("/projects/demo-casa").expect(200)).body.data.sortOrder).toBe(1);
    const categories = await api.get("/api/v1/categories").expect(200);
    expect(categories.body.data.map(({ id }: { id: string }) => id)).toEqual(["cat-urbanismo", "cat-arquitetura", "cat-interiores"]);
    expect((await adminGet("/categories/cat-interiores").expect(200)).body.data.sortOrder).toBe(2);
    expectCode(await adminGet("/categories/reorder").expect(404), "NOT_FOUND");
  });

  it.each([
    ["/projects/reorder", "/projects/demo-casa", "demo-casa", "PROJECT_NOT_FOUND"],
    ["/categories/reorder", "/categories/cat-arquitetura", "cat-arquitetura", "CATEGORY_NOT_FOUND"],
  ])("faz rollback de toda a reordenação em %s quando um ID não existe", async (path, detailPath, id, code) => {
    expectCode(await write("patch", path).send({ items: [{ id, sortOrder: 99 }, { id: "inexistente", sortOrder: 4 }] })
      .expect(404), code);
    expect((await adminGet(detailPath).expect(200)).body.data.sortOrder).toBe(1);
  });

  it.each([
    [{ id: "demo-casa", sortOrder: 0 }, { id: "demo-casa", sortOrder: 2 }],
    [{ id: "id inválido", sortOrder: 2 }],
    [{ id: "demo-casa", sortOrder: -1 }],
    [{ id: "demo-casa", sortOrder: 1.5 }],
    Array.from({ length: 101 }, (_, index) => ({ id: "id-" + index, sortOrder: index })),
  ])("rejeita reordenação inválida", async (...items) => {
    await write("patch", "/projects/reorder").send({ items }).expect(400);
  });
});

describe("Integridade das capas", () => {
  it("permite várias imagens sem capa e impede marcar duas capas no mesmo projeto", async () => {
    const projectId = "demo-rascunho";
    const image = { projectId, alt: "Imagem fictícia", type: "RENDER" as const };
    const first = await fixture.prisma.projectImage.create({ data: { ...image, url: "/first.png" } });
    const second = await fixture.prisma.projectImage.create({ data: { ...image, url: "/second.png" } });
    expect((await adminGet("/projects/" + projectId).expect(200)).body.data.coverImage).toBeNull();

    await fixture.prisma.projectImage.update({ where: { id: first.id }, data: { isCover: true } });
    await expect(fixture.prisma.projectImage.update({ where: { id: second.id }, data: { isCover: true } }))
      .rejects.toMatchObject({ code: "P2002" });
    const { body } = await adminGet("/projects/" + projectId).expect(200);
    expect(body.data).toMatchObject({ coverImage: { id: first.id }, imageCount: 2 });
  });

  it("recusa a migration quando há capas legadas duplicadas, preservando os registros", () => {
    const sqlite = new DatabaseSync(":memory:");
    const migration = (folder: string) => readFileSync(
      new URL("../prisma/migrations/" + folder + "/migration.sql", import.meta.url), "utf8",
    );
    try {
      sqlite.exec(migration("20261211153745_init"));
      sqlite.exec(`
        INSERT INTO Category (id, name, slug, updatedAt) VALUES ('cat-legacy', 'Categoria', 'categoria', CURRENT_TIMESTAMP);
        INSERT INTO Project (id, title, slug, categoryId, updatedAt)
          VALUES ('legacy', 'Legado', 'legado', 'cat-legacy', CURRENT_TIMESTAMP);
        INSERT INTO ProjectImage (id, projectId, url, alt, type, isCover, updatedAt) VALUES
          ('first', 'legacy', '/1.png', 'Primeira', 'RENDER', 1, CURRENT_TIMESTAMP),
          ('second', 'legacy', '/2.png', 'Segunda', 'RENDER', 1, CURRENT_TIMESTAMP);
      `);
      expect(() => sqlite.exec(migration("20261213120000_single_project_cover"))).toThrow(/UNIQUE constraint/);
      expect(sqlite.prepare("SELECT count(*) AS total FROM ProjectImage WHERE isCover = 1").get()?.total).toBe(2);
    } finally {
      sqlite.close();
    }
  });
});
