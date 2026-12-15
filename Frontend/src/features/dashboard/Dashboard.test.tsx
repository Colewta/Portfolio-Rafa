import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockInstitutional } from '../institutional/institutional.test-fixture'
import { problem, published, renderProjects, sample } from '../projects/projects.test-fixture'
import { projectKeys } from '../projects/projectQueries'

function metric(label: string) {
  return screen.getByRole('link', { name: label }).closest('div')?.querySelector('dd')
}

describe('Visão geral administrativa', () => {
  it('conta pelos metadados e pede uma lista limitada de últimas publicações', async () => {
    const data = [published, sample, { ...sample, id: 'archive', slug: 'arquivo', status: 'ARCHIVED' as const }]
    const projects = mockInstitutional()
    projects.override((path, _method, url) => {
      if (path !== '/admin/projects') return undefined
      const status = url.searchParams.get('status')
      const rows = status ? data.filter((project) => project.status === status) : data
      return Response.json({
        data: rows.slice(0, 1),
        pagination: { total: rows.length * 10, totalPages: 10, page: 1, limit: 1 },
      })
    })
    renderProjects('/admin')
    await screen.findByRole('heading', { name: 'Publicações recentes' })
    await waitFor(() => expect(metric('Total de projetos')).toHaveTextContent('30'))
    expect(metric('Publicados')).toHaveTextContent('10')
    expect(metric('Rascunhos')).toHaveTextContent('10')
    expect(metric('Arquivados')).toHaveTextContent('10')
    const distribution = screen.getByRole('region', { name: 'Distribuição dos projetos' })
    expect(within(distribution).getAllByText('10')).toHaveLength(3)
    const search = projects.requests('GET', '/admin/projects').map(([url]) => new URL(url, 'http://localhost').searchParams)
    expect(search.some((q) => q.get('sort') === 'newest' && q.get('limit') === '5' && q.get('status') === 'PUBLISHED')).toBe(true)
    expect(search.every((q) => Number(q.get('limit')) <= 5)).toBe(true)
  })

  it('mostra ausência de projetos e oferece a ação de cadastro', async () => {
    const api = mockInstitutional()
    api.override((path) => path === '/admin/projects' ? Response.json({
      data: [], pagination: { page: 1, limit: 5, total: 0, totalPages: 0 },
    }) : undefined)
    const { user, router } = renderProjects('/admin')
    expect(await screen.findByText(/Nenhum projeto publicado/)).toBeVisible()
    expect(metric('Total de projetos')).toHaveTextContent('0')
    await user.click(screen.getByRole('link', { name: 'Novo projeto' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/projects/new'))
  })

  it('apresenta falha no total consultado e mantém os demais blocos disponíveis', async () => {
    const api = mockInstitutional()
    api.override((path, _method, url) => path === '/admin/projects' && url.searchParams.get('status') === 'DRAFT' ? problem(403, 'UNTRUSTED_ORIGIN') : undefined)
    renderProjects('/admin')
    expect(await screen.findByText('Alguns totais estão indisponíveis.')).toBeVisible()
    expect(metric('Rascunhos')).toHaveTextContent('Indisponível')
    expect(metric('Total de projetos')).toHaveTextContent('2')
    expect(screen.getByText(/A distribuição precisa das três contagens/)).toBeVisible()
  })

  it('vincula o projeto publicado à edição e carrega apenas sua miniatura administrativa', async () => {
    mockInstitutional()
    const { user, router } = renderProjects('/admin')
    const project = await screen.findByRole('link', { name: /Pavilhão Norte/ })
    expect(project).toHaveAttribute('href', '/admin/projects/pavilhao')
    expect(project.querySelector('img')).toHaveAttribute('src', '/api/v1/admin/media/cover/thumbnail')
    const quick = screen.getByRole('region', { name: 'Ações rápidas' })
    expect(within(quick).getByRole('link', { name: 'Organizar categorias' })).toHaveAttribute('href', '/admin/categories')
    expect(within(quick).getByRole('link', { name: 'Redes sociais' })).toHaveAttribute('href', '/admin/social-links')
    await user.click(project)
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/projects/pavilhao'))
  })

  it('deriva o checklist dos dados e distingue campos opcionais e pendentes', async () => {
    mockInstitutional({ profile: { displayName: 'Rafaela', biography: 'Biografia', publicEmail: 'contato@example.test' },
      site: { heroTitle: 'Arquitetura', heroSubtitle: 'Projetos' } })
    renderProjects('/admin')
    const list = within(await screen.findByRole('region', { name: 'Preparação do portfólio' }))
    const entry = (name: string) => list.getByRole('link', { name }).closest('li')
    await waitFor(() => expect(entry('Nome profissional')).toHaveTextContent('Preenchido'))
    expect(entry('Capas dos destaques')).toHaveTextContent('primeiros cinco')
    expect(entry('Título e subtítulo da Home')).toHaveTextContent('Preenchido')
    expect(entry('Título e descrição de SEO')).toHaveTextContent('Pendente')
    expect(entry('Serviços')).toHaveTextContent('Opcional')
    expect(entry('Redes sociais')).toHaveTextContent('Opcional')
  })

  it('atualiza a distribuição ao invalidar a família de listagens dos projetos', async () => {
    const api = mockInstitutional()
    let publishCount = 1
    api.override((path, _method, url) => {
      if (path !== '/admin/projects' || url.searchParams.get('status') !== 'PUBLISHED') return undefined
      return Response.json({ data: publishCount ? [published] : [], pagination: { page: 1, limit: 5, total: publishCount, totalPages: publishCount } })
    })
    const { client } = renderProjects('/admin')
    await screen.findByRole('link', { name: /Pavilhão Norte/ })
    publishCount = 0
    await act(() => client.invalidateQueries({ queryKey: projectKeys.lists }))
    await waitFor(() => expect(metric('Publicados')).toHaveTextContent('0'))
    expect(screen.getByText(/Nenhum projeto publicado/)).toBeVisible()
  })

  it('só consulta métricas depois de confirmar a sessão', async () => {
    const api = mockInstitutional()
    api.expire()
    const { router } = renderProjects('/admin')
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/login'))
    expect(api.requests('GET', '/admin/projects')).toHaveLength(0)
  })
})
