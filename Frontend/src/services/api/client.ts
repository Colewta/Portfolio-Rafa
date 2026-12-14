import { ApiNetworkError, ApiProtocolError } from './errors'
import { decodeApiResponse } from './response'

type ApiOptions = Omit<RequestInit, 'body'> &
  ({ json: unknown; body?: never } | { body?: BodyInit; json?: never })

function normalizeBase(value: string) {
  if (value.startsWith('/') && !value.startsWith('//') && !/[\\?#]/.test(value)) {
    return value.replace(/\/+$/, '')
  }

  const url = URL.parse(value)
  if (!url) throw new ApiProtocolError('Configure uma URL base HTTP ou HTTPS válida.')
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new ApiProtocolError('Configure uma URL base HTTP ou HTTPS válida.')
  }
  return url.href.replace(/\/+$/, '')
}

function apiBase() {
  return normalizeBase(import.meta.env.VITE_API_BASE_URL?.trim() || '/api/v1')
}

export function apiResourceUrl(path: string) {
  const base = apiBase()
  return base.startsWith('http') ? new URL(path, base).href : path
}

export function apiRequestUrl(path: `/${string}`) {
  if (path.startsWith('//') || /[\\\p{Cc}]/u.test(path)) throw new ApiProtocolError()
  return `${apiBase()}${path}`
}

export async function apiFetch(path: `/${string}`, options: ApiOptions = {}): Promise<unknown> {
  options.signal?.throwIfAborted()
  const url = apiRequestUrl(path)
  const { json, body, ...request } = options
  const headers = new Headers(request.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (json !== undefined) headers.set('Content-Type', 'application/json')

  const requestBody = json === undefined ? body : JSON.stringify(json)
  let response: Response
  let content: string
  try {
    response = await fetch(url, {
      ...request,
      headers,
      body: requestBody,
      credentials: 'include',
    })
    if (response.status === 204) return undefined
    content = await response.text()
  } catch (error) {
    if (options.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error
    throw new ApiNetworkError(error)
  }

  return decodeApiResponse(
    response.status, content, response.headers.get('Content-Type'), response.headers.get('X-Request-Id'),
  )
}
