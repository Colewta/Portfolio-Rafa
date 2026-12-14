import { z } from 'zod'
import { apiFetch } from '../../services/api/client'
import { ApiProtocolError, isUnauthorized } from '../../services/api/errors'

const adminSchema = z.object({ id: z.string(), name: z.string(), email: z.string() })
const sessionResponse = z.object({ data: adminSchema })

export type Admin = z.infer<typeof adminSchema>
export type AdminSession =
  | { admin: Admin; ended?: never; rechecking?: true }
  | { admin: null; ended: boolean; rechecking?: never }

export type Credentials = { email: string; password: string }

function readAdmin(payload: unknown) {
  const result = sessionResponse.safeParse(payload)
  if (!result.success) throw new ApiProtocolError()
  return result.data.data
}

export async function getSession(signal?: AbortSignal): Promise<Admin | null> {
  try {
    return readAdmin(await apiFetch('/auth/me', { signal, cache: 'no-store' }))
  } catch (error) {
    if (isUnauthorized(error)) return null
    throw error
  }
}

export async function login(credentials: Credentials) {
  const admin = readAdmin(await apiFetch('/auth/login', {
    method: 'POST',
    json: credentials,
    cache: 'no-store',
  }))
  const session = await getSession()
  if (session?.id !== admin.id) throw new ApiProtocolError('A sessão iniciada não foi confirmada.')
  return session
}

export async function endSession(scope: 'current' | 'all') {
  try {
    await apiFetch(scope === 'all' ? '/auth/logout-all' : '/auth/logout', {
      method: 'POST',
      cache: 'no-store',
    })
  } catch (error) {
    if (!isUnauthorized(error)) throw error
  }
}
