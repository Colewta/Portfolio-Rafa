import { z } from 'zod'
import { canonicalSocialUrl, plainText, priorityLimit } from './contract'
import type { Collection, CollectionItem, WriteFields } from './contract'

export const platforms: Record<string, string> = {
  instagram: 'Instagram', linkedin: 'LinkedIn', behance: 'Behance', pinterest: 'Pinterest',
  whatsapp: 'WhatsApp', website: 'Website', other: 'Outra plataforma',
}

export function platformName(value: string) {
  return Object.hasOwn(platforms, value) ? platforms[value] : value
}

export const collections = {
  services: { title: 'Serviços', singular: 'serviço', create: 'Novo serviço', description: 'Gerencie as áreas de atuação disponíveis no portfólio.' },
  'social-links': { title: 'Redes sociais', singular: 'link', create: 'Novo link', description: 'Organize os canais e links profissionais do portfólio.' },
}

export function itemName(item: CollectionItem) {
  return 'title' in item ? item.title : item.label
}

export function collectionSchema(resource: Collection) {
  const social = resource === 'social-links'
  return z.object({
    name: plainText(social ? 100 : 140).refine(Boolean, social ? 'Informe o rótulo do link.' : 'Informe o título do serviço.'),
    description: plainText(4000),
    platform: z.string().trim().toLowerCase().max(48, 'Use até 48 caracteres.').refine(
      (value) => !social || /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value),
      'Informe um identificador de plataforma com letras minúsculas, números ou hífens.',
    ),
    url: z.string().trim().refine(
      (value) => !social || Boolean(canonicalSocialUrl(value)), 'Informe uma URL HTTPS válida e sem credenciais.',
    ),
    isVisible: z.boolean(),
    priority: z.string().trim().refine(
      (value) => /^\d+$/.test(value) && Number(value) <= priorityLimit,
      'Informe uma prioridade inteira entre 0 e 2.147.483.647.',
    ),
  })
}

export type ItemFields = z.infer<ReturnType<typeof collectionSchema>>

export function itemFields(item?: CollectionItem): ItemFields {
  return {
    name: item ? itemName(item) : '',
    description: item && 'title' in item ? item.description ?? '' : '',
    platform: item && 'platform' in item ? item.platform : '',
    url: item && 'url' in item ? item.url : '',
    isVisible: item?.isVisible ?? false,
    priority: String(item?.sortOrder ?? 0),
  }
}

export function collectionPayload(resource: Collection, values: ItemFields, initial?: CollectionItem) {
  const common = { isVisible: values.isVisible, sortOrder: Number(values.priority) }
  const payload: WriteFields = resource === 'services'
    ? { title: values.name, description: values.description || null, ...common }
    : { label: values.name, platform: values.platform, url: canonicalSocialUrl(values.url) ?? values.url, ...common }

  if (!initial) return payload
  const record: Record<string, unknown> = initial
  return Object.fromEntries(Object.entries(payload).filter(([key, value]) => record[key] !== value))
}
