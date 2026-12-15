import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { adminCacheKey, createAppQueryClient } from '../providers/queryClient'
import type { Admin } from '../../features/auth/auth.api'
import { emptyProfile, emptySite } from '../../features/institutional/institutional.test-fixture'
import { sessionKey } from '../../features/auth/useAdminSession'
import AdminRoutes from './AdminRoutes'
import { AppRoutes } from './AppRoutes'

const admin: Admin = { id: 'admin-1', name: 'Rafaela Teste', email: 'admin@example.test' }
const password = 'Senha fictícia para teste'
const privateKey = [...adminCacheKey, 'private-test']
const publicKey = ['public', 'home']
const success = (data: unknown) => Response.json({ data })
const problem = (status: number, code: string) => Response.json({
  error: { code, message: 'Detalhe interno', requestId: 'test-request' },
}, { status })

function deferred<T>() {
  let resolve!: (result: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

function Location() {
  const { pathname, search, hash } = useLocation()
  return <span data-testid="location">{pathname + search + hash}</span>
}

function renderPanel(path: string, state?: { from: unknown }) {
  const client = createAppQueryClient()
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes><Route path="/admin/*" element={<AdminRoutes client={client} />} /></Routes>
      <Location />
    </MemoryRouter>,
  )
  return { client, user }
}

function mockAuth(initialSession: Admin | null = null) {
  let current: Admin | null = initialSession
  let loginHandler = (): Response | Promise<Response> => {
    current = admin
    return success(admin)
  }
  let logoutHandler = (): Response | Promise<Response> => {
    current = null
    return success(null)
  }
  let checkSession = () => current ? success(current) : problem(401, 'AUTHENTICATION_REQUIRED')
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/me')) return checkSession()
    if (url.endsWith('/login')) return loginHandler()
    if (url.endsWith('/logout') || url.endsWith('/logout-all')) return logoutHandler()
    if (url.startsWith('/api/v1/admin/projects?')) {
      return Response.json({ data: [], pagination: { page: 1, limit: 1, total: 0, totalPages: 0 } })
    }
    if (url.endsWith('/admin/profile')) return success(emptyProfile)
    if (url.endsWith('/admin/site')) return success(emptySite)
    if (['/categories', '/services', '/social-links'].some((path) => url === '/api/v1/admin' + path)) return success([])
    throw new Error('Requisição inesperada no teste')
  })
  vi.stubGlobal('fetch', fetchMock)

  return {
    fetchMock,
    setSession(value: Admin | null) { current = value },
    onSession(handler: typeof checkSession) { checkSession = handler },
    onLogin(handler: typeof loginHandler) { loginHandler = handler },
    onLogout(handler: typeof logoutHandler) { logoutHandler = handler },
    count(endpoint: string) { return fetchMock.mock.calls.filter(([url]) => url.endsWith(endpoint)).length },
  }
}

async function fillLogin(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole('textbox', { name: 'E-mail' }), admin.email)
  await user.type(screen.getByLabelText('Senha'), password)
}

