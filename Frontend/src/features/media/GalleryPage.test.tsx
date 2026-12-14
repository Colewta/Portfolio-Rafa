import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { problem, renderProjects, sample } from '../projects/projects.test-fixture'
import { mediaKeys } from './mediaQueries'
import { coverPath, floorPlan, galleryFixture, galleryPath, legacy, managedImage, patio, screenPath } from './media.test-fixture'

describe('galeria administrativa', () => {
  it('usa miniaturas privadas, mantém a capa marcada e exibe fallback após falha', async () => {
    galleryFixture()
    renderProjects(screenPath)
    const thumbnail = await screen.findByAltText(patio.alt)
    expect(thumbnail).toHaveAttribute('src', '/api/v1/admin/media/patio-img/thumbnail')
    expect(screen.getByText('Capa')).toBeVisible()
    expect(screen.getByText('Planta baixa')).toBeVisible()
    fireEvent.error(thumbnail)
    expect(screen.getByRole('img', { name: 'Prévia indisponível' })).toBeVisible()
  })

  it('diferencia galeria vazia de falha de carregamento', async () => {
    const api = galleryFixture([])
    api.intercept((url) => url.pathname.endsWith('/images') ? problem(400, 'VALIDATION_ERROR') : undefined)
    const { user } = renderProjects(screenPath)
    expect(await screen.findByRole('alert')).toHaveTextContent('Revise os campos')
    api.intercept(undefined)
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByRole('heading', { name: 'A galeria ainda está vazia' })).toBeVisible()
  })

  it('impede abrir a galeria de projeto inexistente', async () => {
    const api = galleryFixture()
    renderProjects('/admin/projects/inexistente/images')
    expect(await screen.findByRole('alert')).toHaveTextContent('Este projeto não está mais disponível.')
    expect(api.requests('GET', '/admin/projects/inexistente/images')).toHaveLength(0)
  })

  it('protege a rota antes de consultar imagens', async () => {
    const api = galleryFixture()
    api.expire()
    renderProjects(screenPath)
    expect(await screen.findByRole('heading', { name: 'Entrar no painel' })).toBeVisible()
    expect(api.requests('GET', galleryPath)).toHaveLength(0)
  })

  it('protege dados não salvos da edição ao abrir a galeria', async () => {
    galleryFixture()
    const { user } = renderProjects('/admin/projects/casa')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Título' }), { target: { value: 'Título em edição' } })
    await user.click(screen.getByRole('link', { name: 'Galeria de imagens' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Continuar editando' }))
    expect(screen.getByRole('textbox', { name: 'Título' })).toHaveValue('Título em edição')
    await user.click(screen.getByRole('link', { name: 'Galeria de imagens' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Descartar e sair' }))
    expect(await screen.findByRole('heading', { name: 'Imagens do projeto' })).toBeVisible()
  })

  it('abre variante large, navega, amplia e oferece original somente quando existe', async () => {
    const api = galleryFixture([patio, legacy])
    const { user } = renderProjects(screenPath)
    await user.click(await screen.findByRole('button', { name: 'Visualizar ' + patio.caption }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByAltText(patio.alt)).toHaveAttribute('src', '/api/v1/admin/media/patio-img/large')
    expect(within(dialog).getByRole('link', { name: 'Baixar original' })).toHaveAttribute('href', patio.original?.url)
    await user.click(within(dialog).getByRole('button', { name: 'Ampliar zoom' }))
    expect(within(dialog).getByText('150%')).toBeVisible()
    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    expect(within(dialog).getByAltText(legacy.alt)).toHaveAttribute('src', '/acervo/imagem.jpg')
    expect(within(dialog).queryByRole('link', { name: 'Baixar original' })).toBeNull()
    await waitFor(() => expect(api.requests('GET', galleryPath + '/' + legacy.id)).toHaveLength(1))
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('edita metadados parcialmente e limpa legenda com null', async () => {
    const api = galleryFixture()
    const { user } = renderProjects(screenPath)
    const toggle = await screen.findByLabelText('Ações de ' + patio.caption)
    await user.click(toggle)
    await user.click(within(toggle.closest('details')!).getByRole('button', { name: 'Editar informações' }))
    const description = await screen.findByRole('textbox', { name: 'Texto alternativo' })
    expect(description).toHaveValue(patio.alt)
    fireEvent.change(screen.getByRole('textbox', { name: 'Legenda' }), { target: { value: '' } })
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'PHOTOGRAPH')
    await user.click(screen.getByRole('button', { name: 'Salvar informações' }))
    expect(await screen.findByText('Informações da imagem atualizadas.')).toBeVisible()
    const [, options] = api.requests('PATCH', galleryPath + '/' + patio.id)[0]
    expect(JSON.parse(String(options.body))).toEqual({ caption: null, type: 'PHOTOGRAPH' })
  })

  it('pede confirmação para fechar a edição de informações alteradas', async () => {
    galleryFixture()
    const { user } = renderProjects(screenPath)
    const toggle = await screen.findByLabelText('Ações de ' + patio.caption)
    await user.click(toggle)
    await user.click(within(toggle.closest('details')!).getByRole('button', { name: 'Editar informações' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Texto alternativo' }), { target: { value: 'Novo texto' } })
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Continuar editando' }))
    expect(screen.getByRole('textbox', { name: 'Texto alternativo' })).toHaveValue('Novo texto')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Descartar e fechar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('substitui e limpa a capa pelos endpoints exclusivos', async () => {
    const api = galleryFixture()
    const { user } = renderProjects(screenPath)
    await user.click(await screen.findByLabelText('Ações de ' + floorPlan.caption))
    await user.click(screen.getByRole('button', { name: 'Definir como capa' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Definir como capa' }))
    expect(await screen.findByText('Capa atualizada.')).toBeVisible()
    expect(screen.getAllByText('Capa')).toHaveLength(1)
    expect(within(screen.getAllByRole('listitem')[1]).getByText('Capa')).toBeVisible()
    expect(JSON.parse(String(api.requests('PUT', coverPath)[0][1].body))).toEqual({ imageId: floorPlan.id })
    await user.click(screen.getByLabelText('Ações de ' + floorPlan.caption))
    await user.click(screen.getByRole('button', { name: 'Remover marcação de capa' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover marcação de capa' }))
    expect(await screen.findByText('Marcação de capa removida.')).toBeVisible()
    expect(screen.queryByText('Capa')).toBeNull()
  })

  it('cancela a exclusão e só remove uma capa após confirmação da API', async () => {
    const api = galleryFixture()
    const { user } = renderProjects(screenPath)
    async function dialog() {
      const toggle = await screen.findByLabelText('Ações de ' + patio.caption)
      await user.click(toggle)
      await user.click(within(toggle.closest('details')!).getByRole('button', { name: 'Excluir imagem' }))
      return screen.getByRole('dialog', { name: 'Excluir imagem?' })
    }
    const confirm = await dialog()
    expect(within(confirm).getByText(/ficará sem capa/)).toBeVisible()
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }))
    expect(api.requests('DELETE', galleryPath + '/' + patio.id)).toHaveLength(0)
    await user.click(within(await dialog()).getByRole('button', { name: 'Excluir imagem' }))
    expect(await screen.findByText('Imagem excluída da galeria.')).toBeVisible()
    expect(screen.queryByText('Capa')).toBeNull()
    expect(await screen.findByText('1 imagem')).toBeVisible()
  })

  it('reordena por botões e persiste apenas uma operação após salvar', async () => {
    const api = galleryFixture()
    const { user } = renderProjects(screenPath)
    await user.click(await screen.findByRole('button', { name: 'Reordenar' }))
    screen.getByRole('button', { name: 'Mover ' + floorPlan.caption + ' para cima' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(floorPlan.caption)
    expect(api.requests('PATCH', galleryPath + '/reorder')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Salvar ordem' }))
    expect(await screen.findByText('Ordem da galeria atualizada.')).toBeVisible()
    expect(api.requests('PATCH', galleryPath + '/reorder')).toHaveLength(1)
  })

  it('arrasta um cartão e restaura a ordem ao cancelar', async () => {
    galleryFixture()
    const { user } = renderProjects(screenPath)
    await user.click(await screen.findByRole('button', { name: 'Reordenar' }))
    const [first, second] = screen.getAllByRole('listitem')
    const data = new Map<string, string>()
    const dataTransfer = { types: ['application/x-portfolio-image'], setData: data.set.bind(data), getData: data.get.bind(data) }
    fireEvent.dragStart(second, { dataTransfer })
    fireEvent.dragOver(first, { dataTransfer })
    fireEvent.drop(first, { dataTransfer })
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(floorPlan.caption)
    await user.click(screen.getByRole('button', { name: 'Cancelar reordenação' }))
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(patio.caption)
  })

  it('detecta imagem adicionada simultaneamente e evita sobrescrever a ordem', async () => {
    const api = galleryFixture()
    const { user } = renderProjects(screenPath)
    await user.click(await screen.findByRole('button', { name: 'Reordenar' }))
    await user.click(screen.getByRole('button', { name: 'Mover ' + floorPlan.caption + ' para cima' }))
    api.images.push(managedImage('outra', 'Outra imagem', 2))
    await user.click(screen.getByRole('button', { name: 'Salvar ordem' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('A galeria mudou durante a reordenação.')
    expect(api.requests('PATCH', galleryPath + '/reorder')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Restaurar ordem confirmada' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('remove a galeria privada do cache no logout', async () => {
    galleryFixture()
    const { user, client } = renderProjects(screenPath)
    await screen.findByAltText(patio.alt)
    expect(client.getQueryData(mediaKeys.gallery(sample.id))).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Minha conta' }))
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    expect(await screen.findByRole('heading', { name: 'Entrar no painel' })).toBeVisible()
    expect(client.getQueryData(mediaKeys.gallery(sample.id))).toBeUndefined()
  })
})
