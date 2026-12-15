import { z } from 'zod'
import { availability, plainText } from './contract'
import type { Profile, SiteSettings, Singleton } from './contract'

type Field = {
  name: keyof Profile | keyof SiteSettings
  label: string
  kind?: 'textarea' | 'email' | 'tel' | 'availability'
  limit?: number
  hint?: string
  rows?: number
  guidance?: string
}
export type Section = { id: string; title: string; note?: string; fields: Field[] }

const profileSections: Section[] = [
  { id: 'identificacao', title: 'Identificação profissional', fields: [
    { name: 'displayName', label: 'Nome de apresentação', limit: 120 },
    { name: 'professionalTitle', label: 'Título profissional', limit: 150 },
    { name: 'location', label: 'Localização profissional', limit: 180 },
  ] },
  { id: 'apresentacao', title: 'Apresentação', fields: [
    { name: 'shortBio', label: 'Apresentação resumida', kind: 'textarea', limit: 500, rows: 3,
      hint: 'Uma síntese do seu trabalho e da sua abordagem.' },
    { name: 'biography', label: 'Biografia completa', kind: 'textarea', limit: 16_000, rows: 7 },
  ] },
  { id: 'contatos', title: 'Contato público',
    note: 'Os canais informados aqui poderão ser exibidos no portfólio.', fields: [
      { name: 'publicEmail', label: 'E-mail profissional', kind: 'email', limit: 254 },
      { name: 'publicPhone', label: 'Telefone', kind: 'tel', limit: 32 },
      { name: 'whatsapp', label: 'WhatsApp', kind: 'tel', limit: 32, hint: 'Inclua o DDI para contatos internacionais.' },
    ] },
  { id: 'disponibilidade', title: 'Disponibilidade profissional', fields: [
    { name: 'availability', label: 'Disponibilidade', kind: 'availability' },
    { name: 'availabilityMessage', label: 'Mensagem complementar', kind: 'textarea', limit: 300, rows: 2 },
  ] },
]

const siteSections: Section[] = [
  { id: 'identidade', title: 'Identidade institucional', fields: [
    { name: 'siteName', label: 'Nome do site', limit: 120 },
    { name: 'siteDescription', label: 'Descrição institucional', limit: 1200, kind: 'textarea', rows: 3 },
  ] },
  { id: 'home', title: 'Página inicial', fields: [
    { name: 'heroEyebrow', label: 'Texto introdutório', limit: 100 },
    { name: 'heroTitle', label: 'Título principal', limit: 180 },
    { name: 'heroSubtitle', label: 'Subtítulo', limit: 500, kind: 'textarea', rows: 3 },
  ] },
  { id: 'secoes', title: 'Seções', fields: [
    { name: 'aboutTitle', label: 'Título da apresentação', limit: 150 },
    { name: 'projectsTitle', label: 'Título da seção de projetos', limit: 150 },
    { name: 'servicesTitle', label: 'Título da seção de serviços', limit: 150 },
  ] },
  { id: 'contato', title: 'Contato e rodapé', fields: [
    { name: 'contactTitle', label: 'Título da chamada para contato', limit: 150 },
    { name: 'contactDescription', label: 'Descrição da chamada para contato', limit: 1200, kind: 'textarea', rows: 3 },
    { name: 'footerText', label: 'Texto do rodapé', limit: 500, kind: 'textarea', rows: 2 },
  ] },
  { id: 'seo', title: 'SEO', fields: [
    { name: 'seoTitle', label: 'Título SEO', limit: 180, guidance: 'Referência editorial de 50 a 60 caracteres.' },
    { name: 'seoDescription', label: 'Descrição SEO', limit: 500, kind: 'textarea', rows: 3,
      guidance: 'Referência editorial de 150 a 160 caracteres.' },
  ] },
]

export const editors = {
  profile: { title: 'Perfil profissional', description: 'Gerencie sua apresentação e seus canais públicos de contato.', sections: profileSections },
  site: { title: 'Conteúdo do site', description: 'Edite os textos institucionais, as chamadas para contato e o SEO.', sections: siteSections },
}

function fieldSchema(field: Field): z.ZodType<string, string> {
  if (field.kind === 'availability') return z.enum(availability)
  if (field.kind === 'email') {
    const email = z.email()
    return z.string().trim().max(254, 'Use até 254 caracteres.').refine(
      (value) => !value || email.safeParse(value).success, 'Informe um e-mail válido.',
    )
  }
  if (field.kind === 'tel') {
    return z.string().trim().max(32, 'Use até 32 caracteres.').refine((value) => {
      if (!value) return true
      const digits = value.replace(/\D/g, '')
      return /^\+?(?:[0-9 .-]|\([0-9]{1,4}\))+$/.test(value) && digits.length >= 8 && digits.length <= 15
    }, 'Informe um número de 8 a 15 dígitos com formatação válida.')
  }
  return plainText(field.limit ?? 120)
}

function editorSchema(resource: Singleton) {
  const fields = editors[resource].sections.flatMap(({ fields }) => fields)
  return z.object(Object.fromEntries(fields.map((field) => [field.name, fieldSchema(field)])))
}

export const editorSchemas = { profile: editorSchema('profile'), site: editorSchema('site') }

export function valuesFor(resource: Singleton, data: Profile | SiteSettings): Record<string, string> {
  const fields = editors[resource].sections.flatMap(({ fields }) => fields)
  return Object.fromEntries(fields.map(({ name }) => [name, (data as Partial<Profile & SiteSettings>)[name] ?? '']))
}