describe('rotas administrativas', () => {
  it('mostra o login com campos vazios e alternância de senha acessível', async () => {
    mockAuth()
    const { user } = renderPanel('/admin/login')
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    expect(screen.getByLabelText('E-mail')).toHaveValue('')
    const field = screen.getByLabelText('Senha')
    expect(field).toHaveAttribute('autocomplete', 'current-password')
    expect(field).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    expect(field).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Ocultar senha' }))
    expect(field).toHaveAttribute('type', 'password')
  })

  it('valida os campos, foca o primeiro erro e impede envio vazio', async () => {
    const api = mockAuth()
    const { user } = renderPanel('/admin/login')
    await user.click(await screen.findByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('Informe um e-mail válido.')).toBeInTheDocument()
    expect(screen.getByText('Informe sua senha.')).toBeInTheDocument()
    expect(screen.getByLabelText('E-mail')).toHaveFocus()
    expect(api.count('/login')).toBe(0)
  })

  it('protege o painel durante a consulta e redireciona após 401', async () => {
    const response = deferred<Response>()
    const fetchMock = vi.fn().mockReturnValue(response.promise)
    vi.stubGlobal('fetch', fetchMock)
    renderPanel('/admin')
    expect(screen.getByRole('status')).toHaveTextContent('Verificando sessão')
    expect(screen.queryByRole('heading', { name: /^Olá/ })).toBeNull()
    await act(async () => response.resolve(problem(401, 'AUTHENTICATION_REQUIRED')))
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    expect(screen.getByTestId('location')).toHaveTextContent('/admin/login')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('confirma a sessão no servidor após login e preserva um destino interno', async () => {
    const api = mockAuth()
    const { user } = renderPanel('/admin/rota-inexistente')
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    await fillLogin(user)
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await screen.findByRole('heading', { name: 'Página administrativa não encontrada' })
    expect(screen.getByTestId('location')).toHaveTextContent('/admin/rota-inexistente')
    expect(api.count('/login')).toBe(1)
    expect(api.count('/me')).toBeGreaterThanOrEqual(2)
    await user.click(screen.getByRole('link', { name: 'Voltar à visão geral' }))
    expect(await screen.findByRole('heading', { name: 'Olá, Rafaela Teste.' })).toBeInTheDocument()
  })

  it('impede que um login sem cookie confirmado abra o painel', async () => {
    const api = mockAuth()
    api.onLogin(() => success(admin))
    const { user } = renderPanel('/admin/login')
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    await fillLogin(user)
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível confirmar sua sessão.')
    expect(screen.getByTestId('location')).toHaveTextContent('/admin/login')
  })

  it('mantém um erro de credencial genérico e sem retry automático', async () => {
    const api = mockAuth()
    api.onLogin(() => problem(401, 'INVALID_CREDENTIALS'))
    const { user } = renderPanel('/admin/login')
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    await fillLogin(user)
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha inválidos.')
    expect(screen.getByRole('alert')).not.toHaveTextContent('Detalhe interno')
    expect(api.count('/login')).toBe(1)
  })

  it.each([
    [429, 'LOGIN_RATE_LIMITED', 'Muitas tentativas.'],
    [403, 'UNTRUSTED_ORIGIN', 'Abra o painel pelo endereço autorizado'],
  ])('traduz o erro de login %s em português', async (status, code, message) => {
    const api = mockAuth()
    api.onLogin(() => problem(status, code))
    const { user } = renderPanel('/admin/login')
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    await fillLogin(user)
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(api.count('/login')).toBe(1)
  })

  it('mostra o envio em andamento e impede envios concorrentes', async () => {
    const pending = deferred<Response>()
    const api = mockAuth()
    api.onLogin(() => pending.promise)
    const { user } = renderPanel('/admin/login')
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    await fillLogin(user)
    const button = screen.getByRole('button', { name: 'Entrar' })
    const form = button.closest('form')!
    await user.click(button)
    expect(await screen.findByRole('button', { name: 'Entrando…' })).toBeDisabled()
    fireEvent.submit(form)
    api.setSession(admin)
    await act(async () => pending.resolve(success(admin)))
    await screen.findByRole('heading', { name: 'Olá, Rafaela Teste.' })
    expect(api.count('/login')).toBe(1)
  })

  it('redireciona uma sessão existente no login e bloqueia destino externo', async () => {
    mockAuth(admin)
    renderPanel('/admin/login', { from: '//outside.example/admin' })
    await screen.findByRole('heading', { name: 'Olá, Rafaela Teste.' })
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/admin$/)
  })

  it('faz logout, limpa consultas privadas e mantém consultas públicas', async () => {
    const api = mockAuth(admin)
    const { client, user } = renderPanel('/admin')
    await screen.findByRole('heading', { name: 'Olá, Rafaela Teste.' })
    client.setQueryData(privateKey, 'privado')
    client.setQueryData(publicKey, 'público')
    const cancelled = vi.fn()
    const pending = client.fetchQuery({
      queryKey: [...adminCacheKey, 'pending'],
      queryFn: ({ signal }) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          cancelled()
          reject(signal.reason)
        }, { once: true })
      }),
    }).catch(() => undefined)
    await user.click(screen.getByRole('button', { name: 'Minha conta' }))
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    expect(api.count('/logout')).toBe(1)
    expect(client.getQueryData(privateKey)).toBeUndefined()
    expect(client.getQueryData(publicKey)).toBe('público')
    await pending
    expect(cancelled).toHaveBeenCalledOnce()
  })

  it('só encerra todas as sessões após confirmação', async () => {
    const api = mockAuth(admin)
    const { client, user } = renderPanel('/admin')
    await screen.findByRole('heading', { name: 'Olá, Rafaela Teste.' })
    client.setQueryData(privateKey, 'privado')
    const open = async () => {
      await user.click(screen.getByRole('button', { name: 'Minha conta' }))
      await user.click(screen.getByRole('button', { name: 'Encerrar todas as sessões' }))
      return screen.getByRole('dialog', { name: 'Encerrar todas as sessões?' })
    }
    expect(await open()).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(api.count('/logout-all')).toBe(0)
    expect(screen.getByRole('button', { name: 'Minha conta' })).toHaveFocus()
    await open()
    await user.click(screen.getByRole('button', { name: 'Encerrar sessões' }))
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    expect(api.count('/logout-all')).toBe(1)
    expect(client.getQueryData(privateKey)).toBeUndefined()
  })

  it('preserva a sessão quando o encerramento retorna erro temporário', async () => {
    const api = mockAuth(admin)
    api.onLogout(() => problem(503, 'SERVICE_UNAVAILABLE'))
    const { client, user } = renderPanel('/admin')
    await screen.findByRole('heading', { name: 'Olá, Rafaela Teste.' })
    client.setQueryData(privateKey, 'privado')
    await user.click(screen.getByRole('button', { name: 'Minha conta' }))
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('O servidor está indisponível')
    expect(screen.getByRole('heading', { name: 'Olá, Rafaela Teste.' })).toBeInTheDocument()
    expect(client.getQueryData(privateKey)).toBe('privado')
  })

  it('preserva o painel e seus dados após falha temporária de revalidação', async () => {
    const api = mockAuth(admin)
    const { client } = renderPanel('/admin')
    await screen.findByRole('heading', { name: 'Olá, Rafaela Teste.' })
    client.setQueryData(privateKey, 'privado')
    api.onSession(() => problem(503, 'SERVICE_UNAVAILABLE'))
    await act(() => client.invalidateQueries({ queryKey: sessionKey }))
    expect(await screen.findByRole('alert')).toHaveTextContent('O servidor está indisponível')
    expect(screen.getByRole('heading', { name: 'Olá, Rafaela Teste.' })).toBeVisible()
    expect(client.getQueryData(privateKey)).toBe('privado')
  })

  it('trata expiração ou revogação sem exibir identidade anterior', async () => {
    const api = mockAuth(admin)
    const { client } = renderPanel('/admin')
    await screen.findByRole('heading', { name: 'Olá, Rafaela Teste.' })
    client.setQueryData(privateKey, 'privado')
    api.setSession(null)
    await act(() => client.invalidateQueries({ queryKey: sessionKey }))
    expect(await screen.findByText('Sua sessão foi encerrada. Entre novamente para continuar.')).toBeVisible()
    expect(client.getQueryData(privateKey)).toBeUndefined()
    expect(screen.queryByText(admin.name)).toBeNull()
  })

  it('remove dados privados ao detectar uma mudança de administrador', async () => {
    const api = mockAuth(admin)
    const { client } = renderPanel('/admin')
    await screen.findByRole('heading', { name: 'Olá, Rafaela Teste.' })
    client.setQueryData(privateKey, 'privado')
    api.setSession({ id: 'other', name: 'Outra Conta', email: 'other@example.test' })
    await act(() => client.invalidateQueries({ queryKey: sessionKey }))
    await screen.findByRole('heading', { name: 'Olá, Outra Conta.' })
    expect(client.getQueryData(privateKey)).toBeUndefined()
  })

  it('mantém a rota durante indisponibilidade e permite nova consulta', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(problem(503, 'SERVICE_UNAVAILABLE'))
      .mockResolvedValueOnce(success(admin))
    vi.stubGlobal('fetch', fetchMock)
    const { user } = renderPanel('/admin')
    expect(await screen.findByRole('alert')).toHaveTextContent('O servidor está indisponível')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/admin$/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await screen.findByRole('heading', { name: 'Olá, Rafaela Teste.' })
  })

  it('trata falha de rede na sessão separadamente de credenciais inválidas', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    renderPanel('/admin/login')
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha de conexão')
    expect(screen.queryByRole('button', { name: 'Entrar' })).toBeNull()
  })

  it('mantém a Home e o 404 públicos independentes da sessão', async () => {
    const api = mockAuth()
    const user = userEvent.setup()
    render(<MemoryRouter initialEntries={['/inexistente']}><AppRoutes /></MemoryRouter>)
    await user.click(screen.getByRole('link', { name: 'Voltar ao início' }))
    expect(screen.getByRole('heading', { name: 'PortfolioArq' })).toBeInTheDocument()
    await waitFor(() => expect(api.fetchMock).not.toHaveBeenCalled())
  })
})
