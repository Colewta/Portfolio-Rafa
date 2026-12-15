import { mockProjects, problem } from '../projects/projects.test-fixture'
import type { Collection, CollectionItem, Profile, SiteSettings, WriteFields } from './contract'

export const emptyProfile: Profile = {
  displayName: null, professionalTitle: null, shortBio: null, biography: null, location: null,
  publicEmail: null, publicPhone: null, whatsapp: null, availability: 'UNSPECIFIED', availabilityMessage: null,
}
export const emptySite: SiteSettings = {
  siteName: null, siteDescription: null, heroTitle: null, heroSubtitle: null, heroEyebrow: null,
  aboutTitle: null, projectsTitle: null, servicesTitle: null, contactTitle: null, contactDescription: null,
  footerText: null, seoTitle: null, seoDescription: null,
}
const date = '2026-12-14T12:00:00Z'
const metadata = { isVisible: false, sortOrder: 0, createdAt: date, updatedAt: date }
export const service = { ...metadata, id: 'a', title: 'Arquitetura', description: 'Estudos e projetos' }
export const link = { ...metadata, id: 'c', label: 'Portfólio', platform: 'website', url: 'https://example.test/' }

export function mockInstitutional(initial: {
  profile?: Partial<Profile>; site?: Partial<SiteSettings>; services?: CollectionItem[]; links?: CollectionItem[];
} = {}) {
  const projectApi = mockProjects()
  const profile = { ...emptyProfile, ...initial.profile }
  const site = { ...emptySite, ...initial.site }
  const lists: Record<Collection, CollectionItem[]> = {
    services: initial.services?.map((row) => ({ ...row })) ?? [],
    'social-links': initial.links?.map((row) => ({ ...row })) ?? [],
  }
  let override: ((path: string, method: string, url: URL) => Response | Promise<Response> | undefined) | undefined
  let next = 0

  projectApi.onRequest((url, options) => {
    const path = url.pathname.replace('/api/v1', '')
    const method = options.method ?? 'GET'
    const overridden = override?.(path, method, url)
    if (overridden) return overridden
    const [, , resource, id] = path.split('/')
    const body = typeof options.body === 'string' ? JSON.parse(options.body) : undefined
    const send = (data: unknown, status = 200) => Response.json({ data }, { status })
    if (resource === 'profile' || resource === 'site') {
      const value = resource === 'profile' ? profile : site
      if (method === 'PATCH') Object.assign(value, body)
      return send(value)
    }
    if (resource !== 'services' && resource !== 'social-links') return undefined

    const list = lists[resource]
    const find = (itemId: string) => list.find((row) => row.id === itemId)
    if (!id) {
      if (method === 'POST') {
        const item = { ...metadata, description: null, ...body, id: 'new-' + (++next) } as CollectionItem
        list.push(item)
        return send(item, 201)
      }
      return send([...list].sort((left, right) => left.sortOrder - right.sortOrder || left.id.localeCompare(right.id)))
    }
    if (id === 'reorder') {
      for (const item of body.items as { id: string; sortOrder: number }[]) {
        Object.assign(find(item.id)!, { sortOrder: item.sortOrder })
      }
      return new Response(null, { status: 204 })
    }
    const item = find(id)
    if (!item) return problem(404, resource === 'services' ? 'SERVICE_NOT_FOUND' : 'SOCIAL_LINK_NOT_FOUND')
    if (method === 'PATCH') Object.assign(item, body)
    if (method === 'DELETE') {
      list.splice(list.indexOf(item), 1)
      return new Response(null, { status: 204 })
    }
    return send(item)
  })

  return {
    ...projectApi, profile, site, lists,
    override: (callback: typeof override) => { override = callback },
    payload: (method: string, path: string): WriteFields | undefined => {
      const request = projectApi.requests(method, path).at(-1)?.[1]
      return typeof request?.body === 'string' ? JSON.parse(request.body) : undefined
    },
  }
}
