import { useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, isCancelledError } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Alert } from '../../../Components/admin/Alert'
import { Modal } from '../../../Components/admin/Modal'
import base from '../../../styles/admin.module.css'
import actions from '../../projects/components/ProjectActions.module.css'
import controls from '../../projects/components/ProjectFilters.module.css'
import { imageFormSchema, mediaLimits } from '../mediaContract'
import type { GalleryImage, ImageFormFields, ImagePatch } from '../mediaContract'
import { mediaErrorMessage } from '../mediaErrors'
import { displayName } from '../mediaPresentation'
import { imageQuery } from '../mediaQueries'
import type { useMediaMutation } from '../useMediaMutation'
import type { GallerySelection } from './MediaGallery'
import { MediaImage } from './MediaImage'
import { TypeOptions } from './MediaFields'
import styles from './ImageDialogs.module.css'

type ImageDialogProps = {
  mutation: ReturnType<typeof useMediaMutation>
  onClose: () => void
  onSuccess: (message: string) => void
}

export function ConfirmImageAction({ selection, mutation, onClose, onSuccess }: ImageDialogProps & {
  selection: GallerySelection & { action: 'cover' | 'clear' | 'delete' }
}) {
  const { action, image } = selection
  const [error, setError] = useState<string>()
  const submitting = useRef(false)
  const title = action === 'cover' ? 'Definir como capa' : action === 'clear' ? 'Remover marcação de capa' : 'Excluir imagem'
  const description = action === 'cover' ? 'Esta imagem substituirá a capa atual, caso exista.'
    : action === 'clear' ? 'A imagem continuará na galeria. O projeto ficará sem capa.'
      : image.isCover ? 'A exclusão é definitiva. O projeto ficará sem capa e a remoção dos arquivos será iniciada.'
        : 'A exclusão é definitiva. A imagem sairá do projeto e a remoção dos arquivos será iniciada.'

  function dismiss() {
    if (!submitting.current) onClose()
  }

  async function confirm() {
    if (submitting.current) return
    submitting.current = true
    setError(undefined)
    try {
      await mutation.run(action === 'clear' ? { kind: 'clear' }
        : { kind: action, imageId: image.id })
      onSuccess(action === 'cover' ? 'Capa atualizada.' : action === 'clear' ? 'Marcação de capa removida.' : 'Imagem excluída da galeria.')
    } catch (failure) {
      if (!isCancelledError(failure)) setError(mediaErrorMessage(failure))
    } finally {
      submitting.current = false
    }
  }

  return (
    <Modal title={title + '?'} open onClose={dismiss}>
      <p className={actions.dialogText}><strong>{displayName(image)}</strong></p>
      {action === 'delete' && <div className={styles.confirmPreview}><MediaImage image={image} size="thumbnail" eager /></div>}
      <p className={actions.dialogText}>{description}</p>
      {error && <Alert>{error}</Alert>}
      <div className={actions.dialogActions}>
        <button type="button" className={base.button + ' ' + base.secondary} disabled={mutation.busy} onClick={dismiss}>Cancelar</button>
        <button type="button" className={base.button} data-danger={action === 'delete'}
          disabled={mutation.busy} onClick={() => void confirm()}>{mutation.busy ? 'Salvando…' : title}</button>
      </div>
    </Modal>
  )
}

