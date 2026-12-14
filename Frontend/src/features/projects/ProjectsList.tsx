import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownUp, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { Alert } from '../../Components/admin/Alert'
import base from '../../styles/admin.module.css'
import { ProjectActionDialog } from './components/ProjectActions'
import { actionMessage } from './projectPresentation'
import type { SelectedAction } from './projectPresentation'
import { ProjectFailure, ProjectHeader, ProjectLoading } from './components/ProjectDisplay'
import { ProjectFilters } from './components/ProjectFilters'
import type { ProjectView } from './components/ProjectFilters'
import { ProjectReorder } from './components/ProjectReorder'
import { ProjectGallery, ProjectTable } from './components/ProjectResults'
import type { ProjectSummary } from './projectContract'
import { projectErrorMessage } from './projectErrors'
import { hasFilters, readFilters, writeFilters } from './projectFilters'
import type { ProjectFilters as Filters } from './projectFilters'
import { projectsQuery } from './projectQueries'
import { categoriesQuery } from '../categories/categoryQueries'
import { useProjectMutation } from './useProjectMutation'
import styles from './ProjectsList.module.css'

const viewPreference = 'portfolio-project-view'
const pageSizes = [12, 24, 48]

function preferredView(): ProjectView {
  try {
    if (localStorage.getItem(viewPreference) === 'table') return 'table'
  } catch {
    // O painel continua utilizável com armazenamento bloqueado.
  }
  return 'gallery'
}

export default function ProjectsList() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const filters = readFilters(params)
  const projects = useQuery(projectsQuery(filters))
  const categories = useQuery(categoriesQuery)
  const mutation = useProjectMutation()
  const [view, setView] = useState(preferredView)
  const [filterReset, setFilterReset] = useState(0)
  const [selection, setSelection] = useState<SelectedAction>()
  const [reorder, setReorder] = useState<ProjectSummary[]>()
  const [feedback, setFeedback] = useState<string>()
  const pagination = projects.isPlaceholderData ? undefined : projects.data?.pagination
  const lastPage = Math.max(1, pagination?.totalPages ?? 1)

  useEffect(() => {
    if (pagination && !projects.isFetching && pagination.page > lastPage) {
      setParams((current) => writeFilters({ ...readFilters(current), page: lastPage }), { replace: true })
    }
  }, [lastPage, pagination, projects.isFetching, setParams])

  function changeFilters(changes: Partial<Filters>, replace = false) {
    setParams(writeFilters({ ...filters, page: 1, ...changes }), { replace })
  }

  function clearFilters() {
    setFilterReset((value) => value + 1)
    setParams({})
  }

  function changeView(next: ProjectView) {
    setView(next)
    try {
      localStorage.setItem(viewPreference, next)
    } catch {
      // A preferência permanece disponível nesta visita.
    }
  }

  const data = projects.data
  const rows = data?.data ?? []
  const filtered = hasFilters(filters)
  const deleted = location.state?.deleted === true
  const resultCount = pagination?.total ?? data?.pagination.total
  const sizes = pageSizes.includes(filters.limit) ? pageSizes : [...pageSizes, filters.limit].sort((a, b) => a - b)

  return (
    <>
      <ProjectHeader title="Projetos" description="Organize, edite e publique os projetos do portfólio.">
        <Link className={base.button} to="new" state={{ listSearch: location.search }}>
          <Plus size={19} aria-hidden="true" /> Novo projeto
        </Link>
      </ProjectHeader>

      {(feedback || deleted) && <Alert info>{feedback ?? 'Projeto excluído.'}</Alert>}
      <ProjectFilters filters={filters} categories={categories.data ?? []} view={view} onView={changeView}
        onFilter={changeFilters} onClear={clearFilters} resetKey={filterReset} />
      {categories.isError && <ProjectFailure
        message={projectErrorMessage(categories.error, 'Não foi possível carregar os filtros de categoria.')}
        retry={() => void categories.refetch()} busy={categories.isFetching} />}

      {projects.isPending && <ProjectLoading label="Carregando projetos…" skeleton />}
      {projects.isError && <ProjectFailure message={projectErrorMessage(projects.error, 'Não foi possível carregar os projetos.')}
        retry={() => void projects.refetch()} busy={projects.isFetching} />}
      {data && (
        <section className={styles.results} aria-label="Resultados">
          <div className={styles.resultBar}>
            <span role="status">
              {projects.isFetching ? 'Atualizando resultados…' : resultCount + (resultCount === 1 ? ' projeto' : ' projetos')}
            </span>
            {rows.length > 0 && (
              <button type="button" className={base.button + ' ' + base.secondary} disabled={projects.isPlaceholderData || mutation.pending}
                onClick={() => setReorder(rows)}>
                <ArrowDownUp size={17} aria-hidden="true" /> Editar ordem manual
              </button>
            )}
          </div>
          {rows.length === 0 && !projects.isFetching && pagination?.page === filters.page && filters.page <= lastPage && (
            <div className={styles.empty}>
              <h2>{filtered ? 'Nenhum projeto encontrado' : 'Nenhum projeto cadastrado'}</h2>
              <p>{filtered ? 'Altere os filtros para ampliar a pesquisa.' : 'Crie o primeiro rascunho do portfólio.'}</p>
              {filtered ? (
                <button type="button" className={base.button + ' ' + base.secondary} onClick={clearFilters}>Limpar filtros</button>
              ) : (
                <Link to="new" className={base.button} state={{ listSearch: location.search }}>Novo projeto</Link>
              )}
            </div>
          )}
          {rows.length > 0 && (view === 'gallery'
            ? <ProjectGallery projects={rows} listSearch={location.search} onAction={setSelection} />
            : <ProjectTable projects={rows} listSearch={location.search} onAction={setSelection} />)}
          {(resultCount ?? 0) > 0 && (
            <nav className={styles.pagination} aria-label="Paginação de projetos">
              <label>
                Por página
                <select value={filters.limit} onChange={(event) => changeFilters({ limit: Number(event.target.value) })}>
                  {sizes.map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
              <span>Página {filters.page} de {pagination?.totalPages ?? data.pagination.totalPages}</span>
              <div className={styles.pageControls}>
                <button type="button" className={base.iconButton} aria-label="Página anterior"
                  disabled={filters.page <= 1 || projects.isPlaceholderData} onClick={() => changeFilters({ page: filters.page - 1 })}>
                  <ChevronLeft size={20} aria-hidden="true" />
                </button>
                <button type="button" className={base.iconButton} aria-label="Próxima página"
                  disabled={filters.page >= lastPage || projects.isPlaceholderData || filters.page >= 10_000}
                  onClick={() => changeFilters({ page: filters.page + 1 })}>
                  <ChevronRight size={20} aria-hidden="true" />
                </button>
              </div>
            </nav>
          )}
        </section>
      )}
      {selection && (
        <ProjectActionDialog selection={selection} mutation={mutation} onClose={() => setSelection(undefined)}
          onSuccess={(finished) => { setSelection(undefined); setFeedback(actionMessage(finished)) }} />
      )}
      {reorder && (
        <ProjectReorder projects={reorder} mutation={mutation} onClose={() => setReorder(undefined)}
          onSuccess={() => { setReorder(undefined); setFeedback('Ordem manual atualizada.') }} />
      )}
    </>
  )
}
