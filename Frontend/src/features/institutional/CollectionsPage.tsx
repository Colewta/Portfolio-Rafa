import { useRef, useState } from 'react'
import { useQuery, isCancelledError } from '@tanstack/react-query'
import { ArrowDown, ArrowDownUp, ArrowUp, Ellipsis, GripVertical, Plus } from 'lucide-react'
import { Alert } from '../../Components/admin/Alert'
import base from '../../styles/admin.module.css'
import { orderWrites } from '../../utils/adminOrder'
import { ProjectFailure, ProjectHeader, ProjectLoading } from '../projects/components/ProjectDisplay'
import actions from '../projects/components/ProjectActions.module.css'
import { CollectionEditor, ItemDeletion } from './CollectionDialogs'
import { collections, itemName, platformName } from './collectionForm'
import { orderBatchLimit } from './contract'
import type { Collection, CollectionItem } from './contract'
import { institutionalError } from './institutionalErrors'
import { collectionQuery } from './queries'
import { useInstitutionalMutation } from './useInstitutionalMutation'
import { useInstitutionalGuard } from './useInstitutionalGuard'
import { UnsavedDialog } from './UnsavedDialog'
import styles from './institutional.module.css'

type Selection = { action: 'create' } | { action: 'edit' | 'delete'; item: CollectionItem }
const dragType = 'application/x-portfolio-institutional'
const formatter = new Intl.NumberFormat('pt-BR')

function ItemMenu({ item, disabled, onSelect, onToggle }: {
  item: CollectionItem
  disabled: boolean
  onSelect: (selection: Selection) => void
  onToggle: () => void
}) {
  const menu = useRef<HTMLDetailsElement>(null)
  const button = useRef<HTMLElement>(null)

  function run(action: () => void) {
    button.current?.focus()
    if (menu.current) menu.current.open = false
    action()
  }

  return (
    <details className={actions.menu} ref={menu}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.stopPropagation()
          event.currentTarget.open = false
          button.current?.focus()
        }
      }}>
      <summary className={base.iconButton} ref={button} aria-label={'Ações de ' + itemName(item)} aria-disabled={disabled}
        onClick={(event) => { if (disabled) event.preventDefault() }}>
        <Ellipsis size={21} aria-hidden="true" />
      </summary>
      <div className={actions.menuPanel}>
        <button type="button" disabled={disabled} onClick={() => run(() => onSelect({ action: 'edit', item }))}>Editar</button>
        <button type="button" disabled={disabled} onClick={() => run(onToggle)}>{item.isVisible ? 'Ocultar' : 'Tornar visível'}</button>
        <button type="button" disabled={disabled} data-danger="true" onClick={() => run(() => onSelect({ action: 'delete', item }))}>Excluir</button>
      </div>
    </details>
  )
}

