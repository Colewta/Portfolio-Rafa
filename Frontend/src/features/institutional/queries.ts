import { queryOptions } from '@tanstack/react-query'
import { adminCacheKey } from '../../app/providers/queryClient'
import type { Collection, Singleton } from './contract'
import { listItems, readItem, readProfile, readSite } from './institutional.api'

const root = [...adminCacheKey, 'institutional'] as const
export const institutionalKeys = {
  singleton: (resource: Singleton) => [...root, resource] as const,
  list: (resource: Collection) => [...root, resource, 'list'] as const,
  detail: (resource: Collection, id: string) => [...root, resource, 'detail', id] as const,
  write: (resource: Singleton | Collection) => [...root, resource, 'write'] as const,
}
export const publicInstitutionalKeys = {
  profile: ['public', 'profile'] as const,
  site: ['public', 'site'] as const,
  home: ['public', 'home'] as const,
}

export const profileQuery = queryOptions({
  queryKey: institutionalKeys.singleton('profile'),
  queryFn: ({ signal }) => readProfile(signal),
})
export const siteQuery = queryOptions({
  queryKey: institutionalKeys.singleton('site'),
  queryFn: ({ signal }) => readSite(signal),
})
export function collectionQuery(resource: Collection) {
  return queryOptions({
    queryKey: institutionalKeys.list(resource),
    queryFn: ({ signal }) => listItems(resource, signal),
  })
}
export function itemQuery(resource: Collection, id: string) {
  return queryOptions({
    queryKey: institutionalKeys.detail(resource, id),
    queryFn: ({ signal }) => readItem(resource, id, signal),
  })
}
