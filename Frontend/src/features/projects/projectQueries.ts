import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { adminCacheKey } from '../../app/providers/queryClient'
import { getProject, listCategories, listProjects } from './projects.api'
import type { ProjectFilters } from './projectFilters'

const projectKey = [...adminCacheKey, 'projects'] as const

export const projectKeys = {
  lists: [...projectKey, 'list'] as const,
  detail: (id: string) => [...projectKey, 'detail', id] as const,
  categories: [...adminCacheKey, 'categories'] as const,
  writes: [...projectKey, 'write'] as const,
}

export function projectsQuery(filters: ProjectFilters) {
  return queryOptions({
    queryKey: [...projectKeys.lists, filters],
    queryFn: ({ signal }) => listProjects(filters, signal),
    placeholderData: keepPreviousData,
  })
}

export function projectQuery(id: string) {
  return queryOptions({
    queryKey: projectKeys.detail(id),
    queryFn: ({ signal }) => getProject(id, signal),
  })
}

export const categoriesQuery = queryOptions({
  queryKey: projectKeys.categories,
  queryFn: ({ signal }) => listCategories(signal),
  staleTime: 60_000,
})
