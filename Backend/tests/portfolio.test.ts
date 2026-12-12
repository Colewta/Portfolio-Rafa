import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/lib/logger.js";
import { createPortfolioFixture } from "./fixtures/portfolio.js";

let fixture: Awaited<ReturnType<typeof createPortfolioFixture>> | undefined;
let api: ReturnType<typeof request>;

beforeAll(async () => {
  fixture = await createPortfolioFixture();
  api = request(createApp({
    frontendOrigins: ["http://localhost:5173"],
    logger: createLogger("silent"),
    checkDatabase: async () => {},
    prisma: fixture.prisma,
  }));
}, 20_000);

afterAll(async () => {
  await fixture?.dispose();
});

describe("GET /api/v1/projects", () => {
  it("lista somente projetos publicados e retorna a representação pública da galeria", async () => {
    const { body } = await api.get("/api/v1/projects").expect(200);

    expect(body.data.map(({ slug }: { slug: string }) => slug)).toEqual([
      "casa-patio", "vila-jardim", "pavilhao-luz",
    ]);
    expect(body.pagination).toEqual({ page: 1, limit: 12, total: 3, totalPages: 1 });
    expect(body.data[0]).toEqual({
      id: "demo-casa",
      title: "Casa Pátio (fictício)",
      slug: "casa-patio",
      summary: "Estudo fictício com jardim interno.",
      year: 2024,
      location: "Local fictício",
      category: { id: "cat-arquitetura", name: "Arquitetura", slug: "arquitetura" },
      coverImage: {
        id: "img-02-render",
        url: "/demonstracao/casa-render.webp",
        alt: "Render fictício do pátio interno",
        caption: "Vista do jardim.",
        type: "RENDER",
        width: 1600,
        height: 900,
      },
      featured: true,
    });
    expect(body.data[1].coverImage).toBeNull();
  });

  it("pagina com desempate determinístico e preserva o total em páginas vazias", async () => {
    const second = await api.get("/api/v1/projects?page=2&limit=1").expect(200);
    expect(second.body.data).toEqual([expect.objectContaining({ slug: "vila-jardim" })]);
    expect(second.body.pagination).toEqual({ page: 2, limit: 1, total: 3, totalPages: 3 });

    const empty = await api.get("/api/v1/projects?page=4&limit=1").expect(200);
    expect(empty.body).toEqual({ data: [], pagination: { page: 4, limit: 1, total: 3, totalPages: 3 } });
  });

  it("combina categoria, ano, destaque e pesquisa no resumo e na contagem", async () => {
    const { body } = await api.get("/api/v1/projects")
      .query({ category: "arquitetura", year: 2024, featured: "true", search: "  JARDIM interno " })
      .expect(200);

    expect(body.data).toEqual([expect.objectContaining({ slug: "casa-patio" })]);
    expect(body.pagination.total).toBe(1);
  });

  it("filtra os projetos pelo slug da categoria", async () => {
    const { body } = await api.get("/api/v1/projects?category=interiores").expect(200);
    expect(body.data).toEqual([expect.objectContaining({ slug: "vila-jardim" })]);
    expect(body.pagination.total).toBe(1);
  });

  it("pesquisa no título e aceita false como filtro de destaque", async () => {
    const { body } = await api.get("/api/v1/projects?search=luz&featured=false").expect(200);
    expect(body.data).toEqual([expect.objectContaining({ slug: "pavilhao-luz" })]);
  });

  it.each([
    ["newest", ["pavilhao-luz", "casa-patio", "vila-jardim"]],
    ["oldest", ["casa-patio", "pavilhao-luz", "vila-jardim"]],
    ["title", ["casa-patio", "pavilhao-luz", "vila-jardim"]],
  ])("ordena por %s", async (sort, slugs) => {
    const { body } = await api.get("/api/v1/projects").query({ sort }).expect(200);
    expect(body.data.map(({ slug }: { slug: string }) => slug)).toEqual(slugs);
  });

  it("aceita os limites máximos de página e quantidade", async () => {
    const { body } = await api.get("/api/v1/projects?page=10000&limit=50").expect(200);
    expect(body).toEqual({ data: [], pagination: { page: 10000, limit: 50, total: 3, totalPages: 1 } });
  });
});

