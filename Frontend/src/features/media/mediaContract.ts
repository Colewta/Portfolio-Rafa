import { z } from 'zod'
import { maximumOrder } from '../projects/projectContract'

export const imageTypes = ['RENDER', 'PHOTOGRAPH', 'PLAN', 'SECTION', 'ELEVATION', 'SKETCH', 'DIAGRAM', 'OTHER'] as const
export type ImageType = typeof imageTypes[number]
export const imageTypeLabels: Record<ImageType, string> = {
  RENDER: 'Render',
  PHOTOGRAPH: 'Fotografia',
  PLAN: 'Planta baixa',
  SECTION: 'Corte',
  ELEVATION: 'Fachada',
  SKETCH: 'Croqui',
  DIAGRAM: 'Diagrama',
  OTHER: 'Outros',
}

export const mediaLimits = {
  fileBytes: 25 * 1024 * 1024,
  batchBytes: 100 * 1024 * 1024,
  batchFiles: 4,
  pixels: 50_000_000,
  dimension: 12_000,
  reorderItems: 100,
  alt: 300,
  caption: 500,
} as const

const variants = ['thumbnail', 'medium', 'large'] as const
const variantSchema = z.object({
  kind: z.enum(variants),
  url: z.string(),
  format: z.literal('webp'),
  width: z.number(),
  height: z.number(),
  sizeBytes: z.number(),
})

export const imageSchema = z.object({
  id: z.string(),
  url: z.string(),
  alt: z.string(),
  caption: z.string().nullable(),
  type: z.enum(imageTypes),
  width: z.number().nullable(),
  height: z.number().nullable(),
  sortOrder: z.number(),
  isCover: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  variants: z.array(variantSchema).optional(),
  original: z.object({
    url: z.string(),
    format: z.enum(['jpeg', 'png', 'webp']),
    sizeBytes: z.number().nullable(),
  }).optional(),
  processingProfile: z.enum(['TECHNICAL', 'VISUAL']).nullable().optional(),
})

export const galleryResponse = z.object({ data: z.array(imageSchema) })
export const imageResponse = z.object({ data: imageSchema })
export type GalleryImage = z.infer<typeof imageSchema>
export type Variant = typeof variants[number]

export const metadataSchema = z.object({
  type: z.enum(imageTypes),
  alt: z.string().trim().min(1, 'Descreva a imagem no texto alternativo.')
    .max(mediaLimits.alt, 'Use até 300 caracteres no texto alternativo.'),
  caption: z.string().trim().max(mediaLimits.caption, 'Use até 500 caracteres na legenda.'),
})

export const imageFormSchema = metadataSchema.extend({
  sortOrder: z.string().trim().refine((value) => /^\d+$/.test(value) && Number(value) <= maximumOrder,
    'Informe um inteiro entre 0 e 2.147.483.647.'),
})

export type MetadataFields = z.infer<typeof metadataSchema>
export type ImageFormFields = z.infer<typeof imageFormSchema>
export type ImageMetadata = Omit<MetadataFields, 'caption'> & { caption: string | null }
export type ImagePatch = Partial<ImageMetadata & { sortOrder: number }>

export function technicalImage(type: ImageType) {
  return type === 'PLAN' || type === 'SECTION' || type === 'ELEVATION' || type === 'DIAGRAM' || type === 'SKETCH'
}
