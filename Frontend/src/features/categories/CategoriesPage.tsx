import { useCallback, useRef, useState } from 'react'
import { isCancelledError, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowDownUp, ArrowRight, ArrowUp, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react'
import { Link, useBeforeUnload, useBlocker } from 'react-router'
import { Alert } from '../../Components/admin/Alert'
import { Modal } from '../../Components/admin/Modal'
import base from '../../styles/admin.module.css'
import { orderWrites } from '../../utils/adminOrder'
import actions from '../projects/components/ProjectActions.module.css'
import { ProjectFailure, ProjectHeader, ProjectLoading } from '../projects/components/ProjectDisplay'
import { CategoryEditor, DeleteCategory } from './CategoryDialogs'
import { maximumOrderBatch } from './categoryContract'
import type { AdminCategory } from './categoryContract'
import { categoryErrorMessage } from './categoryErrors'
import { categoriesQuery } from './categoryQueries'
import { associatedProjects } from './categoryNavigation'
import { useCategoryMutation } from './useCategoryMutation'
import styles from './CategoriesPage.module.css'

type Selection = { action: 'new' } | { action: 'edit' | 'delete'; category: AdminCategory }
const dragType = 'application/x-portfolio-category'
const number = new Intl.NumberFormat('pt-BR')
const slugKey = ({ slug }: AdminCategory) => slug

function CategoryCounts({ rows }: { rows: AdminCategory[] }) {
  const counts = [
    ['Categorias', rows.length],
    ['Projetos associados', rows.reduce((sum, category) => sum + category.projectCount, 0)],
    ['Projetos publicados', rows.reduce((sum, category) => sum + category.publishedProjectCount, 0)],
  ] as const
  return (
    <dl className={styles.counts} aria-label="Resumo das categorias">
      {counts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{number.format(value)}</dd></div>)}
    </dl>
  )
}

