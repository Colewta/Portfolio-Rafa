import { useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { isCancelledError, useQuery } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router'
import { Alert } from '../../Components/admin/Alert'
import { Modal } from '../../Components/admin/Modal'
import { ApiHttpError } from '../../services/api/errors'
import base from '../../styles/admin.module.css'
import actions from '../projects/components/ProjectActions.module.css'
import controls from '../projects/components/ProjectFilters.module.css'
import { ProjectFailure, ProjectLoading } from '../projects/components/ProjectDisplay'
import { categoryChanges, categoryFields, categoryFormSchema } from './categoryContract'
import type { AdminCategory, CategoryFields } from './categoryContract'
import { categoryErrorMessage } from './categoryErrors'
import { associatedProjects } from './categoryNavigation'
import { categoryQuery } from './categoryQueries'
import type { useCategoryMutation } from './useCategoryMutation'
import styles from './CategoriesPage.module.css'

type DialogProps = {
  mutation: ReturnType<typeof useCategoryMutation>
  onClose: () => void
  onSuccess: (message: string) => void
}

type EditorProps = DialogProps & { onDirty: (value: boolean) => void }

function CategoryForm({ category, mutation, onClose, onSuccess, onDirty }: EditorProps & { category?: AdminCategory }) {
  const [original] = useState(category)
  const [discard, setDiscard] = useState(false)
  const [failure, setFailure] = useState<string>()
  const submitting = useRef(false)
  const creating = !original
  const form = useForm<CategoryFields>({
    defaultValues: categoryFields(original),
    resolver: zodResolver(categoryFormSchema(creating)),
  })
  const { register, control, handleSubmit, setError, formState: { errors, isDirty, isSubmitting } } = form

  const slug = useWatch({ control, name: 'slug' })

  useEffect(() => { onDirty(isDirty) }, [isDirty, onDirty])
  useEffect(() => () => onDirty(false), [onDirty])

  function dismiss() {
    if (submitting.current) return
    if (isDirty) setDiscard(true)
    else onClose()
  }

  async function save(values: CategoryFields) {
    setFailure(undefined)
    try {
      if (!original) {
        await mutation.run({ kind: 'create', input: {
          name: values.name, slug: values.slug || undefined, description: values.description || undefined,
          sortOrder: values.priority ? Number(values.priority) : undefined,
        } })
      } else {
        const input = categoryChanges(values, original)
        if (!Object.keys(input).length) {
          setFailure('Altere ao menos um campo para salvar.')
          return
        }
        await mutation.run({ kind: 'update', id: original.id, input })
      }
      onSuccess(creating ? 'Categoria criada.' : 'Categoria atualizada.')
    } catch (error) {
      if (isCancelledError(error)) return
      const message = categoryErrorMessage(error)
      if (error instanceof ApiHttpError && error.code === 'CATEGORY_SLUG_CONFLICT') {
        setError('slug', { message })
      } else {
        setFailure(message)
      }
    }
  }

  return (
    <Modal title={creating ? 'Nova categoria' : 'Editar categoria'} open onClose={dismiss}>
      <form noValidate onSubmit={(event) => {
        event.preventDefault()
        if (submitting.current || discard) return
        submitting.current = true
        void handleSubmit(save)(event).finally(() => { submitting.current = false })
      }}>
        {failure && <Alert>{failure}</Alert>}
        <fieldset className={styles.fields} disabled={isSubmitting || discard}>
          <legend className={styles.srOnly}>Dados da categoria</legend>
          <label>Nome
            <input className={controls.control} {...register('name')} required maxLength={120}
              aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'category-name-error' : undefined} />
            {errors.name && <span id="category-name-error" className={styles.error}>{errors.name.message}</span>}
          </label>
          <label><span>Slug {creating && <small className={styles.optional}>(opcional)</small>}</span>
            <input className={controls.control} {...register('slug')} required={!creating}
              maxLength={120} spellCheck={false} autoCapitalize="none"
              aria-invalid={Boolean(errors.slug)} aria-describedby={errors.slug ? 'category-slug-help category-slug-error' : 'category-slug-help'} />
            <span id="category-slug-help" className={styles.optional}>
              {creating ? 'Identificador usado na URL. Se ficar em branco, a API gera um pelo nome.' : 'Identificador usado nas URLs e nos filtros.'}
            </span>
            {errors.slug && <span id="category-slug-error" className={styles.error} role="alert">{errors.slug.message}</span>}
          </label>
          {original && slug.trim() !== original.slug && (
            <Alert info>Alterar o slug pode afetar URLs e filtros compartilhados anteriormente.</Alert>
          )}
          <label><span>Descrição <small className={styles.optional}>(opcional)</small></span>
            <textarea className={controls.control} {...register('description')} maxLength={2000} rows={3}
              aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? 'category-description-error' : undefined} />
            {errors.description && <span id="category-description-error" className={styles.error}>{errors.description.message}</span>}
          </label>
          <label><span>Prioridade {creating && <small className={styles.optional}>(opcional)</small>}</span>
            <input className={controls.control} {...register('priority')} inputMode="numeric" maxLength={10}
              aria-invalid={Boolean(errors.priority)}
              aria-describedby={errors.priority ? 'category-priority-help category-priority-error' : 'category-priority-help'} />
            <span id="category-priority-help" className={styles.optional}>Números menores aparecem primeiro.</span>
            {errors.priority && <span id="category-priority-error" className={styles.error}>{errors.priority.message}</span>}
          </label>
        </fieldset>
        {discard ? (
          <>
            <Alert info>Descartar as alterações desta categoria?</Alert>
            <div className={actions.dialogActions}>
              <button type="button" className={base.button + ' ' + base.secondary} onClick={() => setDiscard(false)}>Continuar editando</button>
              <button type="button" className={base.button} onClick={onClose}>Descartar e fechar</button>
            </div>
          </>
        ) : (
          <div className={actions.dialogActions}>
            <button type="button" className={base.button + ' ' + base.secondary} onClick={dismiss} disabled={isSubmitting}>Cancelar</button>
            <button type="submit" className={base.button} disabled={isSubmitting || (!creating && !isDirty)}>
              {isSubmitting ? 'Salvando…' : creating ? 'Criar categoria' : 'Salvar alterações'}
            </button>
          </div>
        )}
      </form>
    </Modal>
  )
}