function EditImageFields({ image, mutation, onDirty, onClose, onSuccess }: ImageDialogProps & {
  image: GalleryImage
  onDirty: (dirty: boolean) => void
}) {
  const [error, setError] = useState<string>()
  const [leave, setLeave] = useState(false)
  const submitting = useRef(false)
  const { register, handleSubmit, formState: { errors, isDirty, isSubmitting } } = useForm<ImageFormFields>({
    resolver: zodResolver(imageFormSchema),
    defaultValues: { alt: image.alt, caption: image.caption ?? '', type: image.type, sortOrder: String(image.sortOrder) },
  })

  useEffect(() => { onDirty(isDirty) }, [isDirty, onDirty])
  useEffect(() => () => onDirty(false), [onDirty])

  function dismiss() {
    if (submitting.current) return
    if (isDirty) setLeave(true)
    else onClose()
  }

  async function save(values: ImageFormFields) {
    setError(undefined)
    const input: ImagePatch = {}
    if (values.alt !== image.alt.trim()) input.alt = values.alt
    if (values.caption !== (image.caption ?? '').trim()) input.caption = values.caption || null
    if (values.type !== image.type) input.type = values.type
    if (Number(values.sortOrder) !== image.sortOrder) input.sortOrder = Number(values.sortOrder)
    if (!Object.keys(input).length) {
      setError('Altere ao menos um campo para salvar.')
      return
    }
    try {
      await mutation.run({ kind: 'edit', imageId: image.id, input })
      onSuccess('Informações da imagem atualizadas.')
    } catch (failure) {
      if (!isCancelledError(failure)) setError(mediaErrorMessage(failure))
    }
  }

  return (
    <Modal title="Editar informações" open onClose={dismiss}>
      <p className={actions.dialogText}>{displayName(image)}</p>
      <form noValidate onSubmit={(event) => {
        event.preventDefault()
        if (submitting.current || leave) return
        submitting.current = true
        void handleSubmit(save)(event).finally(() => { submitting.current = false })
      }}>
        {error && <Alert>{error}</Alert>}
        <fieldset className={styles.fields} disabled={isSubmitting || leave}>
          <legend className={styles.srOnly}>Metadados da imagem</legend>
          <label>Texto alternativo
            <textarea className={controls.control} rows={3} maxLength={mediaLimits.alt} required
              {...register('alt')} aria-invalid={Boolean(errors.alt)} aria-describedby={errors.alt ? 'edit-alt-error' : undefined} />
            {errors.alt && <span id="edit-alt-error" className={styles.error}>{errors.alt.message}</span>}
          </label>
          <label>Legenda
            <textarea className={controls.control} rows={2} maxLength={mediaLimits.caption} {...register('caption')} />
          </label>
          <label>Tipo
            <select className={controls.control} {...register('type')}><TypeOptions /></select>
          </label>
          <label>Prioridade na galeria
            <input className={controls.control} inputMode="numeric" maxLength={10} {...register('sortOrder')}
              aria-invalid={Boolean(errors.sortOrder)} aria-describedby={errors.sortOrder ? 'edit-order-error' : undefined} />
            {errors.sortOrder && <span id="edit-order-error" className={styles.error}>{errors.sortOrder.message}</span>}
          </label>
        </fieldset>
        {leave ? (
          <>
            <Alert info>Descartar as alterações nas informações desta imagem?</Alert>
            <div className={actions.dialogActions}>
              <button type="button" className={base.button + ' ' + base.secondary} onClick={() => setLeave(false)}>Continuar editando</button>
              <button type="button" className={base.button} onClick={onClose}>Descartar e fechar</button>
            </div>
          </>
        ) : (
          <div className={actions.dialogActions}>
            <button type="button" className={base.button + ' ' + base.secondary} onClick={dismiss} disabled={isSubmitting}>Cancelar</button>
            <button type="submit" className={base.button} disabled={!isDirty || isSubmitting}>
              {isSubmitting ? 'Salvando…' : 'Salvar informações'}
            </button>
          </div>
        )}
      </form>
    </Modal>
  )
}

export function EditImageDialog({ projectId, image, ...props }: ImageDialogProps & {
  projectId: string
  image: GalleryImage
  onDirty: (dirty: boolean) => void
}) {
  const query = useQuery(imageQuery(projectId, image.id))
  if (query.data) return <EditImageFields image={query.data} {...props} />
  return (
    <Modal title="Editar informações" open onClose={props.onClose}>
      {query.isError
        ? <Alert>{mediaErrorMessage(query.error, 'Não foi possível carregar a imagem.')}</Alert>
        : <p role="status">Carregando informações…</p>}
      <button type="button" className={base.button + ' ' + base.secondary} onClick={props.onClose}>Fechar</button>
    </Modal>
  )
}
