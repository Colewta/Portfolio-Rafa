import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { problem, renderProjects } from '../projects/projects.test-fixture'
import { emptyProfile, link, mockInstitutional, service } from './institutional.test-fixture'
import { institutionalKeys, publicInstitutionalKeys } from './queries'

const profileRoute = '/admin/profile'
const siteRoute = '/admin/site'
const serviceRoute = '/admin/services'
const linksRoute = '/admin/social-links'

function field(name: string) {
  return screen.getByLabelText(name)
}

function enter(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } })
}

function button(name: string) {
  return screen.getByRole('button', { name })
}

async function action(user: ReturnType<typeof renderProjects>['user'], item: string, name: string) {
  const summary = screen.getByLabelText('Ações de ' + item)
  await user.click(summary)
  await user.click(within(summary.closest('details')!).getByRole('button', { name }))
}

describe('Perfil profissional', () => {
  it('carrega o perfil e reflete edições na prévia de identificação', async () => {
    mockInstitutional({ profile: { displayName: 'Nome editorial', professionalTitle: 'Arquitetura', location: 'Recife' } })
    renderProjects(profileRoute)
    expect(await screen.findByDisplayValue('Recife')).toBeVisible()
    const preview = within(screen.getByRole('region', { name: 'Prévia da identificação profissional' }))
    expect(preview.getByText('Nome editorial')).toBeVisible()
    enter('Nome de apresentação', 'Rafaela Exemplo')
    expect(preview.getByText('Rafaela Exemplo')).toBeVisible()
  })

  it('salva pela primeira vez com PATCH e deixa os contatos administrativos fora do formulário', async () => {
    const api = mockInstitutional()
    const { user, client } = renderProjects(profileRoute)
    const name = await screen.findByLabelText('Nome de apresentação')
    expect(name).toHaveValue('')
    expect(field('E-mail profissional')).toHaveValue('')
    expect(button('Salvar alterações')).toBeEnabled()
    await user.click(button('Salvar alterações'))
    expect(api.requests('PATCH', profileRoute)).toHaveLength(0)
    client.setQueryData(publicInstitutionalKeys.profile, {})
    client.setQueryData(publicInstitutionalKeys.home, {})
    client.setQueryData(publicInstitutionalKeys.site, {})
    enter('Nome de apresentação', ' Rafaela ')
    await user.click(button('Salvar alterações'))
    await screen.findByText('Alterações salvas.')
    expect(api.payload('PATCH', profileRoute)).toEqual({ displayName: 'Rafaela' })
    expect(api.requests('POST', profileRoute)).toHaveLength(0)
    expect(client.getQueryState(publicInstitutionalKeys.profile)?.isInvalidated).toBe(true)
    expect(client.getQueryState(publicInstitutionalKeys.home)?.isInvalidated).toBe(true)
    expect(client.getQueryState(publicInstitutionalKeys.site)?.isInvalidated).toBe(false)
  })

  it('bloqueia cliques repetidos, preserva edições feitas durante o envio e volta ao estado normal', async () => {
    const api = mockInstitutional({ profile: { displayName: 'Inicial' } })
    let complete!: (response: Response) => void
    api.override((path, method) => path === profileRoute && method === 'PATCH'
      ? new Promise<Response>((resolve) => { complete = resolve }) : undefined)
    const { user } = renderProjects(profileRoute)
    await screen.findByDisplayValue('Inicial')
    enter('Nome de apresentação', 'Primeiro salvamento')
    await user.click(button('Salvar alterações'))
    expect(await screen.findByRole('button', { name: 'Salvando…' })).toBeDisabled()
    fireEvent.submit(field('Nome de apresentação').closest('form')!)
    enter('Localização profissional', 'Recife')
    api.profile.displayName = 'Primeiro salvamento'
    await act(async () => complete(Response.json({ data: api.profile })))
    expect(await screen.findByText('Alterações salvas.')).toBeVisible()
    expect(button('Salvar alterações')).toBeEnabled()
    expect(field('Localização profissional')).toHaveValue('Recife')
    expect(api.requests('PATCH', profileRoute)).toHaveLength(1)
    api.override(undefined)
    await user.click(button('Salvar alterações'))
    await waitFor(() => expect(api.profile.location).toBe('Recife'))
    expect(api.payload('PATCH', profileRoute)).toEqual({ location: 'Recife' })
  })

  it('envia null para limpar um contato e permite mudar a disponibilidade', async () => {
    const api = mockInstitutional({ profile: { publicPhone: '+55 (81) 3333-4444', displayName: 'Rafaela' } })
    const { user } = renderProjects(profileRoute)
    await screen.findByDisplayValue('+55 (81) 3333-4444')
    enter('Telefone', '')
    await user.selectOptions(field('Disponibilidade'), 'LIMITED')
    enter('Mensagem complementar', 'Novos projetos em maio.')
    await user.click(button('Salvar alterações'))
    await screen.findByText('Alterações salvas.')
    expect(api.payload('PATCH', profileRoute)).toEqual({
      publicPhone: null, availability: 'LIMITED', availabilityMessage: 'Novos projetos em maio.',
    })
  })

  it('valida e-mail e telefone antes de qualquer escrita', async () => {
    const api = mockInstitutional()
    const { user } = renderProjects(profileRoute)
    await screen.findByLabelText('E-mail profissional')
    enter('E-mail profissional', 'rafaela')
    enter('Telefone', '999')
    await user.click(button('Salvar alterações'))
    await screen.findByText('Informe um e-mail válido.')
    expect(field('Telefone')).toHaveAttribute('aria-invalid', 'true')
    expect(api.requests('PATCH', profileRoute)).toHaveLength(0)
  })

  it('conserva os dados locais durante uma atualização em segundo plano', async () => {
    const api = mockInstitutional({ profile: { displayName: 'Nome inicial' } })
    const { client, user } = renderProjects(profileRoute)
    await screen.findByDisplayValue('Nome inicial')
    enter('Nome de apresentação', 'Nome local')
    api.profile.professionalTitle = 'Título em outro dispositivo'
    await act(() => client.invalidateQueries({ queryKey: institutionalKeys.singleton('profile') }))
    expect(field('Nome de apresentação')).toHaveValue('Nome local')
    await user.click(button('Salvar alterações'))
    await screen.findByText('Alterações salvas.')
    expect(api.payload('PATCH', profileRoute)).toEqual({ displayName: 'Nome local' })
    expect(field('Título profissional')).toHaveValue('Título em outro dispositivo')
  })

  it('permite tentar novamente após falha no carregamento do perfil', async () => {
    const api = mockInstitutional({ profile: { displayName: 'Rafaela' } })
    api.override((path) => path === profileRoute ? problem(503, 'SERVICE_UNAVAILABLE') : undefined)
    const { user } = renderProjects(profileRoute)
    await screen.findByText('O servidor está indisponível. Tente novamente em instantes.', undefined, { timeout: 3500 })
    expect(screen.queryByLabelText('Nome de apresentação')).not.toBeInTheDocument()
    api.override(undefined)
    await user.click(button('Tentar novamente'))
    expect(await screen.findByDisplayValue('Rafaela')).toBeVisible()
  })

  it('bloqueia a saída com dados locais até a confirmação explícita', async () => {
    mockInstitutional()
    const { user } = renderProjects(profileRoute)
    await screen.findByLabelText('Nome de apresentação')
    enter('Nome de apresentação', 'Em edição')
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    await user.click(screen.getByRole('link', { name: 'Conteúdo do site' }))
    await screen.findByRole('dialog', { name: 'Sair com alterações pendentes?' })
    await user.click(button('Continuar aqui'))
    expect(field('Nome de apresentação')).toHaveValue('Em edição')
    await user.click(screen.getByRole('link', { name: 'Conteúdo do site' }))
    await user.click(button('Descartar e sair'))
    await screen.findByLabelText('Nome do site')
  })
})