function EditCategory({ id, ...props }: EditorProps & { id: string }) {
  const detail = useQuery(categoryQuery(id))
  if (detail.data) return <CategoryForm category={detail.data} {...props} />

  return (
    <Modal title="Editar categoria" open onClose={props.onClose}>
      {detail.isError ? (
        <ProjectFailure message={categoryErrorMessage(detail.error, 'Não foi possível carregar a categoria.')}
          retry={() => void detail.refetch()} busy={detail.isFetching} />
      ) : <ProjectLoading label="Carregando categoria…" />}
      <button type="button" className={base.textLink + ' ' + styles.linkButton} onClick={props.onClose}>Fechar</button>
    </Modal>
  )
}

export function CategoryEditor({ id, ...props }: EditorProps & { id?: string }) {
  return id ? <EditCategory id={id} {...props} /> : <CategoryForm {...props} />
}

export function DeleteCategory({ category, mutation, onClose, onSuccess }: DialogProps & { category: AdminCategory }) {
  const [failure, setFailure] = useState<string>()
  const [inUse, setInUse] = useState(false)
  const submitting = useRef(false)
  const unavailable = category.projectCount > 0 || inUse

  async function remove() {
    if (submitting.current || unavailable) return
    submitting.current = true
    setFailure(undefined)
    try {
      await mutation.run({ kind: 'delete', id: category.id })
      onSuccess('Categoria excluída.')
    } catch (error) {
      if (!isCancelledError(error)) {
        setFailure(categoryErrorMessage(error))
        if (error instanceof ApiHttpError && error.code === 'CATEGORY_IN_USE') setInUse(true)
      }
    } finally {
      submitting.current = false
    }
  }

  return (
    <Modal title="Excluir categoria?" open onClose={() => { if (!submitting.current) onClose() }}>
      <p className={actions.dialogText}><strong>{category.name}</strong></p>
      {failure && <Alert>{failure}</Alert>}
      {unavailable ? (
        <>
          <p className={actions.dialogText}>Exclusão indisponível enquanto houver projetos associados.</p>
          <Link className={base.textLink} to={associatedProjects(category.slug)}>Visualizar projetos</Link>
        </>
      ) : <p className={actions.dialogText}>A exclusão é definitiva.</p>}
      <div className={actions.dialogActions}>
        <button type="button" className={base.button + ' ' + base.secondary} disabled={mutation.pending} onClick={onClose}>Cancelar</button>
        <button type="button" className={base.button} data-danger="true" disabled={mutation.pending || unavailable}
          onClick={() => void remove()}>
          {mutation.pending ? 'Excluindo…' : 'Excluir categoria'}
        </button>
      </div>
    </Modal>
  )
}
