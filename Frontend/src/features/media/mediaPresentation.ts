import { apiResourceUrl } from '../../services/api/client'
import { projectMediaUrl } from '../projects/projects.api'
import type { GalleryImage, Variant } from './mediaContract'

const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const sizes: Record<Variant, string> = { thumbnail: 'Miniatura', medium: 'Média', large: 'Grande' }

export const variantLabels = sizes

export function formatBytes(bytes: number | null) {
  if (bytes === null) return '—'
  if (bytes >= 1024 * 1024) return numberFormat.format(bytes / (1024 * 1024)) + ' MiB'
  if (bytes >= 1024) return numberFormat.format(bytes / 1024) + ' KiB'
  return numberFormat.format(bytes) + ' bytes'
}

export function formatDimensions(width: number | null, height: number | null) {
  return width && height ? width + ' × ' + height + ' px' : '—'
}

export function displayName(image: GalleryImage) {
  return image.caption || image.alt || 'Imagem do projeto'
}

const privateVariant = /^\/api\/v1\/admin\/media\/[a-zA-Z0-9_-]+\/(?:thumbnail|medium|large)$/
const privateOriginal = /^\/api\/v1\/admin\/media\/[a-zA-Z0-9_-]+\/original$/

export function previewSource(image: GalleryImage, size: Variant) {
  if (image.variants?.length) {
    const preference: Variant[] = [size, 'medium', 'thumbnail', 'large']
    for (const kind of preference) {
      const variant = image.variants.find((variant) => variant.kind === kind && privateVariant.test(variant.url))
      if (variant) return apiResourceUrl(variant.url)
    }
    return undefined
  }
  if (privateVariant.test(image.url)) return apiResourceUrl(image.url)

  const url = URL.parse(image.url, 'https://portfolio.invalid')
  if (!url || url.pathname.startsWith('/api/')) return undefined
  return projectMediaUrl(image.url)
}

export function originalSource(image: GalleryImage) {
  const path = image.original?.url
  return path && privateOriginal.test(path) ? apiResourceUrl(path) : undefined
}
