import { ProjectStatus, type Prisma, type PrismaClient } from "../generated/prisma/client.js";
import {
  projectSlugSchema,
  projectTitleSchema,
  reservedProjectSlug,
  type AdminProjectsQuery,
  type CreateProjectInput,
  type ReorderItems,
  type UpdateProjectInput,
} from "../schemas/admin-content.schema.js";
import type { ApiPage } from "../types/http.js";
import { AppError } from "../utils/app-error.js";
import { adminWrite, createWithSlug, prismaErrorCode } from "./admin-content-write.js";
import { adminImage, adminImageFields } from "./media-view.js";
import { galleryOrder, projectFields, projectFilters, projectOrder } from "./project-query.js";

const projectNotFound = new AppError(404, "PROJECT_NOT_FOUND", "Projeto não encontrado.");
const categoryNotFound = new AppError(404, "CATEGORY_NOT_FOUND", "Categoria não encontrada.");
const createConflict = new AppError(409, "PROJECT_CREATE_ID_CONFLICT", "Este pedido de criação já possui um projeto.");
const slugConflict = new AppError(409, "PROJECT_SLUG_CONFLICT", "Já existe um projeto com esse slug.");
const statusConflict = new AppError(409, "INVALID_PROJECT_STATUS_TRANSITION", "A transição de status não é permitida.");
const deleteConflict = new AppError(409, "PROJECT_DELETE_NOT_ALLOWED", "Apenas rascunhos sem imagens podem ser excluídos.");

const adminFields = {
  ...projectFields,
  status: true,
  sortOrder: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { images: true } },
} satisfies Prisma.ProjectSelect;

const previewFields = {
  ...adminFields,
  images: { where: { isCover: true }, orderBy: galleryOrder, take: 1, select: adminImageFields },
} satisfies Prisma.ProjectSelect;

const detailFields = {
  ...adminFields,
  description: true,
  images: { orderBy: galleryOrder, select: adminImageFields },
} satisfies Prisma.ProjectSelect;

function preview({ images, _count, ...project }: Prisma.ProjectGetPayload<{ select: typeof previewFields }>) {
  return { ...project, coverImage: images[0] ? adminImage(images[0]) : null, imageCount: _count.images };
}

function detail({ images, _count, ...project }: Prisma.ProjectGetPayload<{ select: typeof detailFields }>) {
  const gallery = images.map(adminImage);
  return { ...project, coverImage: gallery.find((image) => image.isCover) ?? null, imageCount: _count.images, images: gallery };
}

export async function listAdminProjects(
  prisma: PrismaClient,
  query: AdminProjectsQuery,
): Promise<ApiPage<ReturnType<typeof preview>>> {
  const { page, limit, sort, status } = query;
  const where = { ...projectFilters(query), status };
  const [projects, total] = await prisma.$transaction([
    prisma.project.findMany({
      where, orderBy: projectOrder[sort], skip: (page - 1) * limit, take: limit, select: previewFields,
    }),
    prisma.project.count({ where }),
  ]);

  return { data: projects.map(preview), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getAdminProject(prisma: Pick<PrismaClient, "project">, id: string) {
  const project = await prisma.project.findUnique({ where: { id }, select: detailFields });
  if (!project) throw projectNotFound;
  return detail(project);
}

function editFields({ title, slug, summary, description, year, location, categoryId, featured, sortOrder }: UpdateProjectInput) {
  return { title, slug, summary, description, year, location, categoryId, featured, sortOrder };
}

export async function createAdminProject(prisma: PrismaClient, input: CreateProjectInput) {
  return adminWrite(() => createWithSlug(input.title, input.slug, async (slug) => {
    try {
      const project = await prisma.project.create({
        data: { ...editFields(input), id: input.clientId, title: input.title, categoryId: input.categoryId, slug, status: ProjectStatus.DRAFT },
        select: detailFields,
      });
      return detail(project);
    } catch (error) {
      // A colisão do identificador não pode iniciar o loop de geração de um novo slug.
      if (input.clientId && prismaErrorCode(error) === "P2002" &&
        await prisma.project.findUnique({ where: { id: input.clientId }, select: { id: true } })) {
        throw createConflict;
      }
      throw error;
    }
  }, reservedProjectSlug), { P2002: slugConflict, P2003: categoryNotFound });
}

export async function updateAdminProject(prisma: PrismaClient, id: string, input: UpdateProjectInput) {
  return adminWrite(() => prisma.$transaction(async (transaction) => {
    if (input.slug !== undefined) {
      const current = await transaction.project.findUnique({ where: { id }, select: { slug: true, status: true } });
      if (!current) throw projectNotFound;
      if (current.slug !== input.slug && current.status !== ProjectStatus.DRAFT) {
        throw new AppError(409, "PROJECT_SLUG_LOCKED", "Retorne o projeto a rascunho para alterar seu slug.");
      }
    }

    const updated = await transaction.project.update({ where: { id }, data: editFields(input), select: detailFields });
    return detail(updated);
  }), { P2025: projectNotFound, P2002: slugConflict, P2003: categoryNotFound });
}

export async function deleteAdminProject(prisma: PrismaClient, id: string) {
  await adminWrite(() => prisma.$transaction(async (transaction) => {
    const deleted = await transaction.project.deleteMany({
      where: { id, status: ProjectStatus.DRAFT, images: { none: {} } },
    });
    if (deleted.count === 1) return;

    const existing = await transaction.project.findUnique({ where: { id }, select: { id: true } });
    throw existing ? deleteConflict : projectNotFound;
  }));
}

type ProjectTransition = "publish" | "unpublish" | "archive";

const transitions: Record<ProjectTransition, { from: ProjectStatus[]; to: ProjectStatus }> = {
  publish: { from: [ProjectStatus.DRAFT], to: ProjectStatus.PUBLISHED },
  unpublish: { from: [ProjectStatus.PUBLISHED, ProjectStatus.ARCHIVED], to: ProjectStatus.DRAFT },
  archive: { from: [ProjectStatus.PUBLISHED], to: ProjectStatus.ARCHIVED },
};

export async function transitionProject(prisma: PrismaClient, id: string, action: ProjectTransition) {
  const { from, to } = transitions[action];

  return adminWrite(() => prisma.$transaction(async (transaction) => {
    const current = await transaction.project.findUnique({
      where: { id }, select: { title: true, slug: true, status: true, categoryId: true },
    });
    if (!current) throw projectNotFound;
    if (current.status === to) return getAdminProject(transaction, id);
    if (!from.includes(current.status)) throw statusConflict;

    let publishedAt: Date | null | undefined;
    if (to === ProjectStatus.PUBLISHED) {
      if (!projectTitleSchema.safeParse(current.title).success || !projectSlugSchema.safeParse(current.slug).success) {
        throw new AppError(400, "VALIDATION_ERROR", "Informe um título e slug válidos antes de publicar.");
      }
      const category = await transaction.category.findUnique({ where: { id: current.categoryId }, select: { id: true } });
      if (!category) throw categoryNotFound;
      publishedAt = new Date();
    }
    if (to === ProjectStatus.DRAFT) publishedAt = null;

    const updated = await transaction.project.update({
      where: { id, status: current.status },
      data: { status: to, publishedAt },
      select: detailFields,
    });
    return detail(updated);
  }), { P2025: statusConflict });
}

export async function reorderAdminProjects(prisma: PrismaClient, items: ReorderItems) {
  await adminWrite(() => prisma.$transaction(items.map(({ id, sortOrder }) =>
    prisma.project.update({ where: { id }, data: { sortOrder }, select: { id: true } }),
  )), { P2025: projectNotFound });
}
