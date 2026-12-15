import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderProjects, sample } from '../projects/projects.test-fixture'
import { mediaKeys } from './mediaQueries'
import { galleryFixture, managedImage, pngFile, screenPath, stubUploads } from './media.test-fixture'

async function select(count: number) {
  await screen.findByRole('heading', { name: 'A galeria ainda está vazia' })
  const files = Array.from({ length: count }, (_, index) => pngFile('planta-' + index + '.png'))
  fireEvent.change(screen.getByLabelText('Selecionar imagens'), { target: { files } })
  await screen.findByRole('heading', { name: 'Fila de upload' })
  return files
}

function describeFiles(files: File[]) {
  for (const [index, file] of files.entries()) {
    fireEvent.change(screen.getByRole('textbox', { name: 'Texto alternativo de ' + file.name }),
      { target: { value: 'Descrição ' + index } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Legenda de ' + file.name }),
      { target: { value: 'Planta ' + index } })
  }
}

function uploadButton() {
  return screen.getByRole('button', { name: 'Enviar imagens' })
}

describe('fila de upload', () => {
  it('adiciona arquivos por arraste, mostra rejeições e libera previews ao remover e limpar', async () => {
    const transport = stubUploads()
    galleryFixture([])
    const { user } = renderProjects(screenPath)
    await screen.findByRole('heading', { name: 'A galeria ainda está vazia' })
    const drop = (await screen.findByRole('heading', { name: 'Arraste suas imagens até aqui' })).parentElement!
    const files = [pngFile('uma.png'), pngFile('duas.png'), new File(['test'], 'texto.pdf', { type: 'application/pdf' })]
    fireEvent.dragOver(drop, { dataTransfer: { types: ['Files'], files } })
    expect(screen.getByRole('heading', { name: 'Solte para adicionar à fila' })).toBeVisible()
    fireEvent.drop(drop, { dataTransfer: { files } })
    expect(await screen.findByText('texto.pdf')).toBeVisible()
    expect(screen.getByText('Selecione arquivos JPEG, PNG ou WebP estáticos.')).toBeVisible()
    await waitFor(() => expect(transport.make).toHaveBeenCalledTimes(2))
    expect(transport.requests).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Remover da fila uma.png' }))
    await waitFor(() => expect(transport.revoke).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('button', { name: 'Limpar fila' }))
    await waitFor(() => expect(transport.revoke).toHaveBeenCalledTimes(2))
  })

  it('exige texto alternativo e protege a fila contra navegação acidental', async () => {
    const transport = stubUploads()
    galleryFixture([])
    const { user } = renderProjects(screenPath)
    const [file] = await select(1)
    await user.click(uploadButton())
    expect(screen.getByRole('textbox', { name: 'Texto alternativo de ' + file.name })).toHaveAccessibleDescription('Descreva a imagem no texto alternativo.')
    expect(transport.requests).toHaveLength(0)
    await user.click(screen.getByRole('link', { name: 'Informações gerais' }))
    const dialog = screen.getByRole('dialog', { name: 'Sair da galeria?' })
    await user.click(within(dialog).getByRole('button', { name: 'Continuar na galeria' }))
    expect(screen.getByText(file.name)).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'Informações gerais' }))
    await user.click(screen.getByRole('button', { name: 'Descartar e sair' }))
    expect(await screen.findByRole('textbox', { name: 'Título' })).toBeVisible()
    expect(transport.revoke).toHaveBeenCalledOnce()
  })

  it('envia FormData na ordem, divide 4 + 1 e separa progresso de confirmação', async () => {
    const transport = stubUploads()
    const api = galleryFixture([])
    const { user } = renderProjects(screenPath)
    const files = await select(5)
    describeFiles(files)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo para toda a fila' }), 'PLAN')
    const submit = uploadButton()
    await user.click(submit)
    fireEvent.submit(submit.closest('form')!)
    await waitFor(() => expect(transport.requests).toHaveLength(1))
    const [first] = transport.requests
    expect(first.withCredentials).toBe(true)
    expect(first.requestHeaders.has('Content-Type')).toBe(false)
    expect(first.body?.getAll('files').map((file) => (file as File).name)).toEqual(files.slice(0, 4).map(({ name }) => name))
    expect(JSON.parse(String(first.body?.get('metadata')))).toEqual(Array.from({ length: 4 }, (_, index) =>
      ({ type: 'PLAN', alt: 'Descrição ' + index, caption: 'Planta ' + index })))
    act(() => first.progress(25, 100))
    expect(screen.getByRole('progressbar', { name: 'Transferência do lote' })).toHaveAttribute('value', '25')
    expect(screen.getByText('Transferência total · 20%')).toBeVisible()
    act(() => first.processing())
    expect(screen.getByRole('progressbar', { name: 'Processamento sem estimativa' })).not.toHaveAttribute('value')
    expect(transport.requests).toHaveLength(1)
    const created = Array.from({ length: 4 }, (_, index) => managedImage('novo' + index, 'Imagem ' + index, index))
    api.images.push(...created)
    act(() => first.respond(201, { data: created }))
    await waitFor(() => expect(transport.requests).toHaveLength(2))
    expect(transport.requests[1].body?.getAll('files')).toHaveLength(1)
    const last = managedImage('novo4', 'Imagem 4', 4)
    api.images.push(last)
    act(() => transport.requests[1].respond(201, { data: [last] }))
    expect(await screen.findByText('5 imagens confirmadas.')).toBeVisible()
    expect(await screen.findByText('5 imagens')).toBeVisible()
    expect(transport.revoke).toHaveBeenCalledTimes(5)
  })

  it('preserva lote confirmado quando o seguinte falha e repete apenas o que falta', async () => {
    const transport = stubUploads()
    const api = galleryFixture([])
    const { user } = renderProjects(screenPath)
    const files = await select(5)
    describeFiles(files)
    await user.click(uploadButton())
    await waitFor(() => expect(transport.requests).toHaveLength(1))
    const created = Array.from({ length: 4 }, (_, index) => managedImage('enviada' + index, 'Enviada ' + index, index))
    api.images.push(...created)
    act(() => transport.requests[0].respond(201, { data: created }))
    await waitFor(() => expect(transport.requests).toHaveLength(2))
    act(() => transport.requests[1].respond(415, { error: { code: 'IMAGE_FORMAT_NOT_ALLOWED', requestId: 'test' } }))
    expect(await screen.findByRole('alert')).toHaveTextContent('servidor aceita JPEG')
    expect(await screen.findByText('4 imagens confirmadas.')).toBeVisible()
    await user.click(uploadButton())
    await waitFor(() => expect(transport.requests).toHaveLength(3))
    const uploaded = transport.requests[2].body?.getAll('files') as File[]
    expect(uploaded.map(({ name }) => name)).toEqual([files[4].name])
  })

  it('reconcilia o cancelamento e exige conferência explícita antes de reenviar', async () => {
    const transport = stubUploads()
    const api = galleryFixture([])
    const { user } = renderProjects(screenPath)
    const files = await select(1)
    describeFiles(files)
    await user.click(uploadButton())
    await waitFor(() => expect(transport.requests).toHaveLength(1))
    act(() => transport.requests[0].processing())
    api.images.push(managedImage('inserida', 'Possível resultado', 0))
    await user.click(screen.getByRole('button', { name: 'Cancelar envio' }))
    expect(await screen.findByText('Possível resultado')).toBeVisible()
    expect(await screen.findByRole('alert')).toHaveTextContent('Confira a galeria')
    expect(uploadButton()).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Liberar reenvio' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Liberar reenvio' }))
    await user.click(screen.getByRole('button', { name: 'Conferi a galeria' }))
    expect(uploadButton()).toBeEnabled()
    expect(transport.requests).toHaveLength(1)
  })

  it('expira a sessão após 401, limpa a galeria e não inicia o segundo lote', async () => {
    const transport = stubUploads()
    const api = galleryFixture([])
    const { user, client } = renderProjects(screenPath)
    const files = await select(5)
    describeFiles(files)
    await user.click(uploadButton())
    await waitFor(() => expect(transport.requests).toHaveLength(1))
    api.expire()
    act(() => transport.requests[0].respond(401, { error: { code: 'AUTHENTICATION_REQUIRED' } }))
    expect(await screen.findByRole('heading', { name: 'Entrar no painel' })).toBeVisible()
    expect(transport.requests).toHaveLength(1)
    expect(client.getQueryData(mediaKeys.gallery(sample.id))).toBeUndefined()
    expect(transport.revoke).toHaveBeenCalledTimes(5)
  })
})
