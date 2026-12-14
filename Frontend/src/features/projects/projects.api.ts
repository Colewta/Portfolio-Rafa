import type { z } from 'zod'
import { apiFetch, apiResourceUrl } from '../../services/api/client'
import { ApiProtocolError } from '../../services/api/errors'
import { categoriesResponse, projectResponse, projectsResponse } from './projectContract'
import type { ProjectInput, ProjectTransition, ReorderItem } from './projectContract'
import { writeFilters } from './projectFilters'
import type { ProjectFilters } from './projectFilters'

function parseResponse<T>(schema: z.ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload)
  if (!result.success) throw new ApiProtocolError()
  return result.data
}

function projectPath(id: string) {
  return `/admin/projects/${encodeURIComponent(id)}` as const
}

export async function listProjects(filters: ProjectFilters, signal: AbortSignal) {
  const payload = await apiFetch(`/admin/projects?${writeFilters(filters)}`, { signal, cache: 'no-store' })
  return parseResponse(projectsResponse, payload)
}

export async function getProject(id: string, signal: AbortSignal) {
  const payload = await apiFetch(projectPath(id), { signal, cache: 'no-store' })
  return parseResponse(projectResponse, payload).data
}

export async function listCategories(signal: AbortSignal) {
  const payload = await apiFetch('/admin/categories', { signal, cache: 'no-store' })
  return parseResponse(categoriesResponse, payload).data
}

export async function createProject(json: ProjectInput) {
  return parseResponse(projectResponse, await apiFetch('/admin/projects', { method: 'POST', json })).data
}

export async function updateProject(id: string, json: Partial<ProjectInput>) {
  return parseResponse(projectResponse, await apiFetch(projectPath(id), { method: 'PATCH', json })).data
}

export async function transitionProject(id: string, action: ProjectTransition) {
  return parseResponse(projectResponse, await apiFetch(`${projectPath(id)}/${action}`, { method: 'POST' })).data
}

export async function deleteProject(id: string) {
  await apiFetch(projectPath(id), { method: 'DELETE' })
}

export async function reorderProjects(items: ReorderItem[]) {
  await apiFetch('/admin/projects/reorder', { method: 'PATCH', json: { items } })
}

export function projectMediaUrl(path: string) {
  // Variantes gerenciadas já contêm o prefixo da API e são servidas pelo endpoint administrativo.
  if (path.startsWith('/api/v1/admin/media/')) return apiResourceUrl(path)
  if (path.startsWith('/api/')) return undefined

  // Capas legadas podem conter URLs próprias, sem variantes no armazenamento gerenciado.
  const external = URL.parse(path)
  if (external?.protocol === 'https:' || external?.protocol === 'http:') return external.href
  if (path.startsWith('/') && !path.startsWith('//') && !/[\\\p{Cc}]/u.test(path)) return path
}
