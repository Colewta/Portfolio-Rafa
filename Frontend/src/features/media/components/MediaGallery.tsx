import { useRef, useState } from 'react'
import { ArrowDown, ArrowDownUp, ArrowUp, Ellipsis, GripVertical, Star } from 'lucide-react'
import { isCancelledError } from '@tanstack/react-query'
import { Alert } from '../../../Components/admin/Alert'
import base from '../../../styles/admin.module.css'
import { orderWrites } from '../../../utils/adminOrder'
import { imageTypeLabels, mediaLimits } from '../mediaContract'
import type { GalleryImage } from '../mediaContract'
import { mediaErrorMessage } from '../mediaErrors'
import { displayName, originalSource } from '../mediaPresentation'
import { GalleryOrderConflict } from '../useMediaMutation'
import type { useMediaMutation } from '../useMediaMutation'
import { MediaImage } from './MediaImage'
import styles from './MediaGallery.module.css'

export type GalleryAction = 'view' | 'edit' | 'cover' | 'clear' | 'delete'
export type GallerySelection = { image: GalleryImage; action: GalleryAction }

function ImageActions({ image, onAction, disabled }: {
  disabled: boolean
  image: GalleryImage
  onAction: (selection: GallerySelection) => void
}) {
  const summary = useRef<HTMLElement>(null)
  const menu = useRef<HTMLDetailsElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const original = originalSource(image)
  const name = displayName(image)

  function closeMenu() {
    summary.current?.focus()
    if (menu.current) menu.current.open = false
  }

  function select(action: GalleryAction) {
    if (disabled) return
    closeMenu()
    onAction({ action, image })
  }

  return (
    <details className={styles.menu} ref={menu}
      onToggle={(event) => {
        const details = event.currentTarget
        const anchor = summary.current?.getBoundingClientRect()
        if (!details.open || !anchor || !panel.current) return
        const spaceBelow = window.innerHeight - anchor.bottom
        details.dataset.side = spaceBelow < panel.current.offsetHeight && anchor.top > spaceBelow ? 'above' : 'below'
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.stopPropagation()
          summary.current?.focus()
          event.currentTarget.open = false
        }
      }}>
      <summary ref={summary} className={base.iconButton} aria-disabled={disabled}
        onClick={(event) => { if (disabled) event.preventDefault() }} aria-label={'Ações de ' + name}>
        <Ellipsis size={22} aria-hidden="true" />
      </summary>
      <div ref={panel} className={styles.menuPanel}>
        <button type="button" onClick={() => select('view')}>Visualizar</button>
        <button type="button" onClick={() => select('edit')}>Editar informações</button>
        {image.isCover
          ? <button type="button" onClick={() => select('clear')}>Remover marcação de capa</button>
          : <button type="button" onClick={() => select('cover')}>Definir como capa</button>}
        {original && <a href={original} download onClick={closeMenu}>Baixar original</a>}
        <button type="button" className={styles.dangerText} onClick={() => select('delete')}>Excluir imagem</button>
      </div>
    </details>
  )
}

const mediaDragType = 'application/x-portfolio-image'

