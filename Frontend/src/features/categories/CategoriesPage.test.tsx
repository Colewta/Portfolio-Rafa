import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockProjects, problem, renderProjects, sample } from '../projects/projects.test-fixture'
import type { AdminCategory } from './categoryContract'
import { categoryKeys } from './categoryQueries'

const route = '/admin/categories'
const timestamp = '2026-12-13T12:00:00.000Z'
const used: AdminCategory = {
  ...sample.category, description: 'Obras e estudos de arquitetura.', sortOrder: 1,
  projectCount: 3, publishedProjectCount: 1, createdAt: timestamp, updatedAt: timestamp,
}
const empty: AdminCategory = {
  ...used, id: 'empty-id', name: 'Urbanismo', slug: 'urbanismo', description: null,
  sortOrder: 2, projectCount: 0, publishedProjectCount: 0,
}

function fixture(initial = [used, empty]) {
  const api = mockProjects()
  const rows = initial.map((row) => ({ ...row }))
  let authenticated = true
  let intercept: ((path: string, options: RequestInit) => Response | Promise<Response> | undefined) | undefined
  api.onRequest((url, options) => {
    const path = url.pathname.replace('/api/v1', '')
    if (!path.startsWith(route)) return undefined
    if (!authenticated) return problem(401, 'AUTHENTICATION_REQUIRED')
    const override = intercept?.(path, options)
    if (override) return override
    const input = options.body ? JSON.parse(String(options.body)) : undefined
    if (path === route && options.method === 'POST') {
      const row = { ...empty, ...input, id: 'created-id', slug: input.slug ?? 'interiores', sortOrder: input.sortOrder ?? 0 }
      rows.push(row)
      return Response.json({ data: row }, { status: 201 })
    }
    if (path === route) return Response.json({ data: [...rows].sort((a, b) =>
      a.sortOrder - b.sortOrder || (a.slug > b.slug ? 1 : a.slug < b.slug ? -1 : 0),
    ) })
    if (path === route + '/reorder') {
      for (const item of input.items) {
        const row = rows.find(({ id }) => id === item.id)
        if (row) row.sortOrder = item.sortOrder
      }
      return new Response(null, { status: 204 })
    }
    const row = rows.find(({ id }) => path === route + '/' + id)
    if (!row) return problem(404, 'CATEGORY_NOT_FOUND')
    if (options.method === 'PATCH') Object.assign(row, input)
    if (options.method === 'DELETE') {
      if (row.projectCount) return problem(409, 'CATEGORY_IN_USE')
      rows.splice(rows.indexOf(row), 1)
      return new Response(null, { status: 204 })
    }
    return Response.json({ data: row })
  })
  return {
    ...api, rows,
    expire: () => { authenticated = false; api.expire() },
    intercept: (handler: typeof intercept) => { intercept = handler },
  }
}

function list() { return screen.getByRole('list', { name: 'Lista de categorias' }) }
function dialog() { return screen.getByRole('dialog') }

