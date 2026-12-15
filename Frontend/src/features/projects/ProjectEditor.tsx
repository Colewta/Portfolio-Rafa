import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { isCancelledError, useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useBeforeUnload, useBlocker, useLocation, useNavigate, useParams } from 'react-router'
import type { BlockerFunction } from 'react-router'
import { useAdminFeedback } from '../../Components/admin/adminFeedback'
import { Alert } from '../../Components/admin/Alert'
import { Modal } from '../../Components/admin/Modal'
import { ApiHttpError } from '../../services/api/errors'
import { resetSavedFields } from '../../utils/resetSavedFields'
import base from '../../styles/admin.module.css'
import { ProjectActionDialog } from './components/ProjectActions'
import { actionMessage } from './projectPresentation'
import type { SelectedAction } from './projectPresentation'
import { ProjectDetails } from './components/ProjectDetails'
import { FeaturedMark, ProjectFailure, ProjectHeader, ProjectLoading, ProjectStatusTag } from './components/ProjectDisplay'
import { ProjectTabs } from './components/ProjectTabs'
import { ProjectFormFields } from './components/ProjectFormFields'
import { resourceId } from './projectContract'
import type { Category, Project } from './projectContract'
import { projectErrorMessage } from './projectErrors'
import { projectListPath } from './projectFilters'
import { projectFormSchema, projectFormValues, updateInput } from './projectForm'
import type { ProjectFormValues } from './projectForm'
import { projectQuery } from './projectQueries'
import { categoriesQuery } from '../categories/categoryQueries'
import { useProjectMutation } from './useProjectMutation'
import actions from './components/ProjectActions.module.css'
import styles from './ProjectEditor.module.css'

function ProjectForm({ project, categories, listSearch }: {
  project: Project
  categories: Category[]
  listSearch: string
}) {
  const navigate = useNavigate()
  const mutation = useProjectMutation()
  const slugEditable = project.status === 'DRAFT'
  const submitting = useRef(false)
  const allowNavigation = useRef(false)
  const [error, setError] = useState<string>()
  const notify = useAdminFeedback()
  const [selected, setSelected] = useState<SelectedAction>()
  const form = useForm<ProjectFormValues>({
    defaultValues: projectFormValues(project),
    resolver: zodResolver(projectFormSchema(false, slugEditable)),
  })
  const { handleSubmit, reset, setError: setFieldError, formState: { defaultValues, isDirty, isSubmitting } } = form
  const blockNavigation: BlockerFunction = ({ currentLocation, nextLocation }) =>
    (isDirty || isSubmitting) && !allowNavigation.current && nextLocation.pathname !== '/admin/login' &&
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search)
  const blocker = useBlocker(blockNavigation)

  useBeforeUnload(useCallback((event: BeforeUnloadEvent) => {
    if ((isDirty || isSubmitting) && !allowNavigation.current) event.preventDefault()
  }, [isDirty, isSubmitting]))

  useEffect(() => {
    if (!isDirty && !isSubmitting) reset(projectFormValues(project))
  }, [isDirty, isSubmitting, project, reset])

  function discard() {
    reset(projectFormValues(project))
    setError(undefined)
  }

  async function save(values: ProjectFormValues, submitted: ProjectFormValues) {
    setError(undefined)
    try {
      const input = updateInput(values, { ...projectFormValues(project), ...defaultValues }, slugEditable)
      if (!Object.keys(input).length) {
        resetSavedFields(form, submitted, projectFormValues(project))
        return
      }
      const result = await mutation.run({ kind: 'update', project, input })
      if (!result) return
      resetSavedFields(form, submitted, projectFormValues(result))
      notify('Alterações salvas.')
    } catch (error) {
      if (isCancelledError(error)) return
      const message = projectErrorMessage(error)
      if (error instanceof ApiHttpError && error.code === 'PROJECT_SLUG_CONFLICT') {
        setFieldError('slug', { message }, { shouldFocus: true })
      } else if (error instanceof ApiHttpError && error.code === 'CATEGORY_NOT_FOUND') {
        setFieldError('categoryId', { message }, { shouldFocus: true })
      }
      setError(message)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || !categories.length) return
    submitting.current = true
    try {
      const submitted = form.getValues()
      await handleSubmit((values) => save(values, submitted))(event)
    } finally {
      submitting.current = false
    }
  }

  function didManage(selection: SelectedAction) {
    setSelected(undefined)
    notify(actionMessage(selection))
    if (selection.action === 'delete') {
      allowNavigation.current = true
      void navigate(projectListPath(listSearch), { replace: true, state: null })
    }
  }

  return (
    <>
      <ProjectHeader title={project.title} back={projectListPath(listSearch)}
        metadata={<>
          <ProjectStatusTag status={project.status} />
          {project.featured && <FeaturedMark label />}
        </>} />
      <ProjectTabs id={project.id} listSearch={listSearch} />
      <div className={styles.editorGrid}>
        <form className={styles.form} noValidate onSubmit={(event) => void submit(event)}>
          {error && <Alert>{error}</Alert>}
          {!categories.length && <Alert>Cadastre pelo menos uma categoria para salvar um projeto.</Alert>}
          <ProjectFormFields form={form} categories={categories} creating={false} slugEditable={slugEditable} busy={false} />
          <div className={styles.saveBar}>
            <span role="status">{isDirty ? 'Alterações não salvas' : ''}</span>
            {isDirty && (
              <button type="button" className={base.button + ' ' + base.secondary} disabled={isSubmitting || mutation.pending}
                onClick={discard}>Descartar</button>
            )}
            <button type="submit" className={base.button}
              disabled={isSubmitting || mutation.pending || !categories.length}>
              {isSubmitting || mutation.pending ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </div>
        </form>
        <ProjectDetails project={project} dirty={isDirty} pending={mutation.pending || isSubmitting} onAction={setSelected} />
      </div>
      {selected && <ProjectActionDialog selection={selected} mutation={mutation} onClose={() => setSelected(undefined)} onSuccess={didManage} />}
      <Modal title="Sair com alterações não salvas?" open={blocker.state === 'blocked'}
        onClose={() => { if (blocker.state === 'blocked') blocker.reset() }}>
        <p className={actions.dialogText}>
          {isSubmitting ? 'Aguarde o fim do salvamento.' : 'As alterações desta página serão descartadas.'}
        </p>
        <div className={actions.dialogActions}>
          <button type="button" className={base.button + ' ' + base.secondary} onClick={() => blocker.reset?.()}>Continuar editando</button>
          <button type="button" className={base.button} disabled={isSubmitting} onClick={() => blocker.proceed?.()}>Descartar e sair</button>
        </div>
      </Modal>
    </>
  )
}

