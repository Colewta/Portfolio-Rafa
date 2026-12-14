export class ApiHttpError extends Error {
  readonly status: number
  readonly code?: string
  readonly requestId?: string

  constructor(status: number, details: { code?: string; message?: string; requestId?: string }) {
    super(details.message ?? `HTTP ${status}`)
    this.name = 'ApiHttpError'
    this.status = status
    this.code = details.code
    this.requestId = details.requestId
  }
}

export class ApiNetworkError extends Error {
  constructor(cause: unknown) {
    super('Falha na comunicação com a API.', { cause })
    this.name = 'ApiNetworkError'
  }
}

export class ApiProtocolError extends Error {
  constructor(message = 'Resposta inesperada da API.') {
    super(message)
    this.name = 'ApiProtocolError'
  }
}

export function isUnauthorized(error: unknown) {
  return error instanceof ApiHttpError && error.status === 401
}
