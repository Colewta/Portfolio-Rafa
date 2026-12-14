import type { z } from 'zod'
import { apiFetch } from '../../services/api/client'
import { ApiProtocolError } from '../../services/api/errors'
import type { OrderSnapshot } from '../../utils/adminOrder'
import { categoriesResponse, categoryResponse } from './categoryContract'
import type { CategoryInput } from './categoryContract'

const categoriesPath = '/admin/categories'

function categoryPath(id: string) {
  return `${categoriesPath}/${encodeURIComponent(id)}` as const
}

function decode<T>(schema: z.ZodType<{ data: T }>, payload: unknown) {
  const result = schema.safeParse(payload)
  if (!result.success) throw new ApiProtocolError()
  return result.data.data
}

export async function listCategories(signal: AbortSignal) {
  return decode(categoriesResponse, await apiFetch(categoriesPath, { signal, cache: 'no-store' }))
}

export async function getCategory(id: string, signal: AbortSignal) {
  return decode(categoryResponse, await apiFetch(categoryPath(id), { signal, cache: 'no-store' }))
}

export async function createCategory(json: CategoryInput) {
  return decode(categoryResponse, await apiFetch(categoriesPath, { method: 'POST', json }))
}

export async function updateCategory(id: string, json: Partial<CategoryInput>) {
  return decode(categoryResponse, await apiFetch(categoryPath(id), { method: 'PATCH', json }))
}

export async function deleteCategory(id: string) {
  await apiFetch(categoryPath(id), { method: 'DELETE' })
}

export async function reorderCategories(items: OrderSnapshot[]) {
  await apiFetch('/admin/categories/reorder', { method: 'PATCH', json: { items } })
}
