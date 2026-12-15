import { z } from "zod";
import { ProjectStatus } from "../generated/prisma/enums.js";
import { projectsQuerySchema, slugSchema } from "./portfolio.schema.js";

export const resourceId = z.string().max(128).regex(/^[a-zA-Z0-9_-]+$/);
export const sortOrder = z.number().int().min(0).max(2_147_483_647);
const contentText = (maximum: number) => z.string().trim().min(1).max(maximum);

export const projectTitleSchema = contentText(180);
export const reservedProjectSlug = "featured";
export const projectSlugSchema = slugSchema.refine((slug) => slug !== reservedProjectSlug);
export const resourceParamsSchema = z.strictObject({ id: resourceId });
export const adminProjectsQuerySchema = projectsQuerySchema.extend({ status: z.enum(ProjectStatus).optional() });

const projectFieldsSchema = z.strictObject({
  title: projectTitleSchema,
  slug: projectSlugSchema.optional(),
  summary: contentText(500).nullable().optional(),
  description: contentText(16_000).nullable().optional(),
  year: z.number().int().min(1).max(9999).nullable().optional(),
  location: contentText(200).nullable().optional(),
  categoryId: resourceId,
  featured: z.boolean().optional(),
  sortOrder: sortOrder.optional(),
});

export const createProjectSchema = projectFieldsSchema.extend({ clientId: z.uuidv4().toLowerCase().optional() });
export const updateProjectSchema = projectFieldsSchema.partial().refine((fields) => Object.keys(fields).length > 0);

export const createCategorySchema = z.strictObject({
  name: contentText(120),
  slug: slugSchema.optional(),
  description: contentText(2000).nullable().optional(),
  sortOrder: sortOrder.optional(),
});

export const updateCategorySchema = createCategorySchema.partial().refine((fields) => Object.keys(fields).length > 0);

export const reorderSchema = z.strictObject({
  items: z.array(z.strictObject({ id: resourceId, sortOrder })).min(1).max(100)
    .refine((items) => new Set(items.map(({ id }) => id)).size === items.length),
});

export const emptyBodySchema = z.strictObject({}).optional();

export type AdminProjectsQuery = z.output<typeof adminProjectsQuerySchema>;
export type CreateProjectInput = z.output<typeof createProjectSchema>;
export type UpdateProjectInput = z.output<typeof updateProjectSchema>;
export type CreateCategoryInput = z.output<typeof createCategorySchema>;
export type UpdateCategoryInput = z.output<typeof updateCategorySchema>;
export type ReorderItems = z.output<typeof reorderSchema>["items"];
