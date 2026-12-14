import { ProjectStatus, type Prisma, type PrismaClient } from "../generated/prisma/client.js";
import type { ProjectsQuery } from "../schemas/portfolio.schema.js";
import type { ApiPage } from "../types/http.js";
import { AppError } from "../utils/app-error.js";
import { imageFields, publicImage } from "./media-view.js";
import { galleryOrder, manualOrder, previewFields, projectFields, projectFilters, projectOrder } from "./project-query.js";

export const publishedProject = { status: ProjectStatus.PUBLISHED } satisfies Prisma.ProjectWhereInput;

function projectPreview({ images, ...project }: Prisma.ProjectGetPayload<{ select: typeof previewFields }>) {
  return { ...project, coverImage: images[0] ? publicImage(images[0]) : null };
}

function findProjectPreviews(
  prisma: Pick<PrismaClient, "project">,
  where: Prisma.ProjectWhereInput,
  orderBy: Prisma.ProjectOrderByWithRelationInput[],
  take: number,
  skip = 0,
) {
  return prisma.project.findMany({ where, orderBy, take, skip, select: previewFields });
}

export async function listProjects(
  prisma: PrismaClient,
  query: ProjectsQuery,
): Promise<ApiPage<ReturnType<typeof projectPreview>>> {
  const { limit, page, sort } = query;
  const where = { ...projectFilters(query), ...publishedProject };

  const [projects, total] = await prisma.$transaction([
    findProjectPreviews(prisma, where, projectOrder[sort], limit, (page - 1) * limit),
    prisma.project.count({ where }),
  ]);

  return {
    data: projects.map(projectPreview),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function listFeaturedProjects(prisma: Pick<PrismaClient, "project">, limit: number) {
  const projects = await findProjectPreviews(prisma, { ...publishedProject, featured: true }, manualOrder, limit);
  return projects.map(projectPreview);
}

export async function getProject(prisma: PrismaClient, slug: string) {
  const result = await prisma.project.findUnique({
    where: { slug, ...publishedProject },
    select: {
      ...projectFields,
      description: true,
      publishedAt: true,
      images: { orderBy: galleryOrder, select: { ...imageFields, isCover: true } },
    },
  });

  if (!result) {
    throw new AppError(404, "PROJECT_NOT_FOUND", "Projeto não encontrado.");
  }

  const { images, ...project } = result;
  const coverIndex = images.findIndex((image) => image.isCover);
  const gallery = images.map((image) => publicImage(image));

  return { ...project, coverImage: gallery[coverIndex] ?? null, images: gallery };
}
