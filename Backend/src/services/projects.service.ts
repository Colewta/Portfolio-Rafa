import { ProjectStatus, type Prisma, type PrismaClient } from "../generated/prisma/client.js";
import type { ProjectsQuery } from "../schemas/portfolio.schema.js";
import type { ApiPage } from "../types/http.js";
import { AppError } from "../utils/app-error.js";

export const publishedProject = { status: ProjectStatus.PUBLISHED } satisfies Prisma.ProjectWhereInput;

const categoryFields = { id: true, name: true, slug: true } satisfies Prisma.CategorySelect;
const imageFields = {
  id: true,
  url: true,
  alt: true,
  caption: true,
  type: true,
  width: true,
  height: true,
} satisfies Prisma.ProjectImageSelect;

const galleryOrder: Prisma.ProjectImageOrderByWithRelationInput[] = [{ sortOrder: "asc" }, { id: "asc" }];
const projectFields = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  year: true,
  location: true,
  featured: true,
  category: { select: categoryFields },
} satisfies Prisma.ProjectSelect;

const previewFields = {
  ...projectFields,
  images: { where: { isCover: true }, orderBy: galleryOrder, take: 1, select: imageFields },
} satisfies Prisma.ProjectSelect;

const manualOrder = [{ sortOrder: "asc" }, { slug: "asc" }] satisfies Prisma.ProjectOrderByWithRelationInput[];
const projectOrder = {
  manual: manualOrder,
  newest: [{ publishedAt: { sort: "desc", nulls: "last" } }, ...manualOrder],
  oldest: [{ publishedAt: { sort: "asc", nulls: "last" } }, ...manualOrder],
  title: [{ title: "asc" }, ...manualOrder],
} satisfies Record<ProjectsQuery["sort"], Prisma.ProjectOrderByWithRelationInput[]>;

function projectPreview({ images, ...project }: Prisma.ProjectGetPayload<{ select: typeof previewFields }>) {
  return { ...project, coverImage: images[0] ?? null };
}

function findProjectPreviews(
  prisma: PrismaClient,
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
  const { category, featured, limit, page, search, sort, year } = query;
  const where = {
    ...publishedProject,
    category: category === undefined ? undefined : { slug: category },
    featured,
    year,
    OR: search === undefined ? undefined : [{ title: { contains: search } }, { summary: { contains: search } }],
  } satisfies Prisma.ProjectWhereInput;

  const [projects, total] = await prisma.$transaction([
    findProjectPreviews(prisma, where, projectOrder[sort], limit, (page - 1) * limit),
    prisma.project.count({ where }),
  ]);

  return {
    data: projects.map(projectPreview),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function listFeaturedProjects(prisma: PrismaClient, limit: number) {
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
  const gallery = images.map(({ id, url, alt, caption, type, width, height }) =>
    ({ id, url, alt, caption, type, width, height }),
  );

  return { ...project, coverImage: gallery[coverIndex] ?? null, images: gallery };
}
