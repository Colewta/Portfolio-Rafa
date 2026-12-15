import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { mockProjects, problem, published, renderProjects, sample } from './projects.test-fixture'

beforeEach(() => localStorage.clear())

describe('listagem administrativa', () => {
  it('mostra a galeria, as capas administrativas e os estados dos projetos', async () => {
    mockProjects()
    renderProjects()
    const gallery = await screen.findByRole('list', { name: 'Galeria de projetos' })
    expect(within(gallery).getByRole('heading', { name: sample.title })).toBeVisible()
    expect(within(gallery).getByRole('img', { name: 'Sem capa' })).toBeVisible()
    expect(within(gallery).getByAltText('Fachada do pavilhão')).toHaveAttribute('src', '/api/v1/admin/media/cover/medium')
    expect(within(gallery).getByText('Publicado')).toBeVisible()
    fireEvent.error(within(gallery).getByAltText('Fachada do pavilhão'))
    expect(within(gallery).getByRole('img', { name: 'Capa indisponível' })).toBeVisible()
  })

  it('alterna para a tabela mantendo filtros e grava apenas a preferência visual', async () => {
    mockProjects()
    const { user, router } = renderProjects('/admin/projects?category=interiores&featured=true')
    await screen.findByRole('heading', { name: published.title })
    await user.click(screen.getByRole('button', { name: 'Tabela' }))
    const table = screen.getByRole('table', { name: 'Tabela de projetos' })
    expect(within(table).getByRole('rowheader', { name: /Pavilhão Norte/ })).toBeVisible()
    expect(table.querySelector('img')).toHaveAttribute('src', '/api/v1/admin/media/cover/thumbnail')
    expect(router.state.location.search).toContain('category=interiores')
    expect(localStorage.length).toBe(1)
    expect(localStorage.getItem('portfolio-project-view')).toBe('table')
  })

  it('mostra o vazio inicial com acesso ao cadastro', async () => {
    mockProjects([])
    renderProjects()
    expect(await screen.findByRole('heading', { name: 'Nenhum projeto cadastrado' })).toBeVisible()
    expect(screen.getAllByRole('link', { name: 'Novo projeto' })).toHaveLength(2)
  })

  it('mostra o vazio filtrado e limpa a URL', async () => {
    mockProjects()
    const { user, router } = renderProjects('/admin/projects?status=ARCHIVED')
    expect(await screen.findByRole('heading', { name: 'Nenhum projeto encontrado' })).toBeVisible()
    await user.click(screen.getAllByRole('button', { name: 'Limpar filtros' })[0])
    expect(await screen.findByRole('heading', { name: sample.title })).toBeVisible()
    expect(router.state.location.search).toBe('')
  })

  it('distingue erro de carregamento do vazio e permite tentar novamente', async () => {
    const api = mockProjects()
    api.onRequest((url) => url.pathname.endsWith('/projects') ? problem(400, 'VALIDATION_ERROR') : undefined)
    const { user } = renderProjects()
    expect(await screen.findByRole('alert')).toHaveTextContent('Revise os dados')
    expect(screen.queryByRole('heading', { name: /Nenhum projeto/ })).toBeNull()
    api.onRequest(undefined)
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByRole('heading', { name: sample.title })).toBeVisible()
  })

  it('pagina na API e retorna à primeira página ao mudar a ordenação', async () => {
    const api = mockProjects()
    const { user, router } = renderProjects('/admin/projects?limit=1')
    await screen.findByRole('heading', { name: sample.title })
    await user.click(screen.getByRole('button', { name: 'Próxima página' }))
    await screen.findByRole('heading', { name: published.title })
    expect(router.state.location.search).toContain('page=2')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ordenar por' }), 'title')
    await screen.findByRole('heading', { name: sample.title })
    const last = new URL(api.requests('GET', '/admin/projects').at(-1)![0], 'http://localhost')
    expect(last.searchParams.get('sort')).toBe('title')
    expect(last.searchParams.get('page')).toBe('1')
    expect(last.searchParams.get('limit')).toBe('1')
  })

  it('aplica debounce e mantém busca, filtros e ano na URL', async () => {
    const api = mockProjects()
    const { user, router } = renderProjects()
    await screen.findByRole('heading', { name: sample.title })
    const search = screen.getByRole('searchbox', { name: 'Pesquisar projetos' })
    fireEvent.change(search, { target: { value: 'Cas' } })
    fireEvent.change(search, { target: { value: 'Casa' } })
    expect(api.requests('GET', '/admin/projects')).toHaveLength(1)
    await waitFor(() => expect(router.state.location.search).toContain('search=Casa'))
    expect(api.requests('GET', '/admin/projects')).toHaveLength(2)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), 'arquitetura')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'DRAFT')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Destaque' }), 'false')
    fireEvent.change(screen.getByRole('textbox', { name: 'Ano' }), { target: { value: '2025' } })
    await waitFor(() => {
      const filters = new URLSearchParams(router.state.location.search)
      expect(Object.fromEntries(filters)).toMatchObject({
        page: '1', search: 'Casa', category: 'arquitetura', status: 'DRAFT', featured: 'false', year: '2025',
      })
    })
  })

  it('marca destaque pelo menu usando apenas featured', async () => {
    const api = mockProjects([sample])
    const { user } = renderProjects()
    await user.click(await screen.findByLabelText('Ações de Casa do Pátio'))
    await user.click(screen.getByRole('button', { name: 'Marcar como destaque' }))
    const dialog = screen.getByRole('dialog', { name: 'Marcar como destaque?' })
    await user.click(within(dialog).getByRole('button', { name: 'Marcar como destaque' }))
    expect(await screen.findByText('Projeto marcado como destaque.')).toBeVisible()
    expect(JSON.parse(api.requests('PATCH', '/admin/projects/casa')[0][1].body as string)).toEqual({ featured: true })
  })

  it('envia só a prioridade alterada na reordenação explícita', async () => {
    const api = mockProjects()
    const { user } = renderProjects('/admin/projects?limit=1')
    await user.click(await screen.findByRole('button', { name: 'Editar ordem manual' }))
    const field = screen.getByRole('textbox', { name: 'Prioridade de ' + sample.title })
    fireEvent.change(field, { target: { value: '5' } })
    await user.click(screen.getByRole('button', { name: 'Salvar ordem' }))
    expect(await screen.findByText('Ordem manual atualizada.')).toBeVisible()
    expect(JSON.parse(api.requests('PATCH', '/admin/projects/reorder')[0][1].body as string))
      .toEqual({ items: [{ id: sample.id, sortOrder: 5 }] })
    expect(await screen.findByRole('heading', { name: published.title })).toBeVisible()
  })

  it('pede confirmação antes de descartar prioridades ao fechar ou sair da página', async () => {
    const api = mockProjects()
    const { user, router } = renderProjects()
    await user.click(await screen.findByRole('button', { name: 'Editar ordem manual' }))
    const name = 'Prioridade de ' + sample.title
    const field = screen.getByRole('textbox', { name })
    await user.clear(field)
    await user.type(field, '5')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await screen.findByRole('dialog', { name: 'Descartar a reordenação?' })
    expect(screen.getByRole('button', { name: 'Continuar editando' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Continuar editando' }))
    expect(screen.getByRole('textbox', { name })).toHaveValue('5')
    await act(() => router.navigate('/admin/categories'))
    await screen.findByRole('dialog', { name: 'Descartar a reordenação?' })
    await user.click(screen.getByRole('button', { name: 'Descartar prioridades' }))
    await screen.findByRole('heading', { name: 'Categorias' })
    expect(api.requests('PATCH', '/admin/projects/reorder')).toHaveLength(0)
  })

  it('mantém o diálogo e as prioridades em caso de conflito de reordenação', async () => {
    const api = mockProjects()
    api.onRequest((url) => url.pathname.endsWith('/reorder') ? problem(409, 'CONCURRENT_CONTENT_CHANGE') : undefined)
    const { user } = renderProjects()
    await user.click(await screen.findByRole('button', { name: 'Editar ordem manual' }))
    const field = screen.getByRole('textbox', { name: 'Prioridade de ' + sample.title })
    fireEvent.change(field, { target: { value: '42' } })
    await user.click(screen.getByRole('button', { name: 'Salvar ordem' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('mudou em outra operação')
    expect(field).toHaveValue('42')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await screen.findByRole('dialog', { name: 'Descartar a reordenação?' })
    await user.click(screen.getByRole('button', { name: 'Descartar prioridades' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
