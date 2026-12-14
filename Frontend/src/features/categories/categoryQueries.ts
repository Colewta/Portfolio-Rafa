import { queryOptions } from '@tanstack/react-query'
import { adminCacheKey } from '../../app/providers/queryClient'
import { getCategory, listCategories } from './categories.api'

const list = [...adminCacheKey, 'categories'] as const

export const categoryKeys = {
  list,
  details: [...list, 'detail'] as const,
  detail: (id: string) => [...list, 'detail', id] as const,
  writes: [...list, 'write'] as const,
}

export const categoriesQuery = queryOptions({
  queryKey: categoryKeys.list,
  queryFn: ({ signal }) => listCategories(signal),
  staleTime: 60_000,
})

export function categoryQuery(id: string) {
  return queryOptions({
    queryKey: categoryKeys.detail(id),
    queryFn: ({ signal }) => getCategory(id, signal),
  })
}
