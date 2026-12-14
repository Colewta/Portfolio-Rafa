import { ApiHttpError, ApiNetworkError, ApiProtocolError } from './errors'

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

function readErrorEnvelope(payload: unknown) {
  if (typeof payload !== 'object' || payload === null || !('error' in payload)) return {}
  const detail = payload.error
  if (typeof detail !== 'object' || detail === null) return {}

  return {
    code: 'code' in detail && typeof detail.code === 'string' ? detail.code : undefined,
    message: 'message' in detail && typeof detail.message === 'string' ? detail.message : undefined,
    requestId: 'requestId' in detail && typeof detail.requestId === 'string' ? detail.requestId : undefined,
  }
}

export async function apiFetch(path: `/${string}`, options: ApiOptions = {}): Promise<unknown> {
  options.signal?.throwIfAborted()
  if (path.startsWith('//') || path.includes('\\')) throw new ApiProtocolError()
  const base = apiBase()
  const { json, body, ...request } = options
  const headers = new Headers(request.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (json !== undefined) headers.set('Content-Type', 'application/json')

  const requestBody = json === undefined ? body : JSON.stringify(json)
  let response: Response
  let content: string
  try {
    response = await fetch(`${base}${path}`, {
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

  const isJson = /(?:\/|\+)json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')
  let payload: unknown
  if (isJson && content) {
    try {
      payload = JSON.parse(content)
    } catch {
      if (response.ok) throw new ApiProtocolError()
    }
  }

  if (!response.ok) {
    const details = readErrorEnvelope(payload)
    throw new ApiHttpError(response.status, {
      ...details,
      requestId: details.requestId ?? response.headers.get('X-Request-Id') ?? undefined,
    })
  }
  if (!content) return undefined
  if (!isJson) throw new ApiProtocolError()
  return payload
}
