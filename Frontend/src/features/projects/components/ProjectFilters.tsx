import { useEffect, useEffectEvent, useState } from 'react'
import { Grid2X2, List, Search } from 'lucide-react'
import { sortLabels, sorts, statusLabels, statuses } from '../projectContract'
import type { Category, ProjectSort, ProjectStatus } from '../projectContract'
import type { ProjectFilters as Filters } from '../projectFilters'
import styles from './ProjectFilters.module.css'

export type ProjectView = 'gallery' | 'table'

function DebouncedField({ value, onCommit, year = false }: {
  value: string
  onCommit: (value: string) => void
  year?: boolean
}) {
  const [input, setInput] = useState({ source: value, draft: value })
  if (input.source !== value) setInput({ source: value, draft: value })

  const commit = useEffectEvent((next: string) => onCommit(next))
  const next = input.draft.trim()
  useEffect(() => {
    if (next === value) return
    const timer = window.setTimeout(() => commit(next), 320)
    return () => window.clearTimeout(timer)
  }, [next, value])

  const field = (
    <input
      className={styles.control}
      type={year ? 'text' : 'search'}
      inputMode={year ? 'numeric' : 'search'}
      maxLength={year ? 4 : 100}
      placeholder={year ? 'Todos os anos' : 'Buscar por título ou resumo'}
      value={input.draft}
      onChange={(event) => {
        const draft = event.target.value
        if (!year || /^\d{0,4}$/.test(draft)) setInput({ source: value, draft })
      }}
    />
  )

  return (
    <label className={year ? undefined : styles.search}>
      <span>{year ? 'Ano' : 'Pesquisar projetos'}</span>
      {year ? field : <><Search size={18} aria-hidden="true" />{field}</>}
    </label>
  )
}

export function ProjectFilters({ filters, categories, view, onView, onFilter, onClear, resetKey }: {
  filters: Filters
  categories: Category[]
  view: ProjectView
  onView: (view: ProjectView) => void
  onFilter: (changes: Partial<Filters>, replace?: boolean) => void
  onClear: () => void
  resetKey: number
}) {
  return (
    <section aria-label="Filtros de projetos" className={styles.filters}>
      <div className={styles.topRow}>
        <DebouncedField key={resetKey} value={filters.search ?? ''} onCommit={(value) =>
          onFilter({ search: value.slice(0, 100) || undefined }, true)}
        />
        <div className={styles.viewSwitch} role="group" aria-label="Modo de visualização">
          <button type="button" aria-pressed={view === 'gallery'} onClick={() => onView('gallery')}>
            <Grid2X2 size={17} aria-hidden="true" /> Galeria
          </button>
          <button type="button" aria-pressed={view === 'table'} onClick={() => onView('table')}>
            <List size={18} aria-hidden="true" /> Tabela
          </button>
        </div>
      </div>
      <div className={styles.filterRow}>
        <label>
          <span>Categoria</span>
          <select className={styles.control} value={filters.category ?? ''} onChange={(event) =>
            onFilter({ category: event.target.value || undefined })}>
            <option value="">Todas</option>
            {filters.category && !categories.some(({ slug }) => slug === filters.category) && (
              <option value={filters.category}>{filters.category}</option>
            )}
            {categories.map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}
          </select>
        </label>
        <label>
          <span>Status</span>
          <select className={styles.control} value={filters.status ?? ''} onChange={(event) =>
            onFilter({ status: (event.target.value || undefined) as ProjectStatus | undefined })}>
            <option value="">Todos</option>
            {statuses.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
          </select>
        </label>
        <label>
          <span>Destaque</span>
          <select className={styles.control} value={filters.featured === undefined ? '' : String(filters.featured)}
            onChange={(event) => onFilter({ featured: event.target.value === '' ? undefined : event.target.value === 'true' })}>
            <option value="">Todos</option>
            <option value="true">Com destaque</option>
            <option value="false">Sem destaque</option>
          </select>
        </label>
        <DebouncedField key={resetKey} year value={filters.year === undefined ? '' : String(filters.year)} onCommit={(value) =>
          onFilter({ year: Number(value) || undefined }, true)}
        />
        <label>
          <span>Ordenar por</span>
          <select className={styles.control} value={filters.sort} onChange={(event) =>
            onFilter({ sort: event.target.value as ProjectSort })}>
            {sorts.map((sort) => <option key={sort} value={sort}>{sortLabels[sort]}</option>)}
          </select>
        </label>
        <button className={styles.clear} type="button" onClick={onClear}>Limpar filtros</button>
      </div>
    </section>
  )
}
