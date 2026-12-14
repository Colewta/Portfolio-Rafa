import { z } from 'zod'

export const categorySummarySchema = z.object({ id: z.string(), name: z.string(), slug: z.string() })
const categorySchema = categorySummarySchema.extend({
  description: z.string().nullable(),
  sortOrder: z.number().int(),
  projectCount: z.number().int().nonnegative(),
  publishedProjectCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const categoriesResponse = z.object({ data: z.array(categorySchema) })
export const categoryResponse = z.object({ data: categorySchema })
export type Category = z.infer<typeof categorySummarySchema>
export type AdminCategory = z.infer<typeof categorySchema>

export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const maximumOrder = 2_147_483_647
export const maximumOrderBatch = 100

export function categoryFormSchema(creating: boolean) {
  return z.object({
    name: z.string().trim().min(1, 'Informe o nome da categoria.').max(120, 'Use até 120 caracteres.'),
    slug: z.string().trim().max(120, 'Use até 120 caracteres.').refine(
      (value) => (creating && value === '') || slugPattern.test(value),
      'Use letras minúsculas, números e hífens entre palavras.',
    ),
    description: z.string().trim().max(2000, 'Use até 2.000 caracteres.'),
    priority: z.string().trim().refine(
      (value) => (creating && value === '') || (/^\d+$/.test(value) && Number(value) <= maximumOrder),
      'Informe um inteiro de 0 a 2.147.483.647.',
    ),
  })
}

export type CategoryFields = z.infer<ReturnType<typeof categoryFormSchema>>
export type CategoryInput = { name: string; slug?: string; description?: string | null; sortOrder?: number }

export function categoryFields(category?: AdminCategory): CategoryFields {
  return {
    name: category?.name ?? '',
    slug: category?.slug ?? '',
    description: category?.description ?? '',
    priority: category ? String(category.sortOrder) : '',
  }
}

export function categoryChanges(values: CategoryFields, original: AdminCategory): Partial<CategoryInput> {
  const changes: Partial<CategoryInput> = {}
  if (values.name !== original.name) changes.name = values.name
  if (values.slug !== original.slug) changes.slug = values.slug
  if ((values.description || null) !== original.description) changes.description = values.description || null
  if (Number(values.priority) !== original.sortOrder) changes.sortOrder = Number(values.priority)
  return changes
}