export default function CategoriesPage() {
  const query = useQuery(categoriesQuery)
  const mutation = useCategoryMutation()
  const [selection, setSelection] = useState<Selection>()
  const [message, setMessage] = useState<string>()
  const [dirty, setDirty] = useState(false)
  const [orderError, setOrderError] = useState<string>()
  const [position, setPosition] = useState<string>()
  const [target, setTarget] = useState<string>()
  const [draft, setDraft] = useState<{ original: AdminCategory[]; order: AdminCategory[] }>()
  const dragging = useRef<string>(undefined)
  const newButton = useRef<HTMLButtonElement>(null)
  const saving = useRef(false)
  const rows = query.data ?? []
  const visible = draft?.order ?? rows
  const changes = draft ? orderWrites(draft.original, draft.order, slugKey) : []
  const unsaved = dirty || changes.length > 0 || mutation.pending
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    unsaved && nextLocation.pathname !== '/admin/login' && nextLocation.pathname !== currentLocation.pathname,
  )

  useBeforeUnload(useCallback((event: BeforeUnloadEvent) => {
    if (unsaved) event.preventDefault()
  }, [unsaved]))

  function open(selection: Selection) {
    setMessage(undefined)
    setSelection(selection)
  }

  function finish(message: string) {
    if (selection?.action === 'delete') requestAnimationFrame(() => newButton.current?.focus())
    setSelection(undefined)
    setMessage(message)
  }

  function startOrder() {
    setMessage(undefined)
    setOrderError(undefined)
    setPosition(undefined)
    setDraft({ original: rows, order: rows })
  }

  function cancelOrder() {
    dragging.current = undefined
    setDraft(undefined)
    setPosition(undefined)
    setOrderError(undefined)
    setTarget(undefined)
  }

  function move(id: string, index: number) {
    if (!draft || saving.current || index < 0 || index >= draft.order.length) return
    const source = draft.order.findIndex((row) => row.id === id)
    if (source < 0 || source === index) return
    const next = [...draft.order]
    const [category] = next.splice(source, 1)
    next.splice(index, 0, category)
    setDraft({ ...draft, order: next })
    setPosition(category.name + ' · posição ' + (index + 1) + ' de ' + next.length)
  }

  async function saveOrder() {
    if (!draft || !changes.length || saving.current) return
    if (changes.length > maximumOrderBatch) {
      setOrderError('A API aceita até 100 alterações por lote. Mova um intervalo menor e salve em etapas.')
      return
    }

    saving.current = true
    setOrderError(undefined)
    try {
      await mutation.run({ kind: 'reorder', snapshot: draft.original, proposed: draft.order.map(({ id }) => id), items: changes })
      cancelOrder()
      setMessage('Ordem das categorias atualizada.')
    } catch (error) {
      if (!isCancelledError(error)) setOrderError(categoryErrorMessage(error, 'Não foi possível salvar a ordem.'))
    } finally {
      saving.current = false
    }
  }

  const editing = selection && selection.action !== 'delete' ? selection : undefined
  const deleting = selection?.action === 'delete'
    ? rows.find(({ id }) => id === selection.category.id) ?? selection.category
    : undefined

  return (
    <>
      <ProjectHeader title="Categorias" description="Organize as áreas de atuação do seu portfólio.">
        <button ref={newButton} type="button" className={base.button} disabled={Boolean(draft) || mutation.pending}
          onClick={() => open({ action: 'new' })}><Plus size={18} aria-hidden="true" /> Nova categoria</button>
      </ProjectHeader>
      {message && <Alert info>{message}</Alert>}
      {query.isPending && <ProjectLoading label="Carregando categorias…" skeleton />}
      {query.isError && <ProjectFailure message={categoryErrorMessage(query.error, 'Não foi possível carregar as categorias.')}
        retry={() => void query.refetch()} busy={query.isFetching} />}
      {query.data && (
        <>
          <CategoryCounts rows={rows} />
          <section aria-labelledby="category-list-heading" className={styles.list}>
            <header className={styles.listHeader}>
              <h2 id="category-list-heading">Categorias cadastradas</h2>
              <div className={styles.tools}>
                {draft ? (
                  <>
                    <button type="button" className={base.button + ' ' + base.secondary} disabled={mutation.pending}
                      onClick={cancelOrder}>Cancelar reordenação</button>
                    <button type="button" className={base.button} disabled={!changes.length || mutation.pending}
                      onClick={() => void saveOrder()}>{mutation.pending ? 'Salvando…' : 'Salvar ordem'}</button>
                  </>
                ) : rows.length > 1 && (
                  <button type="button" className={base.button + ' ' + base.secondary} onClick={startOrder}>
                    <ArrowDownUp size={17} aria-hidden="true" /> Reordenar
                  </button>
                )}
              </div>
            </header>
            {draft && <p className={styles.instructions}>Arraste ou use as setas para mover uma categoria. Salve para aplicar a nova ordem.</p>}
            {position && <p className={styles.srOnly} role="status">{position}</p>}
            {orderError && (
              <div className={styles.feedback}><Alert>{orderError}</Alert>
                <button type="button" className={base.textLink + ' ' + styles.linkButton} disabled={mutation.pending}
                  onClick={() => void query.refetch().then((result) => {
                    if (result.isSuccess) {
                      setDraft({ original: result.data, order: result.data })
                      setOrderError(undefined)
                      setPosition(undefined)
                    }
                  })}>Restaurar ordem do servidor</button>
              </div>
            )}
            {rows.length === 0 ? (
              <div className={styles.empty}><h3>Nenhuma categoria cadastrada</h3>
                <p>Crie uma categoria para organizar seus projetos.</p>
              </div>
            ) : (
              <ol className={styles.rows} aria-label="Lista de categorias">
                {visible.map((category, index) => (
                  <li key={category.id} className={styles.row} data-category={category.slug} data-target={target === category.id}
                    draggable={Boolean(draft) && !mutation.pending}
                    onDragStart={(event) => {
                      if (!draft || mutation.pending) return
                      dragging.current = category.id
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData(dragType, category.id)
                    }}
                    onDragOver={(event) => {
                      if (!dragging.current || mutation.pending || !Array.from(event.dataTransfer.types).includes(dragType)) return
                      event.preventDefault()
                      event.dataTransfer.dropEffect = 'move'
                      setTarget(category.id === dragging.current ? undefined : category.id)
                    }}
                    onDragEnd={() => { dragging.current = undefined; setTarget(undefined) }}
                    onDrop={(event) => {
                      const id = dragging.current
                      if (!id || event.dataTransfer.getData(dragType) !== id) return
                      event.preventDefault()
                      move(id, index)
                      dragging.current = undefined
                      setTarget(undefined)
                    }}>
                    <div className={styles.rowHeader}>
                      {draft && <GripVertical size={20} className={styles.grip} aria-hidden="true" />}
                      <div className={styles.identity}><h3>{category.name}</h3><span>/{category.slug}</span></div>
                      {draft ? (
                        <div className={styles.tools}>
                          <button type="button" className={base.iconButton} aria-label={'Mover ' + category.name + ' para cima'}
                            disabled={index === 0 || mutation.pending} onClick={() => move(category.id, index - 1)}>
                            <ArrowUp size={19} aria-hidden="true" />
                          </button>
                          <button type="button" className={base.iconButton} aria-label={'Mover ' + category.name + ' para baixo'}
                            disabled={index === visible.length - 1 || mutation.pending} onClick={() => move(category.id, index + 1)}>
                            <ArrowDown size={19} aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div className={styles.tools}>
                          <button type="button" className={base.iconButton} aria-label={'Editar ' + category.name}
                            onClick={() => open({ action: 'edit', category })}><Pencil size={17} aria-hidden="true" /></button>
                          {category.projectCount === 0 && (
                            <button type="button" className={base.iconButton + ' ' + styles.danger} aria-label={'Excluir ' + category.name}
                              onClick={() => open({ action: 'delete', category })}><Trash2 size={18} aria-hidden="true" /></button>
                          )}
                        </div>
                      )}
                    </div>
                    {category.description && <p className={styles.description}>{category.description}</p>}
                    <div className={styles.rowFooter}>
                      <div className={styles.meta}>
                        <span>{number.format(category.projectCount)} {category.projectCount === 1 ? 'projeto' : 'projetos'} · {number.format(category.publishedProjectCount)} {category.publishedProjectCount === 1 ? 'publicado' : 'publicados'}</span>
                        {category.projectCount > 0 && <span className={styles.inUse}>Em uso · exclusão indisponível</span>}
                      </div>
                      <div className={styles.rowActions}>
                        <span>{draft ? 'Posição ' + (index + 1) : 'Prioridade ' + category.sortOrder}</span>
                        {!draft && <Link to={associatedProjects(category.slug)} className={base.textLink}>
                          Visualizar projetos <ArrowRight size={15} aria-hidden="true" />
                        </Link>}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
      {editing && <CategoryEditor key={editing.action === 'edit' ? editing.category.id : 'new'}
        id={editing.action === 'edit' ? editing.category.id : undefined}
        mutation={mutation} onClose={() => setSelection(undefined)} onSuccess={finish} onDirty={setDirty} />}
      {deleting && <DeleteCategory category={deleting} mutation={mutation} onClose={() => setSelection(undefined)} onSuccess={finish} />}
      <Modal title="Sair de categorias?" open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()}>
        <p className={actions.dialogText}>{mutation.pending
          ? 'Aguarde a operação em andamento.' : 'As alterações que ainda não foram salvas serão descartadas.'}</p>
        <div className={actions.dialogActions}>
          <button type="button" className={base.button + ' ' + base.secondary} onClick={() => blocker.reset?.()}>Continuar aqui</button>
          <button type="button" className={base.button} disabled={mutation.pending} onClick={() => blocker.proceed?.()}>Descartar e sair</button>
        </div>
      </Modal>
    </>
  )
}
