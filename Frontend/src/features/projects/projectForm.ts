import { z } from 'zod'
import { maximumOrder, resourceId, slugPattern } from './projectContract'
import type { Project, ProjectInput } from './projectContract'

const shortText = (maximum: number) => z.string().trim()
  .max(maximum, 'Use até ' + maximum.toLocaleString('pt-BR') + ' caracteres.')

function boundedNumber(value: string, min: number, max: number) {
  return /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max
}

export function projectFormSchema(creating: boolean, slugEditable: boolean) {
  const slug = shortText(120).refine(
    (value) => value ? slugPattern.test(value) && value !== 'featured' : creating,
    'Informe um slug válido, com letras minúsculas, números e hífens. O slug featured é reservado.',
  )
  return z.object({
    title: shortText(180).min(1, 'Informe o título do projeto.'),
    slug: slugEditable ? slug : z.string(),
    categoryId: z.string().regex(resourceId, 'Selecione uma categoria.'),
    summary: shortText(500),
    description: shortText(16_000),
    location: shortText(200),
    year: z.string().trim().refine(
      (value) => value === '' || boundedNumber(value, 1, 9999), 'Informe um ano entre 1 e 9999.',
    ),
    sortOrder: z.string().trim().refine(
      (value) => boundedNumber(value, 0, maximumOrder), 'Informe uma prioridade inteira entre 0 e 2.147.483.647.',
    ),
    featured: z.boolean(),
  })
}

export type ProjectFormValues = z.infer<ReturnType<typeof projectFormSchema>>

export function projectFormValues(project?: Project): ProjectFormValues {
  return {
    title: project?.title ?? '',
    slug: project?.slug ?? '',
    categoryId: project?.category.id ?? '',
    summary: project?.summary ?? '',
    description: project?.description ?? '',
    location: project?.location ?? '',
    year: project?.year == null ? '' : String(project.year),
    sortOrder: String(project?.sortOrder ?? 0),
    featured: project?.featured ?? false,
  }
}

export function createInput(values: ProjectFormValues): ProjectInput {
  return {
    title: values.title,
    slug: values.slug || undefined,
    categoryId: values.categoryId,
    summary: values.summary || undefined,
    description: values.description || undefined,
    location: values.location || undefined,
    year: values.year ? Number(values.year) : undefined,
    sortOrder: Number(values.sortOrder),
    featured: values.featured,
  }
}

export function updateInput(values: ProjectFormValues, original: ProjectFormValues, slugEditable: boolean) {
  const input: Partial<ProjectInput> = {}
  if (values.title !== original.title.trim()) input.title = values.title
  if (slugEditable && values.slug !== original.slug) input.slug = values.slug
  if (values.categoryId !== original.categoryId) input.categoryId = values.categoryId
  if (values.summary !== original.summary.trim()) input.summary = values.summary || null
  if (values.description !== original.description.trim()) input.description = values.description || null
  if (values.location !== original.location.trim()) input.location = values.location || null
  const year = values.year ? Number(values.year) : null
  if (year !== (original.year ? Number(original.year) : null)) input.year = year
  if (Number(values.sortOrder) !== Number(original.sortOrder)) input.sortOrder = Number(values.sortOrder)
  if (values.featured !== original.featured) input.featured = values.featured
  return input
}
