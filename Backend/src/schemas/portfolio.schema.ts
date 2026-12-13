import { z } from "zod";
import { isSlug } from "../utils/slug.js";

export const slugSchema = z.string().refine(isSlug);

function positiveInteger(maximum: number) {
  return z.string().regex(/^\d+$/).transform(Number)
    .pipe(z.number().int().min(1).max(maximum));
}

export const slugParamsSchema = z.object({ slug: slugSchema });
export const projectsQuerySchema = z.strictObject({
  page: positiveInteger(10_000).default(1),
  limit: positiveInteger(50).default(12),
  category: slugSchema.optional(),
  featured: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
  search: z.string().trim().min(1).max(100).optional(),
  year: positiveInteger(9999).optional(),
  sort: z.enum(["manual", "newest", "oldest", "title"]).default("manual"),
});

export const categoryProjectsQuerySchema = projectsQuerySchema.omit({ category: true });
export const featuredQuerySchema = z.strictObject({ limit: positiveInteger(24).default(6) });

export type ProjectsQuery = z.output<typeof projectsQuerySchema>;
