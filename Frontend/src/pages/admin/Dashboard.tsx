import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ArrowRight, BriefcaseBusiness, CircleCheck, CircleHelp, FolderOpen, Layers, Plus, Star, Link2 } from 'lucide-react'
import { Link } from 'react-router'
import { institutionalNavigation } from '../../app/router/institutionalNavigation'
import type { Admin } from '../../features/auth/auth.api'
import { categoriesQuery } from '../../features/categories/categoryQueries'
import { dashboardQueries } from '../../features/dashboard/dashboardQueries'
import { collectionQuery, profileQuery, siteQuery } from '../../features/institutional/queries'
import { ProjectCover, ProjectFailure, ProjectLoading, ProjectStatusTag } from '../../features/projects/components/ProjectDisplay'
import { formatDate } from '../../features/projects/projectPresentation'
import base from '../../styles/admin.module.css'
import styles from './Dashboard.module.css'

type State = 'done' | 'pending' | 'optional' | 'loading' | 'error'
type Availability<T> = { data: T | undefined; isError: boolean; refetch: () => unknown }
const labels: Record<State, string> = {
  done: 'Preenchido', pending: 'Pendente', optional: 'Opcional', loading: 'Consultando…', error: 'Consulta indisponível',
}
const number = new Intl.NumberFormat('pt-BR')

function completion<T>(query: Availability<T>, check: (data: T) => boolean): State {
  if (query.isError) return 'error'
  if (query.data === undefined) return 'loading'
  return check(query.data) ? 'done' : 'pending'
}

function Count({ label, value, path, accent }: { label: string; value?: number | 'Indisponível'; path: string; accent?: string }) {
  return (
    <div className={styles.count} data-accent={accent}>
      <dt><Link to={path}>{label}<ArrowRight size={15} aria-hidden="true" /></Link></dt>
      <dd data-unavailable={typeof value !== 'number'}>
        {typeof value === 'number' ? number.format(value) : value ?? 'Carregando…'}
      </dd>
    </div>
  )
}

function countValue<T>(query: Availability<T>, get: (data: T) => number) {
  return query.isError ? 'Indisponível' as const : query.data === undefined ? undefined : get(query.data)
}

function Check({ title, state, to, hint }: { title: string; state: State; to: string; hint?: string }) {
  return (
    <li data-state={state}>
      <span className={styles.checkIcon}>
        {state === 'done' ? <CircleCheck size={19} aria-hidden="true" /> : <CircleHelp size={19} aria-hidden="true" />}
      </span>
      <div>
        <Link to={to}>{title}</Link>
        {hint && <small>{hint}</small>}
      </div>
      <span className={styles.checkState}>{labels[state]}</span>
    </li>
  )
}

function ResourceFailure({ title, retry }: { title: string; retry: () => unknown }) {
  return <ProjectFailure message={title} retry={() => { void retry() }} />
}

function Section({ id, title, action, children }: {
  id: string; title: string; action?: ReactNode; children: ReactNode
}) {
  return (
    <section className={styles.panel} aria-labelledby={id}>
      <div className={styles.sectionHeader}><h2 id={id}>{title}</h2>{action}</div>
      {children}
    </section>
  )
}

