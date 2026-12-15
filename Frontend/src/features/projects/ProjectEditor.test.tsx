import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { adminCacheKey } from '../../app/providers/queryClient'
import { projectKeys } from './projectQueries'
import { mockProjects, problem, published, renderProjects, sample } from './projects.test-fixture'

const editPath = '/admin/projects/casa'
const createPath = '/admin/projects/new'

async function fillNewProject() {
  fireEvent.change(await screen.findByRole('textbox', { name: 'Título' }), { target: { value: 'Novo projeto' } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Categoria' }), { target: { value: 'cat-1' } })
}

describe('cadastro administrativo', () => {
  it('carrega categorias da API e valida o cadastro antes de enviar', async () => {
    const api = mockProjects()
    const { user } = renderProjects(createPath)
    expect(await screen.findByRole('option', { name: 'Arquitetura' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Salvar como rascunho' }))
    expect(await screen.findByText('Informe o título do projeto.')).toBeVisible()
    expect(screen.getByText('Selecione uma categoria.', { selector: 'p' })).toBeVisible()
    expect(api.requests('POST', '/admin/projects')).toHaveLength(0)
  })

  it('explica por que não pode cadastrar sem categorias', async () => {
    mockProjects([], [])
    renderProjects(createPath)
    expect(await screen.findByRole('alert')).toHaveTextContent('Cadastre uma categoria')
    expect(screen.getByRole('button', { name: 'Salvar como rascunho' })).toBeDisabled()
  })

  it('cria um rascunho e abre a edição pelo ID retornado', async () => {
    const api = mockProjects()
    const { user, router } = renderProjects(createPath)
    await fillNewProject()
    await user.click(screen.getByRole('button', { name: 'Salvar como rascunho' }))
    expect(await screen.findByText('Rascunho criado.')).toBeVisible()
    const input = JSON.parse(api.requests('POST', '/admin/projects')[0][1].body as string)
    expect(input).toEqual({ title: 'Novo projeto', categoryId: 'cat-1', featured: false, sortOrder: 0, clientId: expect.any(String) })
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/projects/' + input.clientId))
    expect(await screen.findByText('Rascunho')).toBeVisible()
  })

  it('impede envios duplicados e traduz a falha de origem', async () => {
    const api = mockProjects()
    let complete!: (response: Response) => void
    api.onRequest((url, options) => url.pathname.endsWith('/projects') && options.method === 'POST'
      ? new Promise((resolve) => { complete = resolve }) : undefined)
    const { user } = renderProjects(createPath)
    await fillNewProject()
    const button = screen.getByRole('button', { name: 'Salvar como rascunho' })
    await user.click(button)
    expect(await screen.findByRole('button', { name: 'Salvando…' })).toBeDisabled()
    fireEvent.submit(document.getElementById('new-project-info')!)
    await act(async () => complete(problem(403, 'UNTRUSTED_ORIGIN')))
    expect(await screen.findByRole('alert')).toHaveTextContent('endereço autorizado')
    expect(api.requests('POST', '/admin/projects')).toHaveLength(1)
  })
})

describe('edição administrativa', () => {
  it('preenche os dados e envia PATCH parcial com null para remoção', async () => {
    const api = mockProjects()
    const { user } = renderProjects(editPath)
    const title = await screen.findByRole('textbox', { name: 'Título' })
    expect(title).toHaveValue(sample.title)
    expect(screen.getByRole('textbox', { name: 'Descrição' })).toHaveValue(sample.description)
    expect(screen.getByRole('button', { name: 'Salvar alterações' })).toBeEnabled()
    fireEvent.change(title, { target: { value: 'Casa reformada' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Resumo' }), { target: { value: '' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Ano' }), { target: { value: '' } })
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByText('Alterações salvas.')).toBeVisible()
    expect(JSON.parse(api.requests('PATCH', '/admin/projects/casa')[0][1].body as string))
      .toEqual({ title: 'Casa reformada', summary: null, year: null })
    expect(screen.getByRole('textbox', { name: 'Slug' })).toHaveValue(sample.slug)
  })

  it('bloqueia atualização de slug fora do rascunho e preserva descrição extensa', async () => {
    const api = mockProjects()
    const { user } = renderProjects('/admin/projects/pavilhao')
    const slug = await screen.findByRole('textbox', { name: 'Slug' })
    expect(slug).toHaveAttribute('readonly')
    const description = 'Memorial do pavilhão.\n'.repeat(130) + 'Fim.'
    fireEvent.change(screen.getByRole('textbox', { name: 'Descrição' }), { target: { value: description } })
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByText('Alterações salvas.')).toBeVisible()
    expect(JSON.parse(api.requests('PATCH', '/admin/projects/pavilhao')[0][1].body as string)).toEqual({ description })
  })

  it('preserva campos locais em uma atualização no cache e protege a navegação e a aba', async () => {
    mockProjects()
    const { client, user, router } = renderProjects(['/admin/projects', editPath])
    const title = await screen.findByRole('textbox', { name: 'Título' })
    fireEvent.change(title, { target: { value: 'Título local' } })
    await act(async () => {
      client.setQueryData(projectKeys.detail(sample.id), { ...sample, title: 'Outro título' })
    })
    expect(title).toHaveValue('Título local')
    expect(screen.getByText('Alterações não salvas', { exact: true })).toBeVisible()
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    await act(async () => router.navigate(-1))
    const dialog = screen.getByRole('dialog', { name: 'Sair com alterações não salvas?' })
    await user.click(within(dialog).getByRole('button', { name: 'Continuar editando' }))
    expect(title).toHaveValue('Título local')
    await user.click(screen.getByRole('link', { name: 'Voltar aos projetos' }))
    await user.click(screen.getByRole('button', { name: 'Descartar e sair' }))
    expect(await screen.findByRole('heading', { name: 'Projetos' })).toBeVisible()
  })

  it('trata conflito de slug no formulário e não perde o valor informado', async () => {
    const api = mockProjects()
    api.onRequest((url, options) => url.pathname.endsWith('/casa') && options.method === 'PATCH'
      ? problem(409, 'PROJECT_SLUG_CONFLICT') : undefined)
    const { user } = renderProjects(editPath)
    const slug = await screen.findByRole('textbox', { name: 'Slug' })
    fireEvent.change(slug, { target: { value: published.slug } })
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe um projeto com esse slug.')
    expect(slug).toHaveAccessibleDescription(/Já existe um projeto/)
    expect(slug).toHaveValue(published.slug)
  })
})

describe('ações e sessão', () => {
  it('exige resolver alterações pendentes antes de publicar e confirma a visibilidade', async () => {
    const api = mockProjects()
    const { user } = renderProjects(editPath)
    fireEvent.change(await screen.findByRole('textbox', { name: 'Título' }), { target: { value: 'Título local' } })
    expect(screen.getByRole('button', { name: 'Publicar' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    await user.click(screen.getByRole('button', { name: 'Publicar' }))
    let dialog = screen.getByRole('dialog', { name: 'Publicar?' })
    expect(within(dialog).getByText(/visível no portfólio público/)).toBeVisible()
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(api.requests('POST', '/admin/projects/casa/publish')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Publicar' }))
    dialog = screen.getByRole('dialog', { name: 'Publicar?' })
    await user.click(within(dialog).getByRole('button', { name: 'Publicar' }))
    expect(await screen.findByText('Projeto publicado.')).toBeVisible()
    expect(screen.getByText('Publicado', { exact: true })).toBeVisible()
    expect(api.requests('POST', '/admin/projects/casa/publish')).toHaveLength(1)
  })

  it('arquiva e restaura para rascunho pelas transições permitidas', async () => {
    const api = mockProjects()
    const { user } = renderProjects('/admin/projects/pavilhao')
    await user.click(await screen.findByRole('button', { name: 'Arquivar' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Arquivar' }))
    expect(await screen.findByText('Projeto arquivado.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Publicar' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Restaurar para rascunho' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restaurar para rascunho' }))
    expect(await screen.findByText('Projeto em rascunho.')).toBeVisible()
    expect(api.requests('POST', '/admin/projects/pavilhao/unpublish')).toHaveLength(1)
    expect(screen.getByText(/remova as imagens associadas/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Excluir projeto' })).toBeNull()
  })

  it('despublica e preserva a marca de destaque', async () => {
    const api = mockProjects()
    const { user } = renderProjects('/admin/projects/pavilhao')
    await user.click(await screen.findByRole('button', { name: 'Despublicar' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Despublicar' }))
    expect(await screen.findByText('Projeto em rascunho.')).toBeVisible()
    expect(screen.getByRole('checkbox', { name: 'Marcar como destaque' })).toBeChecked()
    expect(api.requests('POST', '/admin/projects/pavilhao/unpublish')).toHaveLength(1)
  })

  it('exclui rascunho sem capa após confirmação e volta à lista', async () => {
    const api = mockProjects()
    const { user, router } = renderProjects(editPath)
    await user.click(await screen.findByRole('button', { name: 'Excluir projeto' }))
    const dialog = screen.getByRole('dialog', { name: 'Excluir projeto?' })
    expect(within(dialog).getByText(sample.title)).toBeVisible()
    expect(within(dialog).getByText('A exclusão é definitiva.')).toBeVisible()
    await user.click(within(dialog).getByRole('button', { name: 'Excluir projeto' }))
    expect(await screen.findByText('Projeto excluído.')).toBeVisible()
    expect(api.requests('DELETE', '/admin/projects/casa')).toHaveLength(1)
    expect(router.state.location.pathname).toBe('/admin/projects')
    await screen.findByRole('heading', { name: 'Projetos', level: 1 })
    expect(screen.queryByRole('heading', { name: sample.title })).toBeNull()
  })

  it('mostra a regra de exclusão quando o backend detecta mudança concorrente', async () => {
    const api = mockProjects()
    api.onRequest((url, options) => url.pathname.endsWith('/casa') && options.method === 'DELETE'
      ? problem(409, 'PROJECT_DELETE_NOT_ALLOWED') : undefined)
    const { user } = renderProjects(editPath)
    await user.click(await screen.findByRole('button', { name: 'Excluir projeto' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir projeto' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('apenas para rascunhos sem imagens')
    expect(screen.getByRole('dialog')).toBeVisible()
  })

  it('protege a edição e não inicia consulta privada para uma visita anônima', async () => {
    const api = mockProjects()
    api.expire()
    const { router } = renderProjects(editPath)
    expect(await screen.findByRole('heading', { name: 'Entrar no painel' })).toBeVisible()
    expect(router.state.location.state?.from).toBe(editPath)
    expect(api.requests('GET', '/admin/projects/casa')).toHaveLength(0)
  })

  it('revalida a sessão após 401 na edição e descarta consultas antigas', async () => {
    const api = mockProjects()
    api.onRequest((url, options) => {
      if (url.pathname.endsWith('/casa') && options.method === 'PATCH') {
        api.expire()
        return problem(401, 'AUTHENTICATION_REQUIRED')
      }
    })
    const { client, user } = renderProjects(editPath)
    fireEvent.change(await screen.findByRole('textbox', { name: 'Título' }), { target: { value: 'Outro título' } })
    let finish!: (value: string) => void
    const key = [...adminCacheKey, 'pendente']
    const pending = client.fetchQuery({ queryKey: key, queryFn: ({ signal }) => {
      signal.throwIfAborted()
      return new Promise<string>((resolve) => { finish = resolve })
    } }).catch(() => undefined)
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByRole('heading', { name: 'Entrar no painel' })).toBeVisible()
    await act(async () => { finish('privado'); await pending })
    expect(client.getQueryData(key)).toBeUndefined()
    expect(client.getQueryData(projectKeys.detail(sample.id))).toBeUndefined()
  })

  it('não repovoa o cache quando uma escrita termina após logout', async () => {
    const api = mockProjects()
    let finish!: (response: Response) => void
    api.onRequest((url, options) => url.pathname.endsWith('/casa') && options.method === 'PATCH'
      ? new Promise((resolve) => { finish = resolve }) : undefined)
    const { client, user } = renderProjects(editPath)
    fireEvent.change(await screen.findByRole('textbox', { name: 'Título' }), { target: { value: 'Outro título' } })
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => expect(api.requests('PATCH', '/admin/projects/casa')).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Minha conta' }))
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    await act(async () => finish(Response.json({ data: { ...sample, title: 'Outro título' } })))
    expect(client.getQueryData(projectKeys.detail(sample.id))).toBeUndefined()
    expect(screen.queryByRole('textbox', { name: 'Título' })).toBeNull()
  })
})
