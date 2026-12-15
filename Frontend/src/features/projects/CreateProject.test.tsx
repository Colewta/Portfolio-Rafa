import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { managedImage, pngFile, stubUploads } from '../media/media.test-fixture'
import type { MockUpload } from '../media/media.test-fixture'
import type { GalleryImage, ImageMetadata } from '../media/mediaContract'
import { category, mockProjects, problem, renderProjects, sample } from './projects.test-fixture'

const route = '/admin/projects/new'
const galleryTab = /^Galeria de imagens/
const postPath = '/admin/projects'
type TransportMetadata = ImageMetadata & { clientId: string }

function creationFixture() {
  const api = mockProjects([])
  const transport = stubUploads()
  const gallery: GalleryImage[] = []
  let failure: ((path: string, method: string) => Response | undefined) | undefined
  api.onRequest((url, options) => {
    const path = url.pathname.replace('/api/v1', '')
    const method = options.method ?? 'GET'
    const overridden = failure?.(path, method)
    if (overridden) return overridden
    if (path.endsWith('/images') && method === 'GET') {
      return Response.json({ data: [...gallery].sort((a, b) => a.sortOrder - b.sortOrder) })
    }
    if (path.endsWith('/images/reorder')) {
      for (const item of JSON.parse(String(options.body)).items) gallery.find(({ id }) => id === item.id)!.sortOrder = item.sortOrder
      return new Response(null, { status: 204 })
    }
    if (path.endsWith('/cover')) {
      const image = gallery.find(({ id }) => id === JSON.parse(String(options.body)).imageId)!
      gallery.forEach((item) => { item.isCover = item.id === image.id })
      return Response.json({ data: image })
    }
    return undefined
  })

  function commit(request: MockUpload) {
    const metadata = JSON.parse(String(request.body!.get('metadata'))) as TransportMetadata[]
    const images = metadata.map((item, index) => ({
      ...managedImage(item.clientId, item.caption ?? item.alt, gallery.length + index),
      ...item, id: item.clientId,
    }))
    gallery.push(...images)
    return images
  }

  return {
    api, gallery, transport, commit,
    failure: (handler: typeof failure) => { failure = handler },
    async batch(index: number) {
      return waitFor(() => {
        expect(transport.requests[index]).toBeDefined()
        return transport.requests[index]
      }, { timeout: 3000 })
    },
  }
}

function button(name: string) {
  return screen.getByRole('button', { name })
}

async function fill() {
  await screen.findByRole('option', { name: category.name })
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Casa do Pátio' } })
  fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: category.id } })
}

async function choose(user: ReturnType<typeof renderProjects>['user'], names: string[]) {
  await user.click(await screen.findByRole('tab', { name: galleryTab }))
  const files = names.map(pngFile)
  fireEvent.change(screen.getByLabelText('Selecionar imagens'), { target: { files } })
  await screen.findByText(names.length + (names.length === 1 ? ' arquivo' : ' arquivos'))
  return screen.getAllByRole('textbox', { name: /Texto alternativo de/ })
}

function describeFiles(inputs: HTMLElement[]) {
  inputs.forEach((input, index) => fireEvent.change(input, { target: { value: 'Imagem ' + (index + 1) } }))
}

