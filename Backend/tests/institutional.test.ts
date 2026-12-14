import { createHash } from "node:crypto";
import { pino } from "pino";
import request, { type Response } from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { createLogger } from "../src/lib/logger.js";
import { createAdmin } from "../src/services/admin.service.js";
import { initializeInstitutionalContent } from "../src/services/institutional-content.service.js";
import { createPortfolioFixture } from "./fixtures/portfolio.js";

const origin = "http://localhost:5173";
const publicApi = "/api/v1";
const adminApi = publicApi + "/admin";
const credentials = { email: "admin-institucional@example.test", password: "frase fictícia para testes institucionais" };
const social = { platform: "website", label: "Site fictício", url: "https://example.test/portfolio" };
const service = { title: "Área fictícia", description: "Conteúdo de teste" };

let fixture: Awaited<ReturnType<typeof createPortfolioFixture>>;
let api: ReturnType<typeof request>;
let admin: Awaited<ReturnType<typeof createAdmin>>;
let cookie: string;

function makeApi(logger = createLogger("silent")) {
  const config = parseEnv({ NODE_ENV: "test", DATABASE_URL: fixture.databaseUrl });
  return request(createApp({
    frontendOrigins: config.frontendOrigins,
    auth: config.auth,
    prisma: fixture.prisma,
    checkDatabase: async () => {},
    logger,
  }));
}

function readAdmin(path: string) {
  return api.get(adminApi + path).set("Cookie", cookie);
}

function write(method: "post" | "patch" | "delete", path: string) {
  return api[method](adminApi + path).set("Cookie", cookie).set("Origin", origin);
}

function expectCode(response: Response, code: string) {
  expect(response.body).toEqual({
    error: { code, message: expect.any(String), requestId: response.headers["x-request-id"] },
  });
}

beforeEach(async () => {
  fixture = await createPortfolioFixture();
  admin = await createAdmin(fixture.prisma, { name: "Administradora fictícia", ...credentials });
  api = makeApi();
  const login = await api.post(publicApi + "/auth/login").set("Origin", origin).send(credentials).expect(200);
  const headers: unknown = login.headers["set-cookie"];
  const first: unknown = Array.isArray(headers) ? headers[0] : headers;
  cookie = typeof first === "string" ? first.split(";", 1)[0] ?? "" : "";
  expect(cookie).toMatch(/^portfolio_session=.+$/);
});

afterEach(async () => {
  await fixture?.dispose();
});

