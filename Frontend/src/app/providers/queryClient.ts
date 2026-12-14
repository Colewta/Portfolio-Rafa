import type { AdminSession } from '../../features/auth/auth.api'
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { ApiHttpError, ApiNetworkError, isUnauthorized } from '../../services/api/errors'

export const adminCacheKey = ['admin'] as const
export const sessionKey = ['auth', 'session'] as const
const adminCacheRevisions = new WeakMap<QueryClient, number>()
const adminRequests = new WeakMap<QueryClient, Set<AbortController>>()

export function adminCacheRevision(client: QueryClient) {
  return adminCacheRevisions.get(client) ?? 0
}

export function trackAdminRequest(client: QueryClient, request: AbortController) {
  const requests = adminRequests.get(client) ?? new Set()
  adminRequests.set(client, requests)
  requests.add(request)
  return () => { requests.delete(request) }
}

export function clearAdminCache(client: QueryClient) {
  adminCacheRevisions.set(client, adminCacheRevision(client) + 1)
  for (const request of adminRequests.get(client) ?? []) request.abort()
  adminRequests.delete(client)
  void client.cancelQueries({ queryKey: adminCacheKey })
  client.removeQueries({ queryKey: adminCacheKey })

  const mutations = client.getMutationCache()
  for (const mutation of mutations.findAll({ mutationKey: adminCacheKey })) {
    mutations.remove(mutation)
  }
}

export function createAppQueryClient() {
  function recheckSession(error: unknown, key?: readonly unknown[]) {
    if (key?.[0] !== adminCacheKey[0] || !isUnauthorized(error)) return
    const session = client.getQueryData<AdminSession>(sessionKey)
    if (session?.admin) {
      if (session.rechecking) return
      client.setQueryData<AdminSession>(sessionKey, { admin: session.admin, rechecking: true })
    }
    clearAdminCache(client)
    void client.invalidateQueries({ queryKey: sessionKey, exact: true })
  }

  const client = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => recheckSession(error, query.queryKey),
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _result, mutation) => recheckSession(error, mutation.options.mutationKey),
    }),
    defaultOptions: {
      queries: {
        retry: (failureCount, error) =>
          failureCount === 0 && (error instanceof ApiNetworkError ||
            (error instanceof ApiHttpError && error.status >= 500)),
      },
      mutations: { retry: false },
    },
  })
  return client
}