describe('Criação integrada', () => {
  it('prepara prévias antes de criar, alterna abas e conserva capa, ordem e metadados', async () => {
    const { api, transport } = creationFixture()
    const { user } = renderProjects(route)
    const rows = await choose(user, ['planta.png', 'fachada.png'])
    describeFiles(rows)
    await waitFor(() => expect(transport.make).toHaveBeenCalledTimes(2))
    await user.click(screen.getAllByRole('button', { name: 'Usar como capa' })[0])
    await user.click(button('Mover planta.png para baixo'))
    expect(screen.getByText('Capa escolhida', { selector: 'span' }).closest('li')).toHaveTextContent('planta.png')
    await user.click(button('Remover capa'))
    expect(screen.queryByRole('button', { name: 'Remover capa' })).toBeNull()
    await user.click(screen.getAllByRole('button', { name: 'Usar como capa' })[0])
    expect(screen.getByText('Capa escolhida', { selector: 'span' }).closest('li')).toHaveTextContent('fachada.png')
    await user.click(screen.getByRole('tab', { name: 'Informações gerais' }))
    await fill()
    await user.click(screen.getByRole('tab', { name: galleryTab }))
    expect(screen.getByLabelText('Texto alternativo de planta.png')).toHaveValue('Imagem 1')
    expect(screen.getByLabelText('Texto alternativo de fachada.png')).toHaveValue('Imagem 2')
    expect(api.requests('POST', postPath)).toHaveLength(0)
    expect(transport.requests).toHaveLength(0)
    await user.click(screen.getByRole('link', { name: 'Voltar aos projetos' }))
    await user.click(button('Descartar e sair'))
    await screen.findByRole('heading', { name: 'Projetos' })
    await waitFor(() => expect(transport.revoke).toHaveBeenCalledTimes(2))
  })

  it('valida toda a fila antes de criar o projeto', async () => {
    const { api } = creationFixture()
    const { user } = renderProjects(route)
    await fill()
    await choose(user, ['planta.png'])
    await user.click(button('Salvar como rascunho'))
    expect(await screen.findByText('Descreva a imagem no texto alternativo.')).toBeVisible()
    expect(api.requests('POST', postPath)).toHaveLength(0)
  })

  it('publica depois de dois lotes e grava a capa por identificador mesmo com nomes iguais', async () => {
    const fixture = creationFixture()
    const { api } = fixture
    const { user, router, client } = renderProjects(route)
    client.setQueryData(['public', 'home'], { projects: [] })
    await fill()
    describeFiles(await choose(user, ['igual.png', 'igual.png', 'dois.png', 'tres.png', 'quatro.png']))
    await user.click(screen.getAllByRole('button', { name: 'Usar como capa' })[1])
    await user.click(screen.getAllByRole('button', { name: 'Mover igual.png para cima' })[1])
    await user.click(button('Publicar projeto'))
    const first = await fixture.batch(0)
    const createdId = JSON.parse(String(api.requests('POST', postPath)[0][1].body)).clientId
    const projectPath = postPath + '/' + createdId
    expect(first.body?.getAll('files')).toHaveLength(4)
    expect(api.requests('POST', projectPath + '/publish')).toHaveLength(0)
    act(() => first.processing())
    expect(await screen.findByText('Servidor processando e confirmando o lote')).toBeVisible()
    const firstImages = fixture.commit(first)
    expect(firstImages.map(({ alt }) => alt)).toEqual(['Imagem 2', 'Imagem 1', 'Imagem 3', 'Imagem 4'])
    expect(new Set(firstImages.map(({ id }) => id)).size).toBe(4)
    act(() => first.respond(201, { data: firstImages }))
    const second = await fixture.batch(1)
    expect(second.body?.getAll('files')).toHaveLength(1)
    expect(api.requests('PUT', projectPath + '/cover')).toHaveLength(0)
    act(() => second.respond(201, { data: fixture.commit(second) }))
    expect(await screen.findByText('Projeto publicado.')).toBeVisible()
    await waitFor(() => expect(router.state.location.pathname).toBe(projectPath))
    expect(fixture.gallery.find(({ isCover }) => isCover)?.id).toBe(firstImages[0].id)
    expect(api.requests('POST', projectPath + '/publish')).toHaveLength(1)
    expect(client.getQueryState(['public', 'home'])?.isInvalidated).toBe(true)
    await waitFor(() => expect(fixture.transport.revoke).toHaveBeenCalledTimes(5))
  })

  it('mantém lotes confirmados e retoma apenas arquivos pendentes no mesmo rascunho', async () => {
    const fixture = creationFixture()
    const { user } = renderProjects(route)
    await fill()
    describeFiles(await choose(user, ['a.png', 'b.png', 'c.png', 'd.png', 'e.png']))
    await user.click(button('Publicar projeto'))
    const first = await fixture.batch(0)
    act(() => first.respond(201, { data: fixture.commit(first) }))
    const second = await fixture.batch(1)
    const uncertain = JSON.parse(String(second.body?.get('metadata'))) as TransportMetadata[]
    act(() => second.dispatchEvent(new ProgressEvent('error')))
    await screen.findByText('O rascunho foi salvo. Confira a fila de imagens antes de continuar.')
    const id = JSON.parse(String(fixture.api.requests('POST', postPath)[0][1].body)).clientId
    expect(fixture.api.requests('POST', postPath + '/' + id + '/publish')).toHaveLength(0)
    await user.click(button('Liberar reenvio'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Conferi a galeria' }))
    await user.click(button('Salvar como rascunho'))
    const retry = await fixture.batch(2)
    expect(retry.body?.getAll('files')).toHaveLength(1)
    expect(JSON.parse(String(retry.body?.get('metadata')))).toEqual(uncertain)
    act(() => retry.respond(201, { data: fixture.commit(retry) }))
    await screen.findByText('Rascunho criado.')
    expect(fixture.gallery).toHaveLength(5)
    expect(fixture.api.requests('POST', postPath)).toHaveLength(1)
  })

  it('confere as imagens de uma resposta perdida antes de autorizar nova publicação', async () => {
    const fixture = creationFixture()
    const { user } = renderProjects(route)
    await fill()
    describeFiles(await choose(user, ['recebida.png']))
    await user.click(button('Publicar projeto'))
    const request = await fixture.batch(0)
    fixture.commit(request)
    act(() => request.dispatchEvent(new ProgressEvent('error')))
    await screen.findByText(/1 confirmadas/)
    expect(fixture.gallery).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Liberar reenvio' })).toBeNull()
    await user.click(button('Publicar projeto'))
    await screen.findByText('Projeto publicado.')
    expect(fixture.transport.requests).toHaveLength(1)
    expect(fixture.api.requests('POST', postPath)).toHaveLength(1)
  })

  it('reconciliada a galeria, repete apenas a capa que falhou', async () => {
    const fixture = creationFixture()
    const { user } = renderProjects(route)
    fixture.failure((path, method) => path.endsWith('/cover') && method === 'PUT' ? problem(409, 'IMAGE_COVER_CONFLICT') : undefined)
    await fill()
    describeFiles(await choose(user, ['capa.png']))
    await user.click(button('Usar como capa'))
    await user.click(button('Publicar projeto'))
    const upload = await fixture.batch(0)
    act(() => upload.respond(201, { data: fixture.commit(upload) }))
    await waitFor(() => expect(button('Publicar projeto')).toBeEnabled())
    const id = JSON.parse(String(fixture.api.requests('POST', postPath)[0][1].body)).clientId
    expect(fixture.api.requests('POST', postPath + '/' + id + '/publish')).toHaveLength(0)
    fixture.failure(undefined)
    await user.click(button('Publicar projeto'))
    await screen.findByText('Projeto publicado.')
    expect(fixture.gallery[0].isCover).toBe(true)
    expect(fixture.api.requests('PUT', postPath + '/' + id + '/cover')).toHaveLength(2)
    expect(fixture.transport.requests).toHaveLength(1)
  })

  it('recupera a criação por identificador depois de perder a resposta do POST', async () => {
    const api = mockProjects([])
    let created: typeof sample
    api.onRequest((url, options) => {
      if (options.method === 'POST' && url.pathname.endsWith(postPath)) {
        const input = JSON.parse(String(options.body))
        created = { ...sample, id: input.clientId, title: input.title, category,
          location: null, year: null, summary: null, description: null }
        return problem(503, 'SERVICE_UNAVAILABLE')
      }
      if (created && url.pathname.endsWith('/' + created.id)) return Response.json({ data: created })
      return undefined
    })
    const { user, router } = renderProjects(route)
    await fill()
    await user.click(button('Salvar como rascunho'))
    await screen.findByText('Rascunho criado.')
    expect(api.requests('POST', postPath)).toHaveLength(1)
    await waitFor(() => expect(router.state.location.pathname).toBe(postPath + '/' + created.id))
  })

  it('consulta o status e confirma a publicação mesmo quando perde a resposta', async () => {
    const api = mockProjects([])
    let project: typeof sample | undefined
    api.onRequest((url, options) => {
      if (options.method === 'POST' && url.pathname.endsWith(postPath)) {
        const input = JSON.parse(String(options.body))
        project = { ...sample, id: input.clientId, title: input.title, category,
          location: null, year: null, summary: null, description: null }
        return Response.json({ data: project }, { status: 201 })
      }
      if (project && url.pathname.endsWith('/' + project.id + '/publish')) {
        project.status = 'PUBLISHED'
        return problem(503, 'SERVICE_UNAVAILABLE')
      }
      if (project && url.pathname.endsWith('/' + project.id)) return Response.json({ data: project })
      return undefined
    })
    const { user, router } = renderProjects(route)
    await fill()
    await user.click(button('Publicar projeto'))
    await screen.findByText('Projeto publicado.')
    await waitFor(() => expect(router.state.location.pathname).toBe(postPath + '/' + project?.id))
    expect(api.requests('POST', postPath + '/' + project?.id + '/publish')).toHaveLength(1)
  })

  it('recupera a ordenação pendente sem mover imagens por nome ou repetir o upload', async () => {
    const fixture = creationFixture()
    const { user } = renderProjects(route)
    await fill()
    describeFiles(await choose(user, ['a.png', 'b.png', 'c.png', 'd.png', 'e.png']))
    await user.click(button('Salvar como rascunho'))
    const first = await fixture.batch(0)
    act(() => first.respond(201, { data: fixture.commit(first) }))
    const second = await fixture.batch(1)
    act(() => second.respond(415, { error: { code: 'IMAGE_FORMAT_NOT_ALLOWED', message: 'Formato inválido' } }))
    await screen.findByText(/Confira a fila de imagens/)
    await user.click(button('Mover b.png para cima'))
    fixture.failure((path) => path.endsWith('/images/reorder') ? problem(409, 'CONCURRENT_CONTENT_CHANGE') : undefined)
    await user.click(button('Publicar projeto'))
    const last = await fixture.batch(2)
    act(() => last.respond(201, { data: fixture.commit(last) }))
    await screen.findByText(/Não foi possível salvar a ordem/)
    const id = JSON.parse(String(fixture.api.requests('POST', postPath)[0][1].body)).clientId
    expect(fixture.api.requests('POST', postPath + '/' + id + '/publish')).toHaveLength(0)
    fixture.failure(undefined)
    await user.click(button('Publicar projeto'))
    await screen.findByText('Projeto publicado.')
    expect(fixture.gallery.slice().sort((a, b) => a.sortOrder - b.sortOrder).map(({ alt }) => alt))
      .toEqual(['Imagem 2', 'Imagem 1', 'Imagem 3', 'Imagem 4', 'Imagem 5'])
    expect(fixture.transport.requests).toHaveLength(3)
  })

  it('interrompe o plano ao expirar a sessão durante um lote', async () => {
    const fixture = creationFixture()
    const { user } = renderProjects(route)
    await fill()
    describeFiles(await choose(user, ['a.png', 'b.png', 'c.png', 'd.png', 'e.png']))
    await user.click(button('Publicar projeto'))
    const upload = await fixture.batch(0)
    fixture.api.expire()
    act(() => upload.respond(401, { error: { code: 'AUTHENTICATION_REQUIRED', message: 'Sessão encerrada' } }))
    await screen.findByRole('heading', { name: 'Entrar no painel' })
    expect(fixture.transport.requests).toHaveLength(1)
    const id = JSON.parse(String(fixture.api.requests('POST', postPath)[0][1].body)).clientId
    expect(fixture.api.requests('POST', postPath + '/' + id + '/publish')).toHaveLength(0)
  })
})
