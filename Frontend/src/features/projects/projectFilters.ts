import { slugPattern, sorts, statuses } from './projectContract'
import type { ProjectSort, ProjectStatus } from './projectContract'

export type ProjectFilters = {
  page: number
  limit: number
  sort: ProjectSort
  search?: string
  category?: string
  status?: ProjectStatus
  featured?: boolean
  year?: number
}
export const defaultProjectFilters: ProjectFilters = { page: 1, limit: 12, sort: 'manual' }

function integer(value: string | null, maximum: number) {
  if (!value || !/^\d+$/.test(value)) return undefined
  const result = Number(value)
  return result >= 1 && result <= maximum ? result : undefined
}

export function readFilters(params: URLSearchParams): ProjectFilters {
  const sort = sorts.find((value) => value === params.get('sort')) ?? defaultProjectFilters.sort
  const status = statuses.find((value) => value === params.get('status'))
  const search = params.get('search')?.trim().slice(0, 100) || undefined
  const categoryValue = params.get('category') ?? ''
  const category = categoryValue.length <= 120 && slugPattern.test(categoryValue) ? categoryValue : undefined
  const featured = params.get('featured')
  return {
    page: integer(params.get('page'), 10_000) ?? 1,
    limit: integer(params.get('limit'), 50) ?? 12,
    sort, status, search, category,
    featured: featured === 'true' ? true : featured === 'false' ? false : undefined,
    year: integer(params.get('year'), 9999),
  }
}

export function writeFilters(filters: ProjectFilters) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) params.set(key, String(value))
  }
  return params
}

export function hasFilters(filters: ProjectFilters) {
  return Boolean(filters.search || filters.category || filters.status ||
    filters.year || filters.featured !== undefined)
}

export function projectListPath(search = '') {
  return '/admin/projects' + search
}
