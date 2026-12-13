import type { Prisma } from "../generated/prisma/client.js";
import type { ProjectsQuery } from "../schemas/portfolio.schema.js";

const categoryFields = { id: true, name: true, slug: true } satisfies Prisma.CategorySelect;
export const imageFields = {
  id: true,
  url: true,
  alt: true,
  caption: true,
  type: true,
  width: true,
  height: true,
} satisfies Prisma.ProjectImageSelect;

export const galleryOrder: Prisma.ProjectImageOrderByWithRelationInput[] = [{ sortOrder: "asc" }, { id: "asc" }];
export const projectFields = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  year: true,
  location: true,
  featured: true,
  category: { select: categoryFields },
} satisfies Prisma.ProjectSelect;

export const previewFields = {
  ...projectFields,
  images: { where: { isCover: true }, orderBy: galleryOrder, take: 1, select: imageFields },
} satisfies Prisma.ProjectSelect;

export const manualOrder = [{ sortOrder: "asc" }, { slug: "asc" }] satisfies Prisma.ProjectOrderByWithRelationInput[];
export const projectOrder = {
  manual: manualOrder,
  newest: [{ publishedAt: { sort: "desc", nulls: "last" } }, ...manualOrder],
  oldest: [{ publishedAt: { sort: "asc", nulls: "last" } }, ...manualOrder],
  title: [{ title: "asc" }, ...manualOrder],
} satisfies Record<ProjectsQuery["sort"], Prisma.ProjectOrderByWithRelationInput[]>;

export function projectFilters({ category, featured, search, year }: ProjectsQuery): Prisma.ProjectWhereInput {
  return {
    category: category === undefined ? undefined : { slug: category },
    featured,
    year,
    OR: search === undefined ? undefined : [{ title: { contains: search } }, { summary: { contains: search } }],
  };
}