export default function Dashboard({ admin }: { admin: Admin }) {
  const total = useQuery(dashboardQueries.total)
  const published = useQuery(dashboardQueries.published)
  const draft = useQuery(dashboardQueries.draft)
  const archived = useQuery(dashboardQueries.archived)
  const featured = useQuery(dashboardQueries.featured)
  const categories = useQuery(categoriesQuery)
  const profile = useQuery(profileQuery)
  const site = useQuery(siteQuery)
  const services = useQuery(collectionQuery('services'))
  const links = useQuery(collectionQuery('social-links'))

  const breakdown = [
    { label: 'Publicados', status: 'PUBLISHED', value: published.data?.pagination.total, query: published, color: 'published' },
    { label: 'Rascunhos', status: 'DRAFT', value: draft.data?.pagination.total, query: draft, color: 'draft' },
    { label: 'Arquivados', status: 'ARCHIVED', value: archived.data?.pagination.total, query: archived, color: 'archived' },
  ]
  const breakdownFailed = breakdown.some(({ query }) => query.isError)
  const breakdownReady = breakdown.every(({ value }) => value !== undefined)
  const countFailed = [total, published, draft, archived].filter(({ isError }) => isError)
  const checklistFailed = [profile, site, categories, featured, services, links].filter(({ isError }) => isError)
  const breakdownTotal = breakdown.reduce((sum, { value }) => sum + (value ?? 0), 0)
  const checkFeaturedCover = completion(featured, ({ data }) => data.length > 0 && data.every((item) => item.coverImage))
  const featuredPath = '/admin/projects?status=PUBLISHED&featured=true'
  const sitePath = '/admin/site'
  const profilePath = '/admin/profile'

  return (
    <div className={styles.dashboard}>
      <header className={styles.hero}>
        <div>
          <h1>Olá, {admin.name}.</h1>
          <p>Acompanhe seus projetos e prepare o conteúdo do portfólio.</p>
        </div>
        <Link className={base.button} to="/admin/projects/new"><Plus size={20} aria-hidden="true" /> Novo projeto</Link>
      </header>

      <section aria-labelledby="dashboard-counts">
        <h2 id="dashboard-counts" className={styles.groupTitle}>Projetos em números</h2>
        <dl className={styles.counts}>
          <Count label="Total de projetos" value={countValue(total, ({ pagination }) => pagination.total)} path="/admin/projects" />
          {breakdown.map(({ label, query, color, status }) => (
            <Count key={label} label={label} value={countValue(query, ({ pagination }) => pagination.total)}
              path={'/admin/projects?status=' + status} accent={color} />
          ))}
        </dl>
        {countFailed.length > 0 && <ResourceFailure title="Alguns totais estão indisponíveis."
          retry={() => Promise.all(countFailed.map((query) => query.refetch()))} />}
      </section>

      <div className={styles.columns}>
        <div className={styles.column}>
          <Section id="dashboard-distribution" title="Distribuição dos projetos">
            {breakdownFailed ? <p className={styles.note}>A distribuição precisa das três contagens por status.</p>
              : !breakdownReady ? <ProjectLoading label="Carregando distribuição…" />
              : breakdownTotal === 0 ? <p className={styles.note}>A distribuição aparecerá após o cadastro do primeiro projeto.</p>
              : <>
                  <div className={styles.chart} aria-hidden="true">
                    {breakdown.map(({ color, value }) => (
                      <span key={color} data-accent={color} style={{ flexGrow: value ?? 0 }} />
                    ))}
                  </div>
                  <dl className={styles.legend}>
                    {breakdown.map(({ color, label, value }) => (
                      <div key={label}><dt><span aria-hidden="true" data-accent={color} />{label}</dt><dd>{number.format(value ?? 0)}</dd></div>
                    ))}
                  </dl>
                </>}
          </Section>

          <Section id="dashboard-recent" title="Publicações recentes" action={
            <Link className={base.textLink} to="/admin/projects">Ver todos <ArrowRight size={16} aria-hidden="true" /></Link>
          }>
            {published.isError ? <ResourceFailure title="Não foi possível consultar as publicações." retry={published.refetch} />
              : !published.data ? <ProjectLoading label="Carregando publicações…" skeleton />
              : published.data.data.length === 0 ? <p className={styles.note}>Nenhum projeto publicado. Quando você publicar um projeto, ele aparecerá aqui.</p>
              : <ul className={styles.projects}>
                  {published.data.data.map((project) => {
                    const variants = project.coverImage?.variants?.filter(({ url, kind }) =>
                      (kind === 'thumbnail' || kind === 'medium') && url.startsWith('/api/v1/admin/media/'))
                    const cover = project.coverImage && variants?.length ? { ...project.coverImage, variants } : null
                    return (
                      <li key={project.id}>
                        <Link to={'/admin/projects/' + encodeURIComponent(project.id)}>
                          <span className={styles.thumbnail}><ProjectCover image={cover} size="thumbnail" /></span>
                          <span className={styles.projectInfo}><strong>{project.title}</strong>
                            <span>{project.category.name}</span>
                            <span>Atualizado em <time dateTime={project.updatedAt}>{formatDate(project.updatedAt)}</time></span>
                          </span>
                          <ProjectStatusTag status={project.status} />
                          <ArrowRight size={17} aria-hidden="true" className={styles.projectArrow} />
                        </Link>
                      </li>
                    )
                  })}
                </ul>}
          </Section>

          <Section id="dashboard-quick" title="Ações rápidas">
            <ul className={styles.quick}>
              <li><Link to="/admin/projects"><FolderOpen size={17} aria-hidden="true" /> Gerenciar projetos</Link></li>
              <li><Link to="/admin/categories"><Layers size={17} aria-hidden="true" /> Organizar categorias</Link></li>
              {institutionalNavigation.map(({ path, label, icon: Icon }) => (
                <li key={path}><Link to={path}><Icon size={17} aria-hidden="true" /> {label}</Link></li>
              ))}
            </ul>
          </Section>
        </div>

        <div className={styles.column}>
          <Section id="dashboard-ready" title="Preparação do portfólio">
            <p className={styles.note}>Veja quais conteúdos já foram preenchidos e quais ainda precisam de atenção.</p>
            <ul className={styles.checklist}>
              <Check title="Nome profissional" to={profilePath} state={completion(profile, (data) => !!data.displayName?.trim())} />
              <Check title="Apresentação profissional" to={profilePath} state={completion(profile, (data) => !!(data.shortBio?.trim() || data.biography?.trim()))} />
              <Check title="Categoria cadastrada" to="/admin/categories" state={completion(categories, (data) => data.length > 0)} />
              <Check title="Projeto publicado" to="/admin/projects?status=PUBLISHED" state={completion(published, ({ pagination }) => pagination.total > 0)} />
              <Check title="Projeto publicado em destaque" to={featuredPath} state={completion(featured, ({ pagination }) => pagination.total > 0)} />
              <Check title="Capas dos destaques" to={featuredPath} state={checkFeaturedCover}
                hint="Verificação dos primeiros cinco destaques pela ordem manual." />
              <Check title="Contato público" to={profilePath} state={completion(profile,
                ({ publicEmail, publicPhone, whatsapp }) => !!(publicEmail?.trim() || publicPhone?.trim() || whatsapp?.trim()))} />
              <Check title="Título e subtítulo da Home" to={sitePath + '#site-home'} state={completion(site,
                ({ heroTitle, heroSubtitle }) => !!(heroTitle?.trim() && heroSubtitle?.trim()))} />
              <Check title="Título e descrição de SEO" to={sitePath + '#site-seo'} state={completion(site,
                ({ seoTitle, seoDescription }) => !!(seoTitle?.trim() && seoDescription?.trim()))} />
              <Check title="Serviços" to="/admin/services" state="optional" />
              <Check title="Redes sociais" to="/admin/social-links" state="optional" />
            </ul>
            {checklistFailed.length > 0 && <ResourceFailure title="Algumas verificações estão indisponíveis."
              retry={() => Promise.all(checklistFailed.map((query) => query.refetch()))} />}
          </Section>

          <Section id="dashboard-visible" title="Conteúdo visível">
            <dl className={styles.visible}>
              <div><dt><Star size={17} aria-hidden="true" />Destaques publicados</dt>
                <dd>{countValue(featured, ({ pagination }) => pagination.total) ?? '…'}</dd></div>
              <div><dt><BriefcaseBusiness size={17} aria-hidden="true" />Serviços visíveis</dt>
                <dd>{countValue(services, (items) => items.filter(({ isVisible }) => isVisible).length) ?? '…'}</dd></div>
              <div><dt><Link2 size={17} aria-hidden="true" />Redes sociais visíveis</dt>
                <dd>{countValue(links, (items) => items.filter(({ isVisible }) => isVisible).length) ?? '…'}</dd></div>
            </dl>
          </Section>
        </div>
      </div>
    </div>
  )
}