function EditorContent({ project, listSearch }: { project: Project; listSearch: string }) {
  const categories = useQuery(categoriesQuery)

  if (categories.isPending || !categories.data) {
    return (
      <>
        <ProjectHeader title={project?.title ?? 'Novo projeto'} back={projectListPath(listSearch)} />
        {categories.isError ? (
          <ProjectFailure message={projectErrorMessage(categories.error, 'Não foi possível carregar as categorias.')}
            retry={() => void categories.refetch()} busy={categories.isFetching} />
        ) : <ProjectLoading label="Carregando categorias…" />}
      </>
    )
  }
  return <ProjectForm project={project} listSearch={listSearch} categories={categories.data} />
}

function EditProject({ id, listSearch }: { id: string; listSearch: string }) {
  const query = useQuery(projectQuery(id))
  if ((!query.data && query.isError) || query.error instanceof ApiHttpError && query.error.status === 404) {
    return (
      <>
        <ProjectHeader title="Editar projeto" back={projectListPath(listSearch)} />
        <ProjectFailure message={projectErrorMessage(query.error, 'Não foi possível carregar o projeto.')}
          retry={() => void query.refetch()} busy={query.isFetching} />
      </>
    )
  }
  if (!query.data) {
    return (
      <>
        <ProjectHeader title="Editar projeto" back={projectListPath(listSearch)} />
        <ProjectLoading label="Carregando projeto…" />
      </>
    )
  }
  return <EditorContent project={query.data} listSearch={listSearch} />
}

export default function ProjectEditor() {
  const { id } = useParams()
  const location = useLocation()
  const candidate: unknown = location.state?.listSearch
  const listSearch = typeof candidate === 'string' && candidate.startsWith('?') ? candidate : ''

  if (!id || !resourceId.test(id)) {
    return (
      <>
        <ProjectHeader title="Editar projeto" back={projectListPath(listSearch)} />
        <ProjectFailure message="O identificador deste projeto é inválido." />
      </>
    )
  }
  return <EditProject key={id} id={id} listSearch={listSearch} />
}
