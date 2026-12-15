import { z } from 'zod'

export const availability = ['UNSPECIFIED', 'AVAILABLE', 'LIMITED', 'UNAVAILABLE'] as const
export const availabilityLabels = {
  UNSPECIFIED: 'Não especificada', AVAILABLE: 'Disponível',
  LIMITED: 'Disponibilidade limitada', UNAVAILABLE: 'Indisponível',
}
const nullableText = z.string().nullable()

export const profileSchema = z.object({
  displayName: nullableText, professionalTitle: nullableText, shortBio: nullableText, biography: nullableText,
  location: nullableText, publicEmail: nullableText, publicPhone: nullableText, whatsapp: nullableText,
  availability: z.enum(availability), availabilityMessage: nullableText,
})
export const siteSchema = z.object({
  siteName: nullableText, siteDescription: nullableText, heroTitle: nullableText, heroSubtitle: nullableText,
  heroEyebrow: nullableText, aboutTitle: nullableText, projectsTitle: nullableText, servicesTitle: nullableText,
  contactTitle: nullableText, contactDescription: nullableText, footerText: nullableText,
  seoTitle: nullableText, seoDescription: nullableText,
})
export type Profile = z.infer<typeof profileSchema>
export type SiteSettings = z.infer<typeof siteSchema>
export type Singleton = 'profile' | 'site'
export type Collection = 'services' | 'social-links'

const collectionMetadata = {
  id: z.string(), isVisible: z.boolean(), sortOrder: z.number().int(), createdAt: z.string(), updatedAt: z.string(),
}
export const serviceSchema = z.object({ ...collectionMetadata, title: z.string(), description: nullableText })
export const socialSchema = z.object({ ...collectionMetadata, platform: z.string(), label: z.string(), url: z.string() })
export type CollectionItem = z.infer<typeof serviceSchema> | z.infer<typeof socialSchema>
export type WriteFields = Record<string, string | null | number | boolean>

export const priorityLimit = 2_147_483_647
export const orderBatchLimit = 100

export function plainText(maximum: number) {
  return z.string().trim().max(maximum, 'Use até ' + maximum.toLocaleString('pt-BR') + ' caracteres.')
    // Keep the API's exact control-character ranges, including its whitespace exceptions.
    // eslint-disable-next-line no-control-regex
    .refine((value) => !/<[!?/a-z]/i.test(value) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value),
      'Use texto simples, sem marcação HTML.')
}

export function canonicalSocialUrl(value: string) {
  const authority = /^https:\/\/([^/?#]+)/i.exec(value)?.[1]
  const url = URL.parse(value)
  // Reject control characters before the URL parser can normalize them.
  // eslint-disable-next-line no-control-regex
  if (!authority || authority.includes('@') || /[\u0000-\u0020\u007f\\]/.test(value) ||
    !url || url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.href.length > 2048) return undefined
  return url.href
}