export default function CollectionsPage({ resource }: { resource: Collection }) {
  const config = collections[resource]
  const mutation = useInstitutionalMutation(resource)
  const query = useQuery(collectionQuery(resource))
  const [selected, setSelected] = useState<Selection>()
  const [dirty, setDirty] = useState(false)
  const [draft, setDraft] = useState<{ original: CollectionItem[]; order: CollectionItem[] }>()
  const [dropTarget, setDropTarget] = useState<string>()
  const [announcement, setAnnouncement] = useState<string>()
  const [feedback, setFeedback] = useState<string>()
  const [error, setError] = useState<string>()
  const [restoring, setRestoring] = useState(false)
  const drag = useRef<string>(undefined)
  const createButton = useRef<HTMLButtonElement>(null)
  const rows = query.data ?? []
  const shown = draft?.order ?? rows
  const changes = draft ? orderWrites(draft.original, draft.order) : []
  const pending = mutation.pending || restoring
  const blocker = useInstitutionalGuard(dirty || changes.length > 0 || mutation.pending)
  const visible = rows.filter(({ isVisible }) => isVisible).length

  function select(selection: Selection) {
    setFeedback(undefined)
    setError(undefined)
    setSelected(selection)
  }

  function complete(message: string) {
    if (selected?.action === 'delete') requestAnimationFrame(() => createButton.current?.focus())
    setSelected(undefined)
    setFeedback(message)
  }

  function resetOrder() {
    drag.current = undefined
    setDropTarget(undefined)
    setDraft(undefined)
    setAnnouncement(undefined)
    setError(undefined)
  }

  function move(id: string, destination: number) {
    if (!draft || pending || destination < 0 || destination >= draft.order.length) return
    const index = draft.order.findIndex((row) => row.id === id)
    if (index < 0 || index === destination) return
    const next = [...draft.order]
    const [item] = next.splice(index, 1)
    next.splice(destination, 0, item)
    setDraft({ ...draft, order: next })
    setAnnouncement(itemName(item) + ' · posição ' + (destination + 1) + ' de ' + next.length)
  }

  async function saveOrder() {
    if (!draft || !changes.length || pending) return
    if (changes.length > orderBatchLimit) {
      setError('A API aceita até 100 alterações por lote. Mova um intervalo menor e salve em etapas.')
      return
    }
    setError(undefined)
    try {
      await mutation.run({ kind: 'order', resource, snapshot: draft.original, proposed: shown.map(({ id }) => id), items: changes })
      resetOrder()
      setFeedback('Ordem atualizada.')
    } catch (failure) {
      if (!isCancelledError(failure)) setError(institutionalError(failure))
    }
  }

  async function restore() {
    setRestoring(true)
    try {
      const latest = await query.refetch()
      if (latest.isSuccess) {
        setDraft({ original: latest.data, order: latest.data })
        setAnnouncement(undefined)
        setError(undefined)
      }
    } finally {
      setRestoring(false)
    }
  }

  async function toggle(item: CollectionItem) {
    setFeedback(undefined)
    setError(undefined)
    try {
      await mutation.run({ kind: 'save', resource, id: item.id, fields: { isVisible: !item.isVisible } })
      setFeedback(item.isVisible ? 'Conteúdo ocultado.' : 'Conteúdo disponível na API pública.')
    } catch (failure) {
      if (!isCancelledError(failure)) setError(institutionalError(failure))
    }
  }

  return (
    <>
      <ProjectHeader title={config.title} description={config.description}>
        <button ref={createButton} type="button" className={base.button} disabled={pending || Boolean(draft)}
          onClick={() => select({ action: 'create' })}><Plus size={18} aria-hidden="true" /> {config.create}</button>
      </ProjectHeader>
      {feedback && <Alert info>{feedback}</Alert>}
      {query.isPending && <ProjectLoading label="Carregando registros…" skeleton />}
      {query.isError && <ProjectFailure message={institutionalError(query.error, 'Não foi possível carregar a lista.')}
        retry={() => void query.refetch()} busy={query.isFetching} />}
      {query.data && (
        <>
          <dl className={styles.counts} aria-label="Resumo da lista">
            <div><dt>{config.title}</dt><dd>{formatter.format(rows.length)}</dd></div>
            <div><dt>Visíveis</dt><dd>{formatter.format(visible)}</dd></div>
            <div><dt>Ocultos</dt><dd>{formatter.format(rows.length - visible)}</dd></div>
          </dl>
          <section aria-labelledby="collection-heading">
            <div className={styles.listHeader}>
              <h2 id="collection-heading">Registros cadastrados</h2>
              <div className={styles.tools}>
                {draft ? (
                  <>
                    <button type="button" className={base.button + ' ' + base.secondary} disabled={pending} onClick={resetOrder}>Cancelar reordenação</button>
                    <button type="button" className={base.button} disabled={!changes.length || pending}
                      onClick={() => void saveOrder()}>{mutation.pending ? 'Salvando…' : 'Salvar ordem'}</button>
                  </>
                ) : rows.length > 1 && (
                  <button type="button" className={base.button + ' ' + base.secondary} disabled={pending} onClick={() => {
                    setFeedback(undefined)
                    setError(undefined)
                    setDraft({ original: rows, order: rows })
                  }}><ArrowDownUp size={17} aria-hidden="true" /> Reordenar</button>
                )}
              </div>
            </div>
            {draft && <p className={styles.hint}>Arraste ou use as setas para mover um registro. Salve para aplicar a ordem.</p>}
            {announcement && <span className={styles.srOnly} role="status">{announcement}</span>}
            {error && <Alert>{error}</Alert>}
            {draft && error && <button type="button" className={base.textLink + ' ' + styles.restore}
              disabled={pending} onClick={() => void restore()}>Restaurar ordem do servidor</button>}
            {rows.length === 0 ? <div className={styles.empty}>
              <h3>{resource === 'services' ? 'Nenhum serviço cadastrado' : 'Nenhum link cadastrado'}</h3>
              <p>Novos registros começam ocultos por padrão.</p>
            </div> : (
              <ol className={styles.rows} aria-label={config.title + ' cadastrados'}>
                {shown.map((item, index) => (
                  <li key={item.id} className={styles.row} data-target={dropTarget === item.id}
                    draggable={Boolean(draft) && !pending}
                    onDragStart={(event) => {
                      if (!draft || pending) return
                      drag.current = item.id
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData(dragType, item.id)
                    }}
                    onDragOver={(event) => {
                      if (!drag.current || pending || !Array.from(event.dataTransfer.types).includes(dragType)) return
                      event.preventDefault()
                      event.dataTransfer.dropEffect = 'move'
                      setDropTarget(drag.current === item.id ? undefined : item.id)
                    }}
                    onDragEnd={() => { drag.current = undefined; setDropTarget(undefined) }}
                    onDrop={(event) => {
                      const id = drag.current
                      if (!id || event.dataTransfer.getData(dragType) !== id) return
                      event.preventDefault()
                      move(id, index)
                      drag.current = undefined
                      setDropTarget(undefined)
                    }}>
                    <div className={styles.rowTop}>
                      <div className={styles.rowHeading}>
                        {draft && <GripVertical size={18} aria-hidden="true" />}
                        <div>
                          <h3>{itemName(item)}</h3>
                          {'platform' in item && <span className={styles.hint}>{platformName(item.platform)}</span>}
                        </div>
                      </div>
                      {draft ? <div className={styles.tools}>
                        <button type="button" className={base.iconButton} aria-label={'Mover ' + itemName(item) + ' para cima'}
                          disabled={pending || index === 0} onClick={() => move(item.id, index - 1)}><ArrowUp size={18} aria-hidden="true" /></button>
                        <button type="button" className={base.iconButton} aria-label={'Mover ' + itemName(item) + ' para baixo'}
                          disabled={pending || index === shown.length - 1} onClick={() => move(item.id, index + 1)}><ArrowDown size={18} aria-hidden="true" /></button>
                      </div> : <ItemMenu item={item} disabled={pending} onSelect={select} onToggle={() => void toggle(item)} />}
                    </div>
                    {'description' in item && item.description && <p className={styles.rowDescription}>{item.description}</p>}
                    {'url' in item && <p className={styles.rowDescription}>{item.url}</p>}
                    <div className={styles.rowMeta}>
                      <span className={styles.status} data-visible={item.isVisible}>{item.isVisible ? 'Visível no portfólio' : 'Oculto no portfólio'}</span>
                      <span>{draft ? 'Posição ' + (index + 1) : 'Prioridade ' + item.sortOrder}</span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
      {selected && selected.action !== 'delete' && (
        <CollectionEditor key={selected.action === 'edit' ? selected.item.id : 'create'}
          id={selected.action === 'edit' ? selected.item.id : undefined} resource={resource} mutation={mutation}
          onClose={() => setSelected(undefined)} onSuccess={complete} onDirty={setDirty} />
      )}
      {selected?.action === 'delete' && (
        <ItemDeletion item={selected.item} resource={resource} mutation={mutation}
          onClose={() => setSelected(undefined)} onSuccess={complete} />
      )}
      <UnsavedDialog blocker={blocker} pending={mutation.pending} />
    </>
  )
}