describe('Conteúdo do site', () => {
  it('mostra seções e preserva o rascunho ao navegar no próprio formulário', async () => {
    mockInstitutional()
    const { user, router } = renderProjects(siteRoute)
    await screen.findByLabelText('Nome do site')
    expect(screen.getByRole('heading', { name: 'Contato e rodapé' })).toBeVisible()
    enter('Título principal', 'Morar entre jardins')
    await user.click(within(screen.getByRole('navigation', { name: 'Seções do conteúdo do site' })).getByRole('link', { name: 'SEO' }))
    expect(router.state.location.hash).toBe('#site-seo')
    expect(screen.getByRole('heading', { name: 'SEO' })).toHaveFocus()
    await act(() => router.navigate(-1))
    expect(router.state.location.hash).toBe('')
    expect(field('Título principal')).toHaveValue('Morar entre jardins')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('calcula a prévia com campos disponíveis e exibe caracteres de marcação como texto', async () => {
    mockInstitutional({ profile: { displayName: 'Rafaela Exemplo' }, site: { siteDescription: 'Texto institucional' } })
    renderProjects(siteRoute)
    await screen.findByLabelText('Título SEO')
    const preview = within(screen.getByRole('complementary', { name: 'Prévia de resultado de pesquisa' }))
    await preview.findByText('Rafaela Exemplo', { exact: true })
    expect(preview.getByText('Texto institucional')).toBeVisible()
    enter('Título SEO', '<strong>Prévia literal</strong>')
    expect(preview.getByText('<strong>Prévia literal</strong>')).toHaveProperty('tagName', 'P')
  })

  it('valida os limites de SEO e envia só os campos editados', async () => {
    const api = mockInstitutional({ site: { siteName: 'Portfólio' } })
    const { user } = renderProjects(siteRoute)
    await screen.findByLabelText('Título SEO')
    expect(field('Título SEO')).toHaveAttribute('maxLength', '180')
    expect(field('Descrição SEO')).toHaveAttribute('maxLength', '500')
    enter('Título SEO', 'a'.repeat(181))
    await user.click(button('Salvar alterações'))
    await screen.findByText('Use até 180 caracteres.')
    expect(api.requests('PATCH', siteRoute)).toHaveLength(0)
    enter('Título SEO', 'Arquitetura, cidade e interiores')
    await user.click(button('Salvar alterações'))
    await screen.findByText('Alterações salvas.')
    expect(api.payload('PATCH', siteRoute)).toEqual({ seoTitle: 'Arquitetura, cidade e interiores' })
  })

  it('mantém as alterações ao exibir falha de autorização por origem', async () => {
    const api = mockInstitutional()
    api.override((path, method) => path === siteRoute && method === 'PATCH' ? problem(403, 'UNTRUSTED_ORIGIN') : undefined)
    const { user } = renderProjects(siteRoute)
    await screen.findByLabelText('Nome do site')
    enter('Nome do site', 'Rascunho institucional')
    await user.click(button('Salvar alterações'))
    await screen.findByText('Abra o painel pelo endereço autorizado e tente novamente.')
    expect(field('Nome do site')).toHaveValue('Rascunho institucional')
    expect(screen.queryByText('Prisma interno')).not.toBeInTheDocument()
    expect(api.requests('PATCH', siteRoute)).toHaveLength(1)
  })
})

describe('Serviços e redes sociais', () => {
  it('mostra o estado vazio e cadastra o primeiro serviço oculto', async () => {
    const api = mockInstitutional()
    const { user } = renderProjects(serviceRoute)
    await screen.findByText('Nenhum serviço cadastrado')
    await user.click(button('Novo serviço'))
    expect(field('Visível no portfólio')).not.toBeChecked()
    enter('Título', 'Consultoria')
    enter('Descrição', 'Planejamento e estudo')
    await user.click(button('Cadastrar serviço'))
    await screen.findByText('Serviço cadastrado.')
    expect(screen.getByText('Oculto no portfólio')).toBeVisible()
    expect(api.payload('POST', serviceRoute)).toEqual({
      title: 'Consultoria', description: 'Planejamento e estudo', sortOrder: 0, isVisible: false,
    })
  })

  it('carrega o detalhe para edição, protege o rascunho e envia um PATCH parcial', async () => {
    const api = mockInstitutional({ services: [service] })
    const { user } = renderProjects(serviceRoute)
    await screen.findByRole('heading', { name: 'Arquitetura' })
    await action(user, 'Arquitetura', 'Editar')
    await screen.findByDisplayValue('Estudos e projetos')
    expect(api.requests('GET', serviceRoute + '/a')).toHaveLength(1)
    enter('Descrição', '')
    await user.click(button('Cancelar'))
    await screen.findByText('Descartar as alterações deste formulário?')
    await user.click(button('Continuar editando'))
    await user.click(button('Salvar alterações'))
    await screen.findByText('Alterações salvas.')
    expect(api.payload('PATCH', serviceRoute + '/a')).toEqual({ description: null })
  })

  it.each([
    { route: serviceRoute, initial: { services: [service] }, title: service.title, id: service.id },
    { route: linksRoute, initial: { links: [link] }, title: link.label, id: link.id },
  ])('confirma o retorno da API antes de alternar a visibilidade em $route', async ({ route, initial, title, id }) => {
    const api = mockInstitutional(initial)
    const { user, client } = renderProjects(route)
    await screen.findByRole('heading', { name: title })
    client.setQueryData(publicInstitutionalKeys.site, {})
    client.setQueryData(publicInstitutionalKeys.home, {})
    await action(user, title, 'Tornar visível')
    await screen.findByText('Conteúdo disponível na API pública.')
    expect(api.payload('PATCH', route + '/' + id)).toEqual({ isVisible: true })
    expect(client.getQueryState(publicInstitutionalKeys.site)?.isInvalidated).toBe(true)
    expect(client.getQueryState(publicInstitutionalKeys.home)?.isInvalidated).toBe(true)
    await action(user, title, 'Ocultar')
    await screen.findByText('Conteúdo ocultado.')
    expect(api.payload('PATCH', route + '/' + id)).toEqual({ isVisible: false })
  })

  it.each([
    { route: serviceRoute, initial: { services: [service] }, title: service.title, id: service.id, resource: 'serviço' },
    { route: linksRoute, initial: { links: [link] }, title: link.label, id: link.id, resource: 'link' },
  ])('exige confirmação antes de excluir em $route', async ({ route, initial, title, id, resource }) => {
    const api = mockInstitutional(initial)
    const { user } = renderProjects(route)
    await screen.findByRole('heading', { name: title })
    await action(user, title, 'Excluir')
    await screen.findByRole('dialog', { name: 'Excluir ' + resource + '?' })
    await user.click(button('Cancelar'))
    expect(api.requests('DELETE', route + '/' + id)).toHaveLength(0)
    await action(user, title, 'Excluir')
    await user.click(button('Excluir ' + resource))
    await waitFor(() => expect(screen.queryByRole('heading', { name: title })).not.toBeInTheDocument())
    expect(api.requests('DELETE', route + '/' + id)).toHaveLength(1)
  })

  it.each([
    { route: serviceRoute, initial: { services: [service, { ...service, id: 'b', title: 'Interiores', sortOrder: 1 }] }, name: 'Interiores', ids: ['b', 'a'] },
    { route: linksRoute, initial: { links: [link, { ...link, id: 'd', label: 'Instagram', sortOrder: 1 }] }, name: 'Instagram', ids: ['d', 'c'] },
  ])('salva a ordem ajustada pelas setas em $route', async ({ route, initial, name, ids }) => {
    const api = mockInstitutional(initial)
    const { user } = renderProjects(route)
    await screen.findByRole('heading', { name })
    await user.click(button('Reordenar'))
    const up = button('Mover ' + name + ' para cima')
    up.focus()
    await user.keyboard('{Enter}')
    expect(api.requests('PATCH', route + '/reorder')).toHaveLength(0)
    await user.click(button('Salvar ordem'))
    await screen.findByText('Ordem atualizada.')
    expect(api.payload('PATCH', route + '/reorder')).toEqual({
      items: [{ id: ids[0], sortOrder: 0 }, { id: ids[1], sortOrder: 1 }],
    })
  })

  it('restaura a ordem recente quando outro cliente altera a lista', async () => {
    const api = mockInstitutional({ services: [service, { ...service, id: 'b', title: 'Interiores', sortOrder: 1 }] })
    const { user } = renderProjects(serviceRoute)
    await screen.findByRole('heading', { name: 'Interiores' })
    await user.click(button('Reordenar'))
    await user.click(button('Mover Interiores para cima'))
    api.lists.services[1].sortOrder = 8
    await user.click(button('Salvar ordem'))
    await screen.findByText(/A lista mudou em outra sessão/)
    expect(api.requests('PATCH', serviceRoute + '/reorder')).toHaveLength(0)
    await user.click(button('Restaurar ordem do servidor'))
    await waitFor(() => expect(button('Salvar ordem')).toBeDisabled())
    expect(button('Mover Interiores para cima')).toBeEnabled()
  })

  it('mantém o rascunho de ordem após falha e só repete o PATCH com nova confirmação', async () => {
    const api = mockInstitutional({ services: [service, { ...service, id: 'b', title: 'Interiores', sortOrder: 1 }] })
    api.override((path, method) => path === serviceRoute + '/reorder' && method === 'PATCH'
      ? problem(503, 'SERVICE_UNAVAILABLE') : undefined)
    const { user } = renderProjects(serviceRoute)
    await screen.findByRole('heading', { name: 'Interiores' })
    await user.click(button('Reordenar'))
    await user.click(button('Mover Interiores para cima'))
    await user.click(button('Salvar ordem'))
    await screen.findByText('O servidor está indisponível. Tente novamente em instantes.')
    expect(api.requests('PATCH', serviceRoute + '/reorder')).toHaveLength(1)
    expect(button('Mover Interiores para cima')).toBeDisabled()
    api.override(undefined)
    await user.click(button('Salvar ordem'))
    await screen.findByText('Ordem atualizada.')
    expect(api.requests('PATCH', serviceRoute + '/reorder')).toHaveLength(2)
  })

  it('permite corrigir a URL social e cadastrar uma plataforma personalizada oculta', async () => {
    const api = mockInstitutional()
    const { user } = renderProjects(linksRoute)
    await screen.findByText('Nenhum link cadastrado')
    await user.click(button('Novo link'))
    enter('Rótulo', 'Meu canal')
    enter('Plataforma', 'canal-criativo')
    for (const invalid of ['javascript:alert(1)', 'http://example.test', 'https://u:p@example.test/']) {
      enter('URL HTTPS', invalid)
      await user.click(button('Cadastrar link'))
      await screen.findByText('Informe uma URL HTTPS válida e sem credenciais.')
    }
    expect(api.requests('POST', linksRoute)).toHaveLength(0)
    enter('URL HTTPS', 'HTTPS://EXAMPLE.TEST')
    await user.click(button('Cadastrar link'))
    await screen.findByText('Link cadastrado.')
    expect(screen.getByText('canal-criativo')).toBeVisible()
    expect(api.payload('POST', linksRoute)).toEqual({
      platform: 'canal-criativo', label: 'Meu canal', url: 'https://example.test/', sortOrder: 0, isVisible: false,
    })
    await action(user, 'Meu canal', 'Editar')
    await screen.findByDisplayValue('https://example.test/')
    enter('Rótulo', 'Estúdio')
    await user.click(button('Salvar alterações'))
    await screen.findByText('Alterações salvas.')
    expect(api.payload('PATCH', linksRoute + '/new-1')).toEqual({ label: 'Estúdio' })
  })
})

describe('Sessão institucional', () => {
  it.each([profileRoute, siteRoute, serviceRoute, linksRoute])('exige autenticação para abrir %s diretamente', async (route) => {
    const api = mockInstitutional()
    api.expire()
    const { router } = renderProjects(route)
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/login'))
    expect(api.requests('GET', route)).toHaveLength(0)
  })

  it('limpa dados privados e redireciona após 401 durante uma edição', async () => {
    const api = mockInstitutional({ profile: { displayName: 'Rafaela' } })
    const { client, router, user } = renderProjects(profileRoute)
    await screen.findByDisplayValue('Rafaela')
    client.setQueryData(institutionalKeys.singleton('site'), {})
    client.setQueryData(publicInstitutionalKeys.profile, { ...emptyProfile })
    enter('Nome de apresentação', 'Nova versão')
    api.expire()
    api.override((path, method) => path === profileRoute && method === 'PATCH' ? problem(401, 'AUTHENTICATION_REQUIRED') : undefined)
    await user.click(button('Salvar alterações'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/login'))
    expect(client.getQueryData(institutionalKeys.singleton('profile'))).toBeUndefined()
    expect(client.getQueryData(institutionalKeys.singleton('site'))).toBeUndefined()
    expect(client.getQueryData(publicInstitutionalKeys.profile)).toEqual(emptyProfile)
  })
})
