import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { adminCacheKey } from '../../app/providers/queryClient'
import { getProject, listProjects } from './projects.api'
import type { ProjectFilters } from './projectFilters'

const projectKey = [...adminCacheKey, 'projects'] as const

export const projectKeys = {
  lists: [...projectKey, 'list'] as const,
  details: [...projectKey, 'detail'] as const,
  detail: (id: string) => [...projectKey, 'detail', id] as const,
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