describe("Projetos em destaque e detalhe", () => {
  it("usa a rota estática e retorna o mesmo formato da listagem", async () => {
    const general = await api.get("/api/v1/projects?featured=true").expect(200);
    const highlights = await api.get("/api/v1/projects/featured").expect(200);
    expect(highlights.body).toEqual({ data: general.body.data });
    expect(highlights.body.data.map(({ slug }: { slug: string }) => slug)).toEqual(["casa-patio", "vila-jardim"]);

    const limited = await api.get("/api/v1/projects/featured?limit=1").expect(200);
    expect(limited.body).toEqual({ data: general.body.data.slice(0, 1) });
  });

  it("detalha o projeto com os metadados públicos, galeria ordenada e a mesma capa da listagem", async () => {
    const list = await api.get("/api/v1/projects").expect(200);
    const { body } = await api.get("/api/v1/projects/casa-patio").expect(200);
    const gallery = body.data.images;

    expect(gallery.map(({ id, type }: { id: string; type: string }) => [id, type])).toEqual([
      ["img-01-planta", "PLAN"], ["img-02-render", "RENDER"], ["img-03-foto", "PHOTOGRAPH"],
    ]);
    expect(gallery[0]).toEqual({
      id: "img-01-planta", url: "/demonstracao/casa-planta.webp", alt: "Planta baixa fictícia",
      caption: null, type: "PLAN", width: null, height: null,
    });
    expect(body.data).toEqual({
      ...list.body.data[0],
      description: "Projeto fictício para testar a API.",
      publishedAt: "2024-06-01T00:00:00.000Z",
      images: gallery,
    });
    expect(body.data.coverImage).toEqual(gallery[1]);
  });

  it("retorna capa nula e galeria vazia quando o projeto publicado está sem imagens", async () => {
    const { body } = await api.get("/api/v1/projects/vila-jardim").expect(200);
    expect(body.data).toMatchObject({ coverImage: null, images: [], publishedAt: null });
  });

  it.each(["inexistente", "casa-rascunho", "praca-arquivada"])("retorna 404 para %s", async (slug) => {
    const response = await api.get("/api/v1/projects/" + slug).expect(404);
    expect(response.body).toEqual({
      error: {
        code: "PROJECT_NOT_FOUND", message: "Projeto não encontrado.", requestId: response.headers["x-request-id"],
      },
    });
  });
});

describe("Categorias", () => {
  it("ordena categorias e conta somente projetos publicados", async () => {
    const response = await api.get("/api/v1/categories").expect(200);
    expect(response.body).toEqual({ data: [
      {
        id: "cat-arquitetura", name: "Arquitetura", slug: "arquitetura",
        description: "Projetos fictícios de arquitetura.", projectCount: 2,
      },
      { id: "cat-interiores", name: "Interiores", slug: "interiores", description: null, projectCount: 1 },
      { id: "cat-urbanismo", name: "Urbanismo", slug: "urbanismo", description: null, projectCount: 0 },
    ] });
  });

  it("reutiliza o contrato de listagem da API na rota da categoria", async () => {
    const general = await api.get("/api/v1/projects?category=arquitetura&sort=newest&limit=1").expect(200);
    const scoped = await api.get("/api/v1/categories/arquitetura/projects?sort=newest&limit=1").expect(200);
    expect(scoped.body).toEqual(general.body);
    expect(scoped.body.data).toEqual([expect.objectContaining({ slug: "pavilhao-luz" })]);
  });

  it("retorna lista vazia quando a categoria existe sem projetos publicados", async () => {
    const { body } = await api.get("/api/v1/categories/urbanismo/projects").expect(200);
    expect(body).toEqual({ data: [], pagination: { page: 1, limit: 12, total: 0, totalPages: 0 } });
  });

  it("retorna 404 quando a categoria do caminho não existe", async () => {
    const response = await api.get("/api/v1/categories/inexistente/projects").expect(404);
    expect(response.body).toEqual({
      error: {
        code: "CATEGORY_NOT_FOUND", message: "Categoria não encontrada.", requestId: response.headers["x-request-id"],
      },
    });
  });
});

it.each([
  "/projects?page=0",
  "/projects?page=10001",
  "/projects?limit=51",
  "/projects?limit=1.5",
  "/projects?limit=1&limit=2",
  "/projects?year=10000",
  "/projects?sort=invalid",
  "/projects?featured=1",
  "/projects?status=DRAFT",
  "/projects?category=ARQUITETURA",
  "/projects?search=%20",
  "/projects/featured?limit=25",
  "/projects/slug_invalido",
  "/projects/%ZZ",
  "/categories/urbanismo/projects?category=arquitetura",
])("valida parâmetros de %s sem alterar o formato de erro", async (path) => {
  const response = await api.get("/api/v1" + path).expect(400);
  expect(response.body).toEqual({
    error: {
      code: "VALIDATION_ERROR",
      message: expect.any(String),
      requestId: response.headers["x-request-id"],
    },
  });
});
