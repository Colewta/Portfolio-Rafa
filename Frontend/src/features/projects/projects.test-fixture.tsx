import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { createAppQueryClient } from '../../app/providers/queryClient'
import AdminRoutes from '../../app/router/AdminRoutes'
import type { Project, ProjectInput } from './projectContract'

export const category = { id: 'cat-1', name: 'Arquitetura', slug: 'arquitetura' }
export const otherCategory = { id: 'cat-2', name: 'Interiores', slug: 'interiores' }
const date = '2026-12-13T12:00:00.000Z'

export const sample: Project = {
  id: 'casa', title: 'Casa do Pátio', category, slug: 'casa-do-patio', status: 'DRAFT',
  summary: 'Uma casa entre jardins', description: 'Primeiro pavimento.\nSegundo pavimento.',
  year: 2025, location: 'São Paulo', featured: false, sortOrder: 0, imageCount: 0,
  coverImage: null, publishedAt: null, createdAt: date, updatedAt: date,
}

export const published: Project = {
  ...sample, id: 'pavilhao', title: 'Pavilhão Norte', slug: 'pavilhao-norte', status: 'PUBLISHED',
  sortOrder: 1, category: otherCategory, featured: true, year: 2023, publishedAt: date,
  imageCount: 1,
  coverImage: { id: 'cover', url: '/api/v1/admin/media/cover/large', alt: 'Fachada do pavilhão', variants: [
    { kind: 'thumbnail', url: '/api/v1/admin/media/cover/thumbnail', width: 480, height: 320 },
    { kind: 'medium', url: '/api/v1/admin/media/cover/medium', width: 1280, height: 854 },
  ] },
}

export function problem(status: number, code: string) {
  return Response.json({ error: { code, message: 'Prisma interno', requestId: 'request-test' } }, { status })
}

export function mockProjects(initial: Project[] = [sample, published], categoryList = [category, otherCategory]) {
  let authenticated = true
  const rows = initial.map((project) => ({ ...project }))
  let intercept: ((url: URL, options: RequestInit) => Response | Promise<Response> | undefined) | undefined
  const mock = vi.fn(async (href: string, options: RequestInit) => {
    const url = new URL(href, 'http://localhost')
    const path = url.pathname.replace('/api/v1', '')
    const admin = { id: 'admin-test', name: 'Rafaela Exemplo', email: 'example@example.test' }
    if (path === '/auth/me') return authenticated
      ? Response.json({ data: admin }) : problem(401, 'AUTHENTICATION_REQUIRED')
    if (path === '/auth/logout') {
      authenticated = false
      return Response.json({ data: null })
    }
    const overridden = intercept?.(url, options)
    if (overridden) return overridden
    if (!authenticated) return problem(401, 'AUTHENTICATION_REQUIRED')
    if (path === '/admin/categories') return Response.json({ data: categoryList.map((item) => ({
      ...item, description: null, sortOrder: 0, projectCount: 0, publishedProjectCount: 0, createdAt: date, updatedAt: date,
    })) })
    const [, , , id, action] = path.split('/')
    const input = typeof options.body === 'string' ? JSON.parse(options.body) : undefined
    if (id === 'reorder') {
      for (const item of input.items) {
        const row = rows.find((project) => project.id === item.id)
        if (row) row.sortOrder = item.sortOrder
      }
      return new Response(null, { status: 204 })
    }
    if (!id && options.method === 'POST') {
      const data = {
        ...sample, summary: null, location: null, year: null, description: null, ...input,
        id: input.clientId ?? 'novo-id', slug: input.slug ?? 'novo-projeto', category: categoryList.find((item) => item.id === input.categoryId),
      }
      rows.push(data)
      return Response.json({ data }, { status: 201 })
    }
    if (!id) {
      const page = Number(url.searchParams.get('page') ?? 1)
      const limit = Number(url.searchParams.get('limit') ?? 12)
      const search = url.searchParams.get('search')?.toLowerCase()
      const matches = rows.filter((row) =>
        (!search || [row.title, row.summary].some((text) => text?.toLowerCase().includes(search))) &&
        (!url.searchParams.has('category') || row.category.slug === url.searchParams.get('category')) &&
        (!url.searchParams.has('status') || row.status === url.searchParams.get('status')) &&
        (!url.searchParams.has('featured') || String(row.featured) === url.searchParams.get('featured')) &&
        (!url.searchParams.has('year') || String(row.year) === url.searchParams.get('year')),
      )
      const sort = url.searchParams.get('sort')
      matches.sort((left, right) => sort === 'title' ? left.title.localeCompare(right.title) : left.sortOrder - right.sortOrder)
      return Response.json({
        data: matches.slice((page - 1) * limit, page * limit),
        pagination: { page, limit, total: matches.length, totalPages: Math.ceil(matches.length / limit) },
      })
    }
    const row = rows.find((project) => project.id === id)
    if (!row) return problem(404, 'PROJECT_NOT_FOUND')
    if (options.method === 'DELETE') {
      rows.splice(rows.indexOf(row), 1)
      return new Response(null, { status: 204 })
    }
    if (options.method === 'PATCH') {
      const patch: Partial<ProjectInput> = input
      Object.assign(row, patch)
      if (patch.categoryId) row.category = categoryList.find((item) => item.id === patch.categoryId) ?? row.category
    }
    if (action) {
      row.status = action === 'publish' ? 'PUBLISHED' : action === 'archive' ? 'ARCHIVED' : 'DRAFT'
      row.publishedAt = action === 'publish' ? date : action === 'unpublish' ? null : row.publishedAt
    }
    return Response.json({ data: row })
  })
  vi.stubGlobal('fetch', mock)
  return {
    mock,
    expire: () => { authenticated = false },
    onRequest: (callback: typeof intercept) => { intercept = callback },
    requests: (method: string, path: string) => mock.mock.calls.filter(([url, options]) =>
      url.split('?')[0] === '/api/v1' + path && (options.method ?? 'GET') === method),
  }
}

export function renderProjects(path: string | string[] = '/admin/projects') {
  const client = createAppQueryClient()
  const router = createMemoryRouter([
    { path: '/admin/*', element: <AdminRoutes client={client} /> },
    { path: '/', element: <h1>Home provisória</h1> },
  ], { initialEntries: typeof path === 'string' ? [path] : path })
  const user = userEvent.setup()
  render(<RouterProvider router={router} />)
  return { client, router, user }
}
