import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import type { CreateCategoryInput, ReorderItems, UpdateCategoryInput } from "../schemas/admin-content.schema.js";
import { AppError } from "../utils/app-error.js";
import { adminWrite, createWithSlug } from "./admin-content-write.js";
import { publishedProject } from "./projects.service.js";

const categoryNotFound = new AppError(404, "CATEGORY_NOT_FOUND", "Categoria não encontrada.");
const slugConflict = new AppError(409, "CATEGORY_SLUG_CONFLICT", "Já existe uma categoria com esse slug.");
const categoryInUse = new AppError(409, "CATEGORY_IN_USE", "Categorias com projetos associados não podem ser excluídas.");

const categoryFields = {
  id: true,
  name: true,
  slug: true,
  description: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { projects: true } },
} satisfies Prisma.CategorySelect;

type CategoryRow = Prisma.CategoryGetPayload<{ select: typeof categoryFields }>;

function categoryResult({ _count, ...category }: CategoryRow, publishedProjectCount: number) {
  return { ...category, projectCount: _count.projects, publishedProjectCount };
}

export async function listAdminCategories(prisma: PrismaClient) {
  const published = prisma.project.groupBy({
    by: ["categoryId"], where: publishedProject, _count: { _all: true }, orderBy: { categoryId: "asc" },
  });
  const [categories, publishedCounts] = await prisma.$transaction([
    prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { slug: "asc" }], select: categoryFields }),
    published,
  ]);
  const countById = new Map(publishedCounts.map((item) => [item.categoryId, item._count._all]));
  return categories.map((category) => categoryResult(category, countById.get(category.id) ?? 0));
}

export async function getAdminCategory(prisma: PrismaClient, id: string) {
  const [category, count] = await prisma.$transaction([
    prisma.category.findUnique({ where: { id }, select: categoryFields }),
    prisma.project.count({ where: { categoryId: id, ...publishedProject } }),
  ]);
  if (!category) throw categoryNotFound;
  return categoryResult(category, count);
}

export async function createAdminCategory(prisma: PrismaClient, input: CreateCategoryInput) {
  const { name, description, sortOrder } = input;
  return adminWrite(() => createWithSlug(name, input.slug, async (slug) => {
    const category = await prisma.category.create({
      data: { name, slug, description, sortOrder }, select: categoryFields,
    });
    return categoryResult(category, 0);
  }), { P2002: slugConflict });
}

export async function updateAdminCategory(prisma: PrismaClient, id: string, input: UpdateCategoryInput) {
  const { name, slug, description, sortOrder } = input;
  return adminWrite(() => prisma.$transaction(async (transaction) => {
    const category = await transaction.category.update({
      where: { id }, data: { name, slug, description, sortOrder }, select: categoryFields,
    });
    const count = await transaction.project.count({ where: { categoryId: id, ...publishedProject } });
    return categoryResult(category, count);
  }), { P2002: slugConflict, P2025: categoryNotFound });
}

export async function deleteAdminCategory(prisma: PrismaClient, id: string) {
  await adminWrite(() => prisma.category.delete({ where: { id }, select: { id: true } }),
    { P2025: categoryNotFound, P2003: categoryInUse });
}

export async function reorderAdminCategories(prisma: PrismaClient, items: ReorderItems) {
  await adminWrite(() => prisma.$transaction(items.map(({ id, sortOrder }) =>
    prisma.category.update({ where: { id }, data: { sortOrder }, select: { id: true } }),
  )), { P2025: categoryNotFound });
}
