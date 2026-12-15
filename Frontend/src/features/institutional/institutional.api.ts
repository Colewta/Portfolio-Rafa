import { z } from 'zod'
import { apiFetch } from '../../services/api/client'
import { ApiProtocolError } from '../../services/api/errors'
import type { OrderSnapshot } from '../../utils/adminOrder'
import { profileSchema, serviceSchema, siteSchema, socialSchema } from './contract'
import type { Collection, CollectionItem, Singleton, WriteFields } from './contract'

type ApiPath = `/${string}`

function path(resource: Singleton | Collection, id?: string): ApiPath {
  return id ? `/admin/${resource}/${encodeURIComponent(id)}` : `/admin/${resource}`
}

async function read<T>(schema: z.ZodType<T>, endpoint: ApiPath, options: Parameters<typeof apiFetch>[1]) {
  const result = z.object({ data: schema }).safeParse(await apiFetch(endpoint, options))
  if (!result.success) throw new ApiProtocolError()
  return result.data.data
}

export function readProfile(signal: AbortSignal) {
  return read(profileSchema, path('profile'), { signal, cache: 'no-store' })
}

export function readSite(signal: AbortSignal) {
  return read(siteSchema, path('site'), { signal, cache: 'no-store' })
}

export function updateSingleton(resource: Singleton, json: WriteFields) {
  const options = { method: 'PATCH', json }
  return resource === 'profile' ? read(profileSchema, path(resource), options) : read(siteSchema, path(resource), options)
}

function itemSchema(resource: Collection): z.ZodType<CollectionItem> {
  return resource === 'services' ? serviceSchema : socialSchema
}

export function listItems(resource: Collection, signal: AbortSignal) {
  return read(z.array(itemSchema(resource)), path(resource), { signal, cache: 'no-store' })
}

export function readItem(resource: Collection, id: string, signal: AbortSignal) {
  return read(itemSchema(resource), path(resource, id), { signal, cache: 'no-store' })
}

export function writeItem(resource: Collection, json: WriteFields, id?: string) {
  return read(itemSchema(resource), path(resource, id), { method: id ? 'PATCH' : 'POST', json })
}

export async function deleteItem(resource: Collection, id: string) {
  await apiFetch(path(resource, id), { method: 'DELETE' })
}

export async function reorderItems(resource: Collection, items: OrderSnapshot[]) {
  await apiFetch(`/admin/${resource}/reorder`, { method: 'PATCH', json: { items } })
}
