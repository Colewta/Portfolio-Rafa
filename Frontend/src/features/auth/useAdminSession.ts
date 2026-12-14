import { useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { clearAdminCache } from '../../app/providers/queryClient'
import { endSession, getSession, login } from './auth.api'
import type { Admin, Credentials } from './auth.api'

type Session = { admin: Admin; ended?: never } | { admin: null; ended: boolean }
type AuthAction = { credentials: Credentials } | { scope: 'current' | 'all' }

export const sessionKey = ['auth', 'session'] as const

export function useAdminSession() {
  const client = useQueryClient()
  const actionInProgress = useRef(false)
  const action = useMutation({
    gcTime: 0,
    mutationFn: async (input: AuthAction) => {
      await client.cancelQueries({ queryKey: sessionKey, exact: true })
      if ('credentials' in input) return login(input.credentials)
      await endSession(input.scope)
      return null
    },
    onSuccess: (admin) => {
      clearAdminCache(client)
      client.setQueryData<Session>(sessionKey, admin ? { admin } : { admin: null, ended: false })
    },
  })

  const session = useQuery({
    queryKey: sessionKey,
    enabled: !action.isPending,
    queryFn: async ({ signal }): Promise<Session> => {
      const previous = client.getQueryData<Session>(sessionKey)
      const admin = await getSession(signal)
      signal.throwIfAborted()
      if (!admin || admin.id !== previous?.admin?.id) clearAdminCache(client)
      if (admin) return { admin }
      return { admin: null, ended: Boolean(previous?.admin || previous?.ended) }
    },
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: ({ state }) => state.data?.admin ? 60_000 : false,
  })

  async function runAction(input: AuthAction) {
    if (actionInProgress.current) return
    actionInProgress.current = true
    try {
      await action.mutateAsync(input)
    } finally {
      actionInProgress.current = false
      action.reset()
    }
  }

  return { session, runAction, actionPending: action.isPending }
}