export function MediaGallery({ images, disabled, onAction, mutation, onDirty, onMessage }: {
  images: GalleryImage[]
  disabled: boolean
  mutation: ReturnType<typeof useMediaMutation>
  onAction: (selection: GallerySelection) => void
  onDirty: (dirty: boolean) => void
  onMessage: (message: string) => void
}) {
  const [draft, setDraft] = useState<{ original: GalleryImage[]; order: GalleryImage[] }>()
  const dragging = useRef<string>(undefined)
  const [dropTarget, setDropTarget] = useState<string>()
  const [error, setError] = useState<string>()
  const [positions, setPositions] = useState<string>()
  const saving = useRef(false)
  const visible = draft?.order ?? images
  const changes = draft ? orderWrites(draft.original, draft.order) : []

  function begin() {
    setError(undefined)
    setPositions(undefined)
    setDraft({ original: images, order: images })
    onDirty(true)
  }

  function end() {
    setDraft(undefined)
    setError(undefined)
    setPositions(undefined)
    onDirty(false)
  }

  function move(id: string, target: number) {
    if (!draft || disabled || saving.current || target < 0 || target >= draft.order.length) return
    const index = draft.order.findIndex((image) => image.id === id)
    if (index < 0 || index === target) return
    const next = [...draft.order]
    const [image] = next.splice(index, 1)
    next.splice(target, 0, image)
    setDraft({ ...draft, order: next })
    setPositions(displayName(image) + ' · posição ' + (target + 1) + ' de ' + next.length)
  }

  async function save() {
    if (!draft || !changes.length || saving.current) return
    if (changes.length > mediaLimits.reorderItems) {
      setError('A API aceita até 100 alterações por operação. Reduza o intervalo movimentado e salve em etapas.')
      return
    }

    saving.current = true
    setError(undefined)
    try {
      await mutation.run({ kind: 'reorder', snapshot: draft.original, items: changes })
      end()
      onMessage('Ordem da galeria atualizada.')
    } catch (failure) {
      if (!isCancelledError(failure)) {
        setError(failure instanceof GalleryOrderConflict
          ? 'A galeria mudou durante a reordenação. Restaure a ordem confirmada antes de continuar.'
          : mediaErrorMessage(failure, 'Não foi possível salvar a ordem.'))
      }
    } finally {
      saving.current = false
    }
  }

  return (
    <section aria-labelledby="gallery-title" className={styles.gallery}>
      <header className={styles.galleryHeader}>
        <div className={styles.headingCount}>
          <h2 id="gallery-title">Imagens do projeto</h2>
          <span>{images.length} {images.length === 1 ? 'imagem' : 'imagens'}</span>
        </div>
        <div className={styles.controls}>
          {draft ? (
            <>
              <button type="button" className={base.button + ' ' + base.secondary} onClick={end} disabled={disabled}>Cancelar reordenação</button>
              <button type="button" className={base.button} disabled={!changes.length || disabled} onClick={() => void save()}>Salvar ordem</button>
            </>
          ) : (
            <button type="button" className={base.button + ' ' + base.secondary} onClick={begin}
              disabled={images.length < 2 || disabled}><ArrowDownUp size={17} aria-hidden="true" /> Reordenar</button>
          )}
        </div>
      </header>
      {draft && <p className={styles.instructions}>Arraste as imagens ou use as setas. Salve para aplicar a nova ordem.</p>}
      {positions && <p className={styles.srOnly} role="status">{positions}</p>}
      {error && (
        <div className={styles.orderError}>
          <Alert>{error}</Alert>
          <button type="button" className={base.button + ' ' + base.secondary} onClick={begin} disabled={disabled}>
            Restaurar ordem confirmada
          </button>
        </div>
      )}
      {visible.length === 0 ? (
        <div className={styles.empty}>
          <h3>A galeria ainda está vazia</h3>
          <p>Selecione as primeiras imagens do projeto na área de upload.</p>
        </div>
      ) : (
        <ol className={styles.cards} aria-label="Galeria do projeto">
          {visible.map((image, index) => {
            const name = displayName(image)
            return (
              <li key={image.id} className={styles.card} data-drop={dropTarget === image.id}
                draggable={Boolean(draft) && !disabled}
                onDragStart={(event) => {
                  if (!draft || disabled) return
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData(mediaDragType, image.id)
                  dragging.current = image.id
                }}
                onDragEnd={() => { dragging.current = undefined; setDropTarget(undefined) }}
                onDragOver={(event) => {
                  if (!draft || !dragging.current || disabled || !Array.from(event.dataTransfer.types).includes(mediaDragType)) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                  setDropTarget(dragging.current === image.id ? undefined : image.id)
                }}
                onDrop={(event) => {
                  const dragged = dragging.current
                  if (!draft || disabled || !dragged || event.dataTransfer.getData(mediaDragType) !== dragged) return
                  event.preventDefault()
                  move(dragged, index)
                  dragging.current = undefined
                  setDropTarget(undefined)
                }}
              >
                {draft ? <MediaImage image={image} size="thumbnail" /> : (
                  <button
                    className={styles.previewButton}
                    type="button"
                    disabled={disabled}
                    aria-label={'Visualizar ' + name}
                    onClick={() => onAction({ image, action: 'view' })}
                  >
                    <MediaImage image={image} size="thumbnail" />
                  </button>
                )}
                <div className={styles.cardBody}>
                  <div className={styles.cardMeta}>
                    <span aria-label={'Posição ' + (index + 1)}>{String(index + 1).padStart(2, '0')}</span>
                    {image.isCover && <span className={styles.cover}><Star size={13} aria-hidden="true" /> Capa</span>}
                  </div>
                  <div className={styles.cardFoot}>
                    <div className={styles.cardText}><h3>{name}</h3><p>{imageTypeLabels[image.type]}</p></div>
                    {!draft && <ImageActions image={image} onAction={onAction} disabled={disabled} />}
                    {draft && (
                      <div className={styles.moveButtons}>
                        <GripVertical className={styles.grip} size={18} aria-hidden="true" />
                        <button type="button" className={base.iconButton} disabled={index <= 0 || disabled}
                          aria-label={'Mover ' + name + ' para cima'} onClick={() => move(image.id, index - 1)}>
                          <ArrowUp size={18} aria-hidden="true" />
                        </button>
                        <button type="button" className={base.iconButton} disabled={index >= visible.length - 1 || disabled}
                          aria-label={'Mover ' + name + ' para baixo'} onClick={() => move(image.id, index + 1)}>
                          <ArrowDown size={18} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
