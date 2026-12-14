import { z } from 'zod'

export const statuses = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const
export const sorts = ['manual', 'newest', 'oldest', 'title'] as const
export const maximumOrder = 2_147_483_647
export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const resourceId = /^[a-zA-Z0-9_-]{1,128}$/

export const statusLabels = { DRAFT: 'Rascunho', PUBLISHED: 'Publicado', ARCHIVED: 'Arquivado' }
export const sortLabels = {
  manual: 'Ordem manual', newest: 'Publicação mais recente', oldest: 'Publicação mais antiga', title: 'Título (A–Z)',
}

const category = z.object({ id: z.string(), name: z.string(), slug: z.string() })
const cover = z.object({
  id: z.string(),
  url: z.string(),
  alt: z.string(),
  variants: z.array(z.object({
    url: z.string(),
    kind: z.enum(['thumbnail', 'medium', 'large']),
    width: z.number(),
    height: z.number(),
  })).optional(),
})
const projectSummary = z.object({
  id: z.string(),
  title: z.string(),
  slug: z.string(),
  summary: z.string().nullable(),
  location: z.string().nullable(),
  year: z.number().nullable(),
  featured: z.boolean(),
  category,
  status: z.enum(statuses),
  sortOrder: z.number(),
  imageCount: z.number(),
  coverImage: cover.nullable(),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const projectsResponse = z.object({
  data: z.array(projectSummary),
  pagination: z.object({ page: z.number(), limit: z.number(), total: z.number(), totalPages: z.number() }),
})
export const projectResponse = z.object({ data: projectSummary.extend({ description: z.string().nullable() }) })
export const categoriesResponse = z.object({ data: z.array(category) })

export type ProjectSummary = z.infer<typeof projectSummary>
export type Project = z.infer<typeof projectResponse>['data']
export type Category = z.infer<typeof category>
export type ProjectStatus = ProjectSummary['status']
export type ProjectSort = typeof sorts[number]
export type ProjectTransition = 'publish' | 'unpublish' | 'archive'
export type ProjectAction = ProjectTransition | 'delete' | 'feature'

export type ProjectInput = {
  title: string
  slug?: string
  categoryId: string
  summary?: string | null
  description?: string | null
  year?: number | null
  location?: string | null
  featured?: boolean
  sortOrder?: number
}

export type ReorderItem = { id: string; sortOrder: number }

export const allowedTransitions: Record<ProjectStatus, readonly ProjectTransition[]> = {
  DRAFT: ['publish'], PUBLISHED: ['unpublish', 'archive'], ARCHIVED: ['unpublish'],
}

export function canDelete(project: ProjectSummary) {
  return project.status === 'DRAFT' && project.imageCount === 0
}
