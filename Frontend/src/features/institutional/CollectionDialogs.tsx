import { useEffect, useRef, useState } from 'react'
import { isCancelledError, useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Modal } from '../../Components/admin/Modal'
import { Alert } from '../../Components/admin/Alert'
import base from '../../styles/admin.module.css'
import controls from '../projects/components/ProjectFilters.module.css'
import actions from '../projects/components/ProjectActions.module.css'
import { ProjectFailure, ProjectLoading } from '../projects/components/ProjectDisplay'
import type { Collection, CollectionItem } from './contract'
import { collectionPayload, collections, collectionSchema, itemFields, itemName, platforms } from './collectionForm'
import type { ItemFields } from './collectionForm'
import { institutionalError } from './institutionalErrors'
import { itemQuery } from './queries'
import type { useInstitutionalMutation } from './useInstitutionalMutation'
import styles from './institutional.module.css'

type DialogProps = {
  resource: Collection
  mutation: ReturnType<typeof useInstitutionalMutation>
  onClose: () => void
  onSuccess: (message: string) => void
}

type EditProps = DialogProps & { onDirty: (dirty: boolean) => void }

function EditFields({ resource, item, mutation, onClose, onSuccess, onDirty }: EditProps & { item?: CollectionItem }) {
  const config = collections[resource]
  const isSocial = resource === 'social-links'
  const [original] = useState(item)
  const [failure, setFailure] = useState<string>()
  const [discard, setDiscard] = useState(false)
  const submitting = useRef(false)
  const { register, handleSubmit, formState: { isDirty, errors, isSubmitting } } = useForm<ItemFields>({
    defaultValues: itemFields(original),
    resolver: zodResolver(collectionSchema(resource)),
  })

  useEffect(() => { onDirty(isDirty) }, [isDirty, onDirty])
  useEffect(() => () => onDirty(false), [onDirty])

  function dismiss() {
    if (submitting.current) return
    if (isDirty) setDiscard(true)
    else onClose()
  }

  async function save(values: ItemFields) {
    const fields = collectionPayload(resource, values, original)
    setFailure(undefined)
    if (!Object.keys(fields).length) {
      setFailure('Altere ao menos um campo para salvar.')
      return
    }

    try {
      await mutation.run({ kind: 'save', resource, id: original?.id, fields })
      onSuccess(original ? 'Alterações salvas.' : isSocial ? 'Link cadastrado.' : 'Serviço cadastrado.')
    } catch (error) {
      if (!isCancelledError(error)) setFailure(institutionalError(error))
    }
  }

  function attributes(name: keyof ItemFields) {
    return {
      ...register(name),
      id: 'item-' + name,
      className: controls.control,
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? 'item-' + name + '-error' : undefined,
    }
  }

  function errorMessage(name: keyof ItemFields) {
    return errors[name] && <p id={'item-' + name + '-error'} className={styles.error}>{errors[name]?.message}</p>
  }

  return (
    <Modal title={original ? 'Editar ' + config.singular : config.create} open onClose={dismiss}>
      <form noValidate onSubmit={(event) => {
        event.preventDefault()
        if (submitting.current || discard) return
        submitting.current = true
        void handleSubmit(save)(event).finally(() => { submitting.current = false })
      }}>
        {failure && <Alert>{failure}</Alert>}
        <fieldset className={styles.dialogFields} disabled={isSubmitting || discard}>
          <legend className={styles.srOnly}>Informações do {config.singular}</legend>
          <div className={styles.field}>
            <label htmlFor="item-name">{isSocial ? 'Rótulo' : 'Título'}</label>
            <input {...attributes('name')} required maxLength={isSocial ? 100 : 140} />
            {errorMessage('name')}
          </div>
          {isSocial ? (
            <>
              <div className={styles.field}>
                <label htmlFor="item-platform">Plataforma</label>
                <input {...attributes('platform')} required list="institutional-platforms" autoCapitalize="none" maxLength={48} />
                <datalist id="institutional-platforms">
                  {Object.entries(platforms).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </datalist>
                {errorMessage('platform')}
              </div>
              <div className={styles.field}>
                <label htmlFor="item-url">URL HTTPS</label>
                <input {...attributes('url')} type="url" required maxLength={2048} />
                {errorMessage('url')}
              </div>
            </>
          ) : (
            <div className={styles.field}>
              <label htmlFor="item-description">Descrição</label>
              <textarea {...attributes('description')} rows={5} maxLength={4000} />
              {errorMessage('description')}
            </div>
          )}
          <div className={styles.field}>
            <label htmlFor="item-priority">Prioridade</label>
            <input {...attributes('priority')} inputMode="numeric" maxLength={10} />
            {errorMessage('priority')}
          </div>
          <div>
            <label className={styles.checkbox}><input type="checkbox" {...register('isVisible')} aria-describedby="item-visibility" /> Visível no portfólio</label>
            <p id="item-visibility" className={styles.hint}>Ao salvar como visível, o conteúdo fica disponível na API pública.</p>
          </div>
        </fieldset>
        {discard ? (
          <>
            <Alert info>Descartar as alterações deste formulário?</Alert>
            <div className={actions.dialogActions}>
              <button type="button" className={base.button + ' ' + base.secondary} onClick={() => setDiscard(false)}>Continuar editando</button>
              <button type="button" className={base.button} onClick={onClose}>Descartar e fechar</button>
            </div>
          </>
        ) : (
          <div className={actions.dialogActions}>
            <button type="button" className={base.button + ' ' + base.secondary} onClick={dismiss} disabled={isSubmitting}>Cancelar</button>
            <button type="submit" className={base.button} disabled={isSubmitting || (Boolean(original) && !isDirty)}>
              {isSubmitting ? 'Salvando…' : original ? 'Salvar alterações' : 'Cadastrar ' + config.singular}
            </button>
          </div>
        )}
      </form>
    </Modal>
  )
}

function EditItem({ id, ...props }: EditProps & { id: string }) {
  const query = useQuery(itemQuery(props.resource, id))
  if (query.data) return <EditFields item={query.data} {...props} />
  return (
    <Modal title={'Editar ' + collections[props.resource].singular} open onClose={props.onClose}>
      {query.isError
        ? <ProjectFailure message={institutionalError(query.error, 'Não foi possível carregar o registro.')}
          retry={() => void query.refetch()} busy={query.isFetching} />
        : <ProjectLoading label="Carregando registro…" />}
      <button type="button" className={base.button + ' ' + base.secondary} onClick={props.onClose}>Cancelar</button>
    </Modal>
  )
}

export function CollectionEditor({ id, ...props }: EditProps & { id?: string }) {
  return id ? <EditItem id={id} {...props} /> : <EditFields {...props} />
}

export function ItemDeletion({ resource, item, mutation, onClose, onSuccess }: DialogProps & { item: CollectionItem }) {
  const [failure, setFailure] = useState<string>()
  const submitting = useRef(false)
  const title = 'Excluir ' + collections[resource].singular

  async function remove() {
    if (submitting.current) return
    submitting.current = true
    setFailure(undefined)
    try {
      await mutation.run({ kind: 'delete', resource, id: item.id })
      onSuccess(resource === 'services' ? 'Serviço excluído.' : 'Link excluído.')
    } catch (error) {
      if (!isCancelledError(error)) setFailure(institutionalError(error))
    } finally {
      submitting.current = false
    }
  }

  return (
    <Modal title={title + '?'} open onClose={() => { if (!submitting.current) onClose() }}>
      <p className={actions.dialogText}><strong>{itemName(item)}</strong></p>
      <p className={actions.dialogText}>A exclusão é definitiva.{item.isVisible ? ' O conteúdo deixará de estar disponível no portfólio.' : ''}</p>
      {failure && <Alert>{failure}</Alert>}
      <div className={actions.dialogActions}>
        <button type="button" className={base.button + ' ' + base.secondary} disabled={mutation.pending} onClick={onClose}>Cancelar</button>
        <button type="button" className={base.button} data-danger="true" disabled={mutation.pending}
          onClick={() => void remove()}>{mutation.pending ? 'Excluindo…' : title}</button>
      </div>
    </Modal>
  )
}
