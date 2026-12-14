import { describe, expect, it, vi } from 'vitest'
import { apiFetch } from './client'
import { ApiHttpError, ApiNetworkError, ApiProtocolError } from './errors'

describe('apiFetch', () => {
  it('envia JSON e credenciais com a base configurada', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/v1/')
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ data: 7 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(apiFetch('/endpoint', { method: 'POST', json: { name: 'Exemplo' } }))
      .resolves.toEqual({ data: 7 })
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.example.test/api/v1/endpoint')
    expect(options).toMatchObject({ credentials: 'include', method: 'POST', body: '{"name":"Exemplo"}' })
    expect(options.headers.get('Content-Type')).toBe('application/json')
    expect(options.headers.get('Accept')).toBe('application/json')
  })

  it('aceita 204 e deixa o navegador definir o cabeçalho multipart', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    const body = new FormData()
    body.set('title', 'Exemplo')
    await expect(apiFetch('/endpoint', { method: 'POST', body })).resolves.toBeUndefined()
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/endpoint')
    expect(options.body).toBe(body)
    expect(options.headers.has('Content-Type')).toBe(false)
  })

  it('preserva código HTTP, código da API e identificador do envelope', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      error: { code: 'INVALID_CREDENTIALS', message: 'Mensagem da API', requestId: 'request-1' },
    }, { status: 401 })))
    const result = apiFetch('/auth/login')
    await expect(result).rejects.toBeInstanceOf(ApiHttpError)
    await expect(result).rejects.toMatchObject({
      status: 401, code: 'INVALID_CREDENTIALS', requestId: 'request-1',
    })
  })

  it('preserva o identificador do cabeçalho em um erro de gateway', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Bad Gateway', {
      status: 502, headers: { 'X-Request-Id': 'gateway-1' },
    })))
    await expect(apiFetch('/auth/me')).rejects.toMatchObject({ status: 502, requestId: 'gateway-1' })
  })

  it('distingue rede, cancelamento e resposta inesperada', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(new Response('invalid JSON', { headers: { 'Content-Type': 'application/json' } }))
      .mockImplementationOnce((_url, { signal }: { signal: AbortSignal }) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(apiFetch('/auth/me')).rejects.toBeInstanceOf(ApiNetworkError)
    await expect(apiFetch('/auth/me')).rejects.toBeInstanceOf(ApiProtocolError)
    const controller = new AbortController()
    const pending = apiFetch('/auth/me', { signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })
})
