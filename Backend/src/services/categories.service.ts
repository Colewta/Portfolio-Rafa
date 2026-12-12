import type { PrismaClient } from "../generated/prisma/client.js";
import type { ProjectsQuery } from "../schemas/portfolio.schema.js";
import { AppError } from "../utils/app-error.js";
import { listProjects, publishedProject } from "./projects.service.js";

export async function listCategories(prisma: PrismaClient) {
  const categories = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      _count: { select: { projects: { where: publishedProject } } },
    },
  });

  return categories.map(({ _count, ...category }) => ({ ...category, projectCount: _count.projects }));
}

export async function listCategoryProjects(
  prisma: PrismaClient,
  slug: string,
  query: Omit<ProjectsQuery, "category">,
) {
  const category = await prisma.category.findUnique({ where: { slug }, select: { slug: true } });
  if (!category) {
    throw new AppError(404, "CATEGORY_NOT_FOUND", "Categoria não encontrada.");
  }

  return listProjects(prisma, { ...query, category: slug });
}
