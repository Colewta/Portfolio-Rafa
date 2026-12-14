import { QueryClient } from '@tanstack/react-query'
import { ApiHttpError, ApiNetworkError } from '../../services/api/errors'

export const adminCacheKey = ['admin'] as const

export function clearAdminCache(client: QueryClient) {
  void client.cancelQueries({ queryKey: adminCacheKey })
  client.removeQueries({ queryKey: adminCacheKey })

  const mutations = client.getMutationCache()
  for (const mutation of mutations.findAll({ mutationKey: adminCacheKey })) {
    mutations.remove(mutation)
  }
}

export function createAppQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) =>
          failureCount === 0 && (error instanceof ApiNetworkError ||
            (error instanceof ApiHttpError && error.status >= 500)),
      },
      mutations: { retry: false },
    },
  })
}
