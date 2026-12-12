import type { Prisma } from "../../src/generated/prisma/client.js";
import { createTestDatabase } from "./database.js";

const categories: Prisma.CategoryCreateManyInput[] = [
  { id: "cat-arquitetura", slug: "arquitetura", name: "Arquitetura", description: "Projetos fictícios de arquitetura.", sortOrder: 1 },
  { id: "cat-interiores", slug: "interiores", name: "Interiores", sortOrder: 2 },
  { id: "cat-urbanismo", slug: "urbanismo", name: "Urbanismo", sortOrder: 3 },
];

const projects: Prisma.ProjectCreateManyInput[] = [
  {
    id: "demo-casa", slug: "casa-patio", title: "Casa Pátio (fictício)",
    summary: "Estudo fictício com jardim interno.", description: "Projeto fictício para testar a API.",
    year: 2024, location: "Local fictício", categoryId: "cat-arquitetura",
    status: "PUBLISHED", featured: true, sortOrder: 1, publishedAt: new Date("2024-06-01T00:00:00Z"),
  },
  {
    id: "demo-estudio", slug: "vila-jardim", title: "Vila Jardim (fictício)",
    year: 2023, categoryId: "cat-interiores", status: "PUBLISHED", featured: true, sortOrder: 1,
  },
  {
    id: "demo-pavilhao", slug: "pavilhao-luz", title: "Pavilhão Luz (fictício)",
    year: 2025, categoryId: "cat-arquitetura", status: "PUBLISHED",
    sortOrder: 3, publishedAt: new Date("2025-03-01T00:00:00Z"),
  },
  {
    id: "demo-rascunho", slug: "casa-rascunho", title: "Casa em rascunho (fictício)",
    summary: "Estudo fictício com jardim interno.", year: 2024,
    categoryId: "cat-arquitetura", status: "DRAFT", featured: true,
  },
  {
    id: "demo-arquivado", slug: "praca-arquivada", title: "Praça arquivada (fictício)",
    summary: "Estudo fictício com jardim interno.", year: 2024,
    categoryId: "cat-urbanismo", status: "ARCHIVED", featured: true,
  },
];

const images: Prisma.ProjectImageCreateManyInput[] = [
  {
    id: "img-03-foto", projectId: "demo-casa", url: "/demonstracao/casa-foto.jpg",
    alt: "Referência fictícia de uma fotografia do pátio", type: "PHOTOGRAPH", sortOrder: 2, isCover: true,
  },
  {
    id: "img-02-render", projectId: "demo-casa", url: "/demonstracao/casa-render.webp",
    alt: "Render fictício do pátio interno", caption: "Vista do jardim.",
    type: "RENDER", width: 1600, height: 900, sortOrder: 2, isCover: true,
  },
  {
    id: "img-01-planta", projectId: "demo-casa", url: "/demonstracao/casa-planta.webp",
    alt: "Planta baixa fictícia", type: "PLAN", sortOrder: 1,
  },
];

export async function createPortfolioFixture() {
  const fixture = await createTestDatabase();
  const { prisma } = fixture;

  try {
    await prisma.$transaction([
      prisma.category.createMany({ data: categories }),
      prisma.project.createMany({ data: projects }),
      prisma.projectImage.createMany({ data: images }),
    ]);

    return fixture;
  } catch (error) {
    await fixture.dispose();
    throw error;
  }
}