describe("Perfil, textos institucionais e privacidade", () => {
  it("retorna padrões estáveis sem conteúdo cadastrado e sem persistir durante leituras", async () => {
    const profile = await api.get(publicApi + "/profile").expect("Cache-Control", "no-cache").expect(200);
    expect(profile.body).toEqual({ data: {
      displayName: null, professionalTitle: null, shortBio: null, biography: null, location: null,
      publicEmail: null, publicPhone: null, whatsapp: null, availability: "UNSPECIFIED", availabilityMessage: null,
    } });
    const site = await api.get(publicApi + "/site").expect("Cache-Control", "no-cache").expect(200);
    expect(site.body.data).toMatchObject({ siteName: null, seoTitle: null, heroTitle: null, socialLinks: [], services: [] });

    expect((await readAdmin("/profile").expect("Cache-Control", "no-store").expect(200)).body).toEqual(profile.body);
    expect((await readAdmin("/site").expect("Cache-Control", "no-store").expect(200)).body.data)
      .toMatchObject({ siteName: null, contactDescription: null });
    expect(await fixture.prisma.professionalProfile.count()).toBe(0);
    expect(await fixture.prisma.siteSettings.count()).toBe(0);
    expect(JSON.stringify([profile.body, site.body])).not.toContain(credentials.email);
  });

  it("cria o perfil sob demanda e preserva conteúdo omitido e quebras de linha", async () => {
    const biography = "Primeiro parágrafo fictício.\n\nSegundo parágrafo fictício.";
    await write("patch", "/profile").send({
      displayName: "Nome fictício", biography, publicEmail: "contato@example.test",
      publicPhone: "+55 (00) 3000-0000", whatsapp: "(00) 90000-0000", availability: "LIMITED",
    }).expect(200);
    await write("patch", "/profile").send({ publicPhone: null, availabilityMessage: "Mensagem editorial fictícia." }).expect(200);
    const response = await api.get(publicApi + "/profile").expect(200);
    expect(response.body.data).toEqual({
      displayName: "Nome fictício", professionalTitle: null, shortBio: null, biography, location: null,
      publicEmail: "contato@example.test", publicPhone: null, whatsapp: "(00) 90000-0000",
      availability: "LIMITED", availabilityMessage: "Mensagem editorial fictícia.",
    });
    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toContain(credentials.email);
    expect(serialized).not.toContain(admin.id);
    expect(serialized).not.toContain(credentials.password);
  });

  it("permite primeiras atualizações simultâneas sem duplicar o perfil ou perder campos disjuntos", async () => {
    const results = await Promise.all([
      write("patch", "/profile").send({ displayName: "Perfil fictício" }),
      write("patch", "/profile").send({ professionalTitle: "Título fictício" }),
    ]);
    expect(results.map((response) => response.status)).toEqual([200, 200]);
    expect(await fixture.prisma.professionalProfile.findUniqueOrThrow({ where: { id: "portfolio" } })).toMatchObject({
      displayName: "Perfil fictício", professionalTitle: "Título fictício",
    });
    expect(await fixture.prisma.professionalProfile.count()).toBe(1);
  });

  it("garante o singleton no SQLite mesmo ao escrever por fora da API", async () => {
    await initializeInstitutionalContent(fixture.prisma);
    await expect(fixture.prisma.professionalProfile.create({ data: { id: "outro" } })).rejects.toThrow(/constraint/i);
    await expect(fixture.prisma.siteSettings.create({ data: { id: "outro" } })).rejects.toThrow(/constraint/i);
    await expect(fixture.prisma.siteSettings.create({ data: { id: "portfolio" } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("inicializa o conteúdo de forma idempotente e preserva valores, timestamps e coleções", async () => {
    await initializeInstitutionalContent(fixture.prisma);
    await write("patch", "/profile").send({ shortBio: "Apresentação fictícia" }).expect(200);
    await write("patch", "/site").send({ seoTitle: "Título fictício" }).expect(200);
    const before = [await fixture.prisma.professionalProfile.findMany(), await fixture.prisma.siteSettings.findMany()];
    await initializeInstitutionalContent(fixture.prisma);
    await initializeInstitutionalContent(fixture.prisma);
    expect([await fixture.prisma.professionalProfile.findMany(), await fixture.prisma.siteSettings.findMany()]).toEqual(before);
    expect(await fixture.prisma.socialLink.count()).toBe(0);
    expect(await fixture.prisma.service.count()).toBe(0);
  });

  it.each([
    {}, { id: "outro" }, { createdAt: "2026-12-13" }, { adminEmail: "outro@example.test" },
    { publicEmail: "inválido" }, { publicPhone: "telefone" }, { whatsapp: "+55 (00) x000" },
    { availability: null }, { availability: "UNKNOWN" }, { biography: "<script>texto</script>" },
  ])("rejeita perfil vazio, protegido ou inválido", async (input) => {
    expectCode(await write("patch", "/profile").send(input).expect(400), "VALIDATION_ERROR");
    expect(await fixture.prisma.professionalProfile.count()).toBe(0);
  });

  it("atualiza o site parcialmente e revalida cache após uma alteração", async () => {
    const partial = { siteName: "Site fictício", heroTitle: "Página fictícia", seoDescription: "x".repeat(380) };
    await write("patch", "/site").send(partial).expect(200);
    const first = await api.get(publicApi + "/site").expect(200);
    const tag = first.headers.etag as string;
    await api.get(publicApi + "/site").set("If-None-Match", tag).expect(304);

    const updated = await write("patch", "/site").send({ heroTitle: null, contactDescription: "Olá.\n\nEntre em contato." }).expect(200);
    expect(updated.body.data).toMatchObject({ ...partial, heroTitle: null, contactDescription: "Olá.\n\nEntre em contato." });
    expect(updated.body.data).not.toHaveProperty("id");
    expect(updated.body.data).not.toHaveProperty("updatedAt");
    const fresh = await api.get(publicApi + "/site").set("If-None-Match", tag).expect(200);
    expect(fresh.body.data).toEqual({ ...updated.body.data, services: [], socialLinks: [] });
  });

  it.each([
    {}, { css: "body {}" }, { heroTitle: "<svg>texto</svg>" }, { footerText: "<!-- comentário -->" },
    { seoTitle: "x".repeat(181) }, { siteName: 42 }, { storagePath: "C:/privado" },
  ])("rejeita configuração de site inválida ou fora do contrato", async (input) => {
    expectCode(await write("patch", "/site").send(input).expect(400), "VALIDATION_ERROR");
    expect(await fixture.prisma.siteSettings.count()).toBe(0);
  });
});

describe("Serviços e redes sociais", () => {
  it("cria, consulta, publica, oculta e exclui um link com plataforma extensível", async () => {
    const created = (await write("post", "/social-links").send({ ...social, platform: " Rede-Nova " }).expect(201)).body.data;
    expect(created).toMatchObject({ platform: "rede-nova", isVisible: false, sortOrder: 0 });
    expect((await readAdmin("/social-links").expect(200)).body.data).toEqual([created]);
    expect((await api.get(publicApi + "/site").expect(200)).body.data.socialLinks).toEqual([]);

    const changes = { platform: "linkedin", label: "Rede fictícia", url: "https://example.test/novo", isVisible: true };
    const updated = (await write("patch", "/social-links/" + created.id).send(changes).expect(200)).body.data;
    expect((await readAdmin("/social-links/" + created.id).expect(200)).body.data).toEqual(updated);
    expect((await api.get(publicApi + "/site").expect(200)).body.data.socialLinks).toEqual([{
      id: created.id, platform: changes.platform, label: changes.label, url: changes.url,
    }]);

    await write("patch", "/social-links/" + created.id).send({ isVisible: false }).expect(200);
    expect((await api.get(publicApi + "/site").expect(200)).body.data.socialLinks).toEqual([]);
    await write("delete", "/social-links/" + created.id).expect(204);
    expectCode(await readAdmin("/social-links/" + created.id).expect(404), "SOCIAL_LINK_NOT_FOUND");
  });

  it.each([
    "javascript:alert(1)", "data:text/html,teste", "file:///arquivo", "http://example.test",
    "https://user:password@example.test", "https://@example.test", "https:///example.test",
    "https://exa mple.test", "https://example.test\\arquivo", "https://",
  ])("rejeita URL social com protocolo ou sintaxe incompatível", async (url) => {
    expectCode(await write("post", "/social-links").send({ ...social, url }).expect(400), "VALIDATION_ERROR");
  });

  it("cria, consulta, edita e exclui serviços com controle explícito de publicação", async () => {
    const created = (await write("post", "/services").send(service).expect(201)).body.data;
    expect(created).toMatchObject({ ...service, isVisible: false });
    expect((await readAdmin("/services").expect(200)).body.data).toEqual([created]);
    expect((await api.get(publicApi + "/site").expect(200)).body.data.services).toEqual([]);
    const changes = { title: "Título fictício", description: null, isVisible: true };
    const updated = (await write("patch", "/services/" + created.id).send(changes).expect(200)).body.data;
    expect((await readAdmin("/services/" + created.id).expect(200)).body.data).toEqual(updated);
    expect((await api.get(publicApi + "/site").expect(200)).body.data.services).toEqual([{
      id: created.id, title: changes.title, description: null,
    }]);
    await write("patch", "/services/" + created.id).send({ isVisible: false }).expect(200);
    expect((await api.get(publicApi + "/site").expect(200)).body.data.services).toEqual([]);
    await write("delete", "/services/" + created.id).expect(204);
    expectCode(await readAdmin("/services/" + created.id).expect(404), "SERVICE_NOT_FOUND");
  });

  it("rejeita campos adicionais e edição vazia ou com markup em coleções", async () => {
    await write("post", "/social-links").send({ ...social, id: "manual" }).expect(400);
    await write("post", "/services").send({ ...service, createdAt: "2026-12-13" }).expect(400);
    await write("post", "/services").send({ ...service, isVisible: "true" }).expect(400);
    const created = (await write("post", "/services").send(service).expect(201)).body.data;
    await write("patch", "/services/" + created.id).send({}).expect(400);
    await write("patch", "/services/" + created.id).send({ description: "<p>HTML</p>" }).expect(400);
    await write("patch", "/services/" + created.id).send({ title: null }).expect(400);
    const link = (await write("post", "/social-links").send(social).expect(201)).body.data;
    await write("patch", "/social-links/" + link.id).send({}).expect(400);
    await write("patch", "/social-links/" + link.id).send({ url: "data:text/plain,teste" }).expect(400);
  });

  it.each([
    { path: "/social-links", field: "socialLinks", entry: social, code: "SOCIAL_LINK_NOT_FOUND" },
    { path: "/services", field: "services", entry: service, code: "SERVICE_NOT_FOUND" },
  ])("ordena por posição e ID, reordena parcialmente e reverte lote inválido em $path", async ({ path, field, entry, code }) => {
    const first = (await write("post", path).send({ ...entry, isVisible: true, sortOrder: 2 }).expect(201)).body.data;
    const second = (await write("post", path).send({ ...entry, isVisible: true, sortOrder: 2 }).expect(201)).body.data;
    const third = (await write("post", path).send({ ...entry, isVisible: true, sortOrder: 1 }).expect(201)).body.data;
    const initial = [third.id, ...[first.id, second.id].sort()];
    const publicList = async () => (await api.get(publicApi + "/site").expect(200)).body.data[field].map(({ id }: { id: string }) => id);
    expect(await publicList()).toEqual(initial);
    expectCode(await readAdmin(path + "/reorder").expect(404), "NOT_FOUND");
    expectCode(await write("patch", path + "/reorder").send({ items: [
      { id: first.id, sortOrder: 0 }, { id: "ausente", sortOrder: 5 },
    ] }).expect(404), code);
    expect(await publicList()).toEqual(initial);

    await write("patch", path + "/reorder").send({ items: [
      { id: first.id, sortOrder: 0 }, { id: first.id, sortOrder: 3 },
    ] }).expect(400);
    await write("patch", path + "/reorder").send({ items: [{ id: first.id, sortOrder: 0 }] }).expect(204);
    expect(await publicList()).toEqual([first.id, third.id, second.id]);
    expect((await readAdmin(path + "/" + second.id).expect(200)).body.data.sortOrder).toBe(2);
  });
});

describe("Home, autenticação e logs", () => {
  it("compõe a Home usando o mesmo contrato de destaques e preserva variantes da capa", async () => {
    await write("patch", "/profile").send({
      displayName: "Nome fictício", shortBio: "Resumo fictício", biography: "Biografia longa de teste",
      publicEmail: "contato@example.test",
    }).expect(200);
    await write("patch", "/site").send({ heroTitle: "Home fictícia" }).expect(200);
    await write("post", "/services").send({ ...service, isVisible: true }).expect(201);
    await write("post", "/services").send({ title: "Serviço oculto" }).expect(201);
    await write("post", "/social-links").send({ ...social, isVisible: true }).expect(201);
    await write("post", "/social-links").send({ ...social, label: "Link oculto" }).expect(201);
    await fixture.prisma.projectImage.update({
      where: { id: "img-02-render" },
      data: {
        url: "/api/v1/media/img-02-render/large",
        variants: { create: { kind: "LARGE", format: "webp", width: 1600, height: 900,
          sizeBytes: 2400, storageKey: "referencia-privada-de-teste" } },
      },
    });
    const highlights = (await api.get(publicApi + "/projects/featured?limit=1").expect(200)).body.data;
    const { body } = await api.get(publicApi + "/home?limit=1").expect("Cache-Control", "no-cache").expect(200);
    expect(body.data).toMatchObject({
      profile: { displayName: "Nome fictício", shortBio: "Resumo fictício" },
      site: { heroTitle: "Home fictícia" },
      contact: { publicEmail: "contato@example.test", publicPhone: null, whatsapp: null },
      featuredProjects: highlights,
      services: [expect.objectContaining({ title: service.title })],
      socialLinks: [expect.objectContaining({ label: social.label })],
    });
    expect(body.data.featuredProjects[0]).toMatchObject({
      id: "demo-casa", coverImage: { variants: [{ kind: "large", sizeBytes: 2400 }] },
    });
    expect(body.data.featuredProjects[0]).not.toHaveProperty("images");
    const serialized = JSON.stringify(body);
    for (const secret of ["Biografia longa", "Serviço oculto", "Link oculto", "referencia-privada", credentials.email]) {
      expect(serialized).not.toContain(secret);
    }

    const projects = (await api.get(publicApi + "/home").expect(200)).body.data.featuredProjects;
    expect(projects.map(({ id }: { id: string }) => id)).toEqual(["demo-casa", "demo-estudio"]);
  });

  it("a Home responde com conteúdo incompleto e sem projetos publicados", async () => {
    await fixture.prisma.project.updateMany({ where: { status: "PUBLISHED" }, data: { status: "DRAFT" } });
    const { body } = await api.get(publicApi + "/home").expect(200);
    expect(body.data).toMatchObject({
      profile: { displayName: null, availability: "UNSPECIFIED" },
      site: { heroTitle: null, seoTitle: null }, contact: { publicEmail: null },
      featuredProjects: [], services: [], socialLinks: [],
    });
    for (const query of ["limit=25", "limit=0", "limit=1&limit=2", "status=DRAFT"]) {
      expectCode(await api.get(publicApi + "/home?" + query).expect(400), "VALIDATION_ERROR");
    }
  });

  it("exige sessão válida em todas as famílias administrativas e rejeita sessão expirada e revogada", async () => {
    for (const path of ["/profile", "/site", "/social-links", "/services"]) {
      expectCode(await api.get(adminApi + path).expect("Cache-Control", "no-store").expect(401), "AUTHENTICATION_REQUIRED");
    }
    const hash = createHash("sha256").update(cookie.split("=")[1] ?? "").digest("hex");
    const where = { tokenHash: hash };
    const session = await fixture.prisma.session.findUniqueOrThrow({ where });
    await fixture.prisma.session.update({ where, data: { expiresAt: new Date(0) } });
    await readAdmin("/profile").expect(401);
    await fixture.prisma.session.update({ where, data: { expiresAt: session.expiresAt } });
    await api.post(publicApi + "/auth/logout").set("Cookie", cookie).set("Origin", origin).expect(200);
    await readAdmin("/site").expect(401);
  });

  it("reusa CSRF, Content-Type e validação de IDs nas escritas administrativas", async () => {
    const denied = await api.patch(adminApi + "/profile").set("Cookie", cookie).send({ displayName: "Teste" }).expect(403);
    expectCode(denied, "UNTRUSTED_ORIGIN");
    const wrongOrigin = await api.post(adminApi + "/services").set("Cookie", cookie)
      .set("Origin", "https://outro.example.test").send(service).expect(403);
    expectCode(wrongOrigin, "UNTRUSTED_ORIGIN");
    await write("patch", "/site").type("form").send({ siteName: "Teste" }).expect(415);
    await write("patch", "/social-links/id%20inválido").send({ isVisible: true }).expect(400);
    expectCode(await write("delete", "/services/ausente").expect(404), "SERVICE_NOT_FOUND");
    expect(await fixture.prisma.professionalProfile.count()).toBe(0);
    expect(await fixture.prisma.service.count()).toBe(0);
  });

  it("registra eventos administrativos sem registrar biografia ou contato", async () => {
    const records: string[] = [];
    const logged = makeApi(pino({ base: null }, { write: (line: string) => { records.push(line); } }));
    const output = await logged.patch(adminApi + "/profile").set("Cookie", cookie).set("Origin", origin)
      .send({ biography: "Trecho reservado aos dados do perfil", publicEmail: "privacidade@example.test" }).expect(200);
    expect(records.map((line) => JSON.parse(line))).toContainEqual(expect.objectContaining({
      event: "admin.profile.update", adminId: admin.id, outcome: "success",
      req: expect.objectContaining({ id: output.headers["x-request-id"] }),
    }));
    expect(records.join("")).not.toMatch(/Trecho reservado|privacidade@example\.test|portfolio_session=/);
  });
});