describe('categorias administrativas', () => {
  it('mostra totais reais, descrição e indisponibilidade de exclusão quando em uso', async () => {
    fixture()
    renderProjects(route)
    await screen.findByRole('heading', { name: used.name })
    expect(screen.getByText('3 projetos · 1 publicado')).toBeVisible()
    expect(screen.getByText(used.description!)).toBeVisible()
    const totals = within(screen.getByLabelText('Resumo das categorias')).getAllByRole('definition')
    expect(totals.map((value) => value.textContent)).toEqual(['2', '3', '1'])
    expect(screen.getByText(/exclusão indisponível/i)).toBeVisible()
  })

  it('abre a listagem existente com o slug e sem filtro de status', async () => {
    const api = fixture()
    const { user, router } = renderProjects(route)
    await screen.findByRole('heading', { name: used.name })
    await user.click(within(list()).getAllByRole('link', { name: 'Visualizar projetos' })[0])
    await screen.findByRole('heading', { name: sample.title })
    expect(router.state.location.search).toBe('?category=arquitetura')
    expect(api.requests('GET', '/admin/projects').some(([url]) => url.includes('category=arquitetura') && !url.includes('status='))).toBe(true)
  })

  it('distingue erro de lista vazia e permite tentar novamente', async () => {
    const api = fixture([])
    api.intercept((path) => path === route ? problem(400, 'VALIDATION_ERROR') : undefined)
    const { user } = renderProjects(route)
    expect(await screen.findByRole('alert')).toHaveTextContent('Revise os campos')
    api.intercept(undefined)
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('Nenhuma categoria cadastrada')).toBeVisible()
  })

  it('valida nome e cria sem slug explícito, atualizando também as opções do projeto', async () => {
    const api = fixture()
    const { user } = renderProjects(route)
    await user.click(await screen.findByRole('button', { name: 'Nova categoria' }))
    await user.click(within(dialog()).getByRole('button', { name: 'Criar categoria' }))
    expect(await screen.findByText('Informe o nome da categoria.')).toBeVisible()
    const form = within(dialog())
    fireEvent.change(form.getByRole('textbox', { name: /Nome/ }), { target: { value: '  Interiores  ' } })
    await user.click(form.getByRole('button', { name: 'Criar categoria' }))
    expect(await screen.findByText('Categoria criada.')).toBeVisible()
    expect(JSON.parse(String(api.requests('POST', route)[0][1].body))).toEqual({ name: 'Interiores' })
    expect(screen.getByText('/interiores')).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'Projetos' }))
    await user.click(await screen.findByRole('link', { name: 'Novo projeto' }))
    expect(await screen.findByRole('option', { name: 'Interiores' })).toBeInTheDocument()
  })

  it('impede criação duplicada e mantém formulário aberto no conflito de slug', async () => {
    const api = fixture()
    let complete!: (response: Response) => void
    api.intercept((path, options) => path === route && options.method === 'POST'
      ? new Promise((resolve) => { complete = resolve }) : undefined)
    const { user } = renderProjects(route)
    await user.click(await screen.findByRole('button', { name: 'Nova categoria' }))
    fireEvent.change(within(dialog()).getByRole('textbox', { name: /Nome/ }), { target: { value: 'Outro nome' } })
    fireEvent.change(within(dialog()).getByRole('textbox', { name: /Slug/ }), { target: { value: 'urbanismo' } })
    const button = within(dialog()).getByRole('button', { name: 'Criar categoria' })
    await user.click(button)
    fireEvent.submit(button.closest('form')!)
    await waitFor(() => expect(api.requests('POST', route)).toHaveLength(1))
    await act(async () => complete(problem(409, 'CATEGORY_SLUG_CONFLICT')))
    expect(await within(dialog()).findByText(/Já existe uma categoria/)).toBeVisible()
    expect(within(dialog()).getByRole('textbox', { name: /Slug/ })).toHaveValue('urbanismo')
  })

  it('carrega o detalhe, envia PATCH parcial com null e preserva o slug ao renomear', async () => {
    const api = fixture()
    const { user } = renderProjects(route)
    await user.click(await screen.findByRole('button', { name: 'Editar Arquitetura' }))
    const name = await within(dialog()).findByRole('textbox', { name: /Nome/ })
    expect(name).toHaveValue(used.name)
    fireEvent.change(name, { target: { value: 'Arquitetura residencial' } })
    fireEvent.change(within(dialog()).getByRole('textbox', { name: /Descrição/ }), { target: { value: '' } })
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByText('Categoria atualizada.')).toBeVisible()
    expect(JSON.parse(String(api.requests('PATCH', route + '/' + used.id)[0][1].body)))
      .toEqual({ name: 'Arquitetura residencial', description: null })
    expect(screen.getByText('/arquitetura')).toBeVisible()
    expect(api.requests('GET', route + '/' + used.id)).toHaveLength(1)
  })

  it('avisa sobre alteração do slug e protege a edição em cancelamento', async () => {
    fixture()
    const { user } = renderProjects(route)
    await user.click(await screen.findByRole('button', { name: 'Editar Arquitetura' }))
    const slug = await within(dialog()).findByRole('textbox', { name: /Slug/ })
    fireEvent.change(slug, { target: { value: 'projetos-arq' } })
    expect(within(dialog()).getByText(/URLs e filtros compartilhados/)).toBeVisible()
    await user.click(within(dialog()).getByRole('button', { name: 'Cancelar' }))
    await user.click(within(dialog()).getByRole('button', { name: 'Continuar editando' }))
    expect(slug).toHaveValue('projetos-arq')
    await user.click(within(dialog()).getByRole('button', { name: 'Salvar alterações' }))
    await screen.findByText('/projetos-arq')
    expect(within(list()).getAllByRole('link', { name: 'Visualizar projetos' })[0])
      .toHaveAttribute('href', '/admin/projects?category=projetos-arq')
  })

  it('bloqueia exclusão em uso, cancela e exclui uma categoria vazia após confirmar', async () => {
    const api = fixture()
    const { user } = renderProjects(route)
    expect(await screen.findByText(/exclusão indisponível/i)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Excluir Arquitetura' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Excluir Urbanismo' }))
    await user.click(within(dialog()).getByRole('button', { name: 'Cancelar' }))
    expect(api.requests('DELETE', route + '/' + empty.id)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Excluir Urbanismo' }))
    await user.click(within(dialog()).getByRole('button', { name: 'Excluir categoria' }))
    expect(await screen.findByText('Categoria excluída.')).toBeVisible()
    expect(screen.queryByRole('heading', { name: empty.name })).toBeNull()
  })

  it('trata 409 quando a categoria recebe um vínculo antes da confirmação', async () => {
    const api = fixture()
    const { user } = renderProjects(route)
    await user.click(await screen.findByRole('button', { name: 'Excluir Urbanismo' }))
    api.rows[1].projectCount = 1
    await user.click(within(dialog()).getByRole('button', { name: 'Excluir categoria' }))
    expect(await within(dialog()).findByText(/A categoria tem projetos associados/)).toBeVisible()
    expect(within(dialog()).getByRole('button', { name: 'Excluir categoria' })).toBeDisabled()
    expect(screen.getByText('1 projeto · 0 publicados')).toBeInTheDocument()
  })

  it('move por teclado, cancela e só persiste ao salvar', async () => {
    const api = fixture()
    const { user } = renderProjects(route)
    await user.click(await screen.findByRole('button', { name: 'Reordenar' }))
    screen.getByRole('button', { name: 'Mover Urbanismo para cima' }).focus()
    await user.keyboard('{Enter}')
    expect(within(list()).getAllByRole('listitem')[0]).toHaveTextContent(empty.name)
    await user.click(screen.getByRole('button', { name: 'Cancelar reordenação' }))
    expect(within(list()).getAllByRole('listitem')[0]).toHaveTextContent(used.name)
    expect(api.requests('PATCH', route + '/reorder')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Reordenar' }))
    await user.click(screen.getByRole('button', { name: 'Mover Urbanismo para cima' }))
    await user.click(screen.getByRole('button', { name: 'Salvar ordem' }))
    expect(await screen.findByText('Ordem das categorias atualizada.')).toBeVisible()
    expect(api.requests('PATCH', route + '/reorder')).toHaveLength(1)
    expect(within(list()).getAllByRole('listitem')[0]).toHaveTextContent(empty.name)
  })

  it('reordena por arraste mesmo quando a prioridade original está empatada', async () => {
    const api = fixture([{ ...used, sortOrder: 0 }, { ...empty, sortOrder: 0 }])
    const { user } = renderProjects(route)
    await user.click(await screen.findByRole('button', { name: 'Reordenar' }))
    const [first, second] = within(list()).getAllByRole('listitem')
    const data = new Map<string, string>()
    const dataTransfer = { types: ['application/x-portfolio-category'], setData: data.set.bind(data), getData: data.get.bind(data) }
    fireEvent.dragStart(second, { dataTransfer })
    fireEvent.dragOver(first, { dataTransfer })
    fireEvent.drop(first, { dataTransfer })
    expect(within(list()).getAllByRole('listitem')[0]).toHaveTextContent(empty.name)
    await user.click(screen.getByRole('button', { name: 'Salvar ordem' }))
    expect(await screen.findByText('Ordem das categorias atualizada.')).toBeVisible()
    expect(JSON.parse(String(api.requests('PATCH', route + '/reorder')[0][1].body)))
      .toEqual({ items: [{ id: used.id, sortOrder: 1 }] })
  })


  it('preserva a ordem proposta em falha e permite restaurar o servidor', async () => {
    const api = fixture()
    api.intercept((path) => path.endsWith('/reorder') ? problem(409, 'CONCURRENT_CONTENT_CHANGE') : undefined)
    const { user } = renderProjects(route)
    await user.click(await screen.findByRole('button', { name: 'Reordenar' }))
    await user.click(screen.getByRole('button', { name: 'Mover Arquitetura para baixo' }))
    await user.click(screen.getByRole('button', { name: 'Salvar ordem' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('mudaram em outra operação')
    expect(within(list()).getAllByRole('listitem')[0]).toHaveTextContent(empty.name)
    await user.click(screen.getByRole('button', { name: 'Restaurar ordem do servidor' }))
    await waitFor(() => expect(within(list()).getAllByRole('listitem')[0]).toHaveTextContent(used.name))
  })

  it('protege a rota e limpa o cache quando a sessão expira durante uma escrita', async () => {
    const api = fixture()
    const { user, client } = renderProjects(route)
    await user.click(await screen.findByRole('button', { name: 'Nova categoria' }))
    fireEvent.change(within(dialog()).getByRole('textbox', { name: /Nome/ }), { target: { value: 'Nova área' } })
    api.expire()
    await user.click(within(dialog()).getByRole('button', { name: 'Criar categoria' }))
    expect(await screen.findByRole('heading', { name: 'Entrar no painel' })).toBeVisible()
    expect(client.getQueryData(categoryKeys.list)).toBeUndefined()
  })

  it('redireciona visitas anônimas sem carregar dados privados', async () => {
    const api = fixture()
    api.expire()
    const { router } = renderProjects(route)
    expect(await screen.findByRole('heading', { name: 'Entrar no painel' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/admin/login')
    expect(api.requests('GET', route)).toHaveLength(0)
  })
})
