import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { isCancelledError, useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useBeforeUnload, useBlocker, useLocation, useNavigate, useParams } from 'react-router'
import type { BlockerFunction } from 'react-router'
import { Alert } from '../../Components/admin/Alert'
import { Modal } from '../../Components/admin/Modal'
import { ApiHttpError } from '../../services/api/errors'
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
import { createInput, projectFormSchema, projectFormValues, updateInput } from './projectForm'
import type { ProjectFormValues } from './projectForm'
import { projectQuery } from './projectQueries'
import { categoriesQuery } from '../categories/categoryQueries'
import { useProjectMutation } from './useProjectMutation'
import actions from './components/ProjectActions.module.css'
import styles from './ProjectEditor.module.css'

function ProjectForm({ project, categories, listSearch, created }: {
  project?: Project
  categories: Category[]
  listSearch: string
  created: boolean
}) {
  const navigate = useNavigate()
  const mutation = useProjectMutation()
  const creating = !project
  const slugEditable = creating || project.status === 'DRAFT'
  const submitting = useRef(false)
  const allowNavigation = useRef(false)
  const [error, setError] = useState<string>()
  const [feedback, setFeedback] = useState<string>()
  const [selected, setSelected] = useState<SelectedAction>()
  const form = useForm<ProjectFormValues>({
    defaultValues: projectFormValues(project),
    resolver: zodResolver(projectFormSchema(creating, slugEditable)),
  })
  const { handleSubmit, reset, setError: setFieldError, formState: { defaultValues, isDirty, isSubmitting } } = form
  const blockNavigation: BlockerFunction = ({ currentLocation, nextLocation }) =>
    isDirty && !allowNavigation.current && nextLocation.pathname !== '/admin/login' &&
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search)
  const blocker = useBlocker(blockNavigation)

  useBeforeUnload(useCallback((event: BeforeUnloadEvent) => {
    if (isDirty && !allowNavigation.current) event.preventDefault()
  }, [isDirty]))

  useEffect(() => {
    if (!isDirty) reset(projectFormValues(project))
  }, [isDirty, project, reset])

  function discard() {
    reset(projectFormValues(project))
    setError(undefined)
    setFeedback(undefined)
  }

  async function save(values: ProjectFormValues) {
    setError(undefined)
    setFeedback(undefined)
    try {
      if (!project) {
        const result = await mutation.run({ kind: 'create', input: createInput(values) })
        if (!result) return
        allowNavigation.current = true
        void navigate('/admin/projects/' + result.id, { replace: true, state: { listSearch, created: true } })
        return
      }

      const input = updateInput(values, { ...projectFormValues(project), ...defaultValues }, slugEditable)
      if (!Object.keys(input).length) {
        discard()
        setFeedback('Nenhuma alteração para salvar.')
        return
      }
      const result = await mutation.run({ kind: 'update', project, input })
      if (!result) return
      reset(projectFormValues(result))
      setFeedback('Alterações salvas.')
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
      await handleSubmit(save)(event)
    } finally {
      submitting.current = false
    }
  }

  function didManage(selection: SelectedAction) {
    setSelected(undefined)
    setFeedback(actionMessage(selection))
    if (selection.action === 'delete') {
      allowNavigation.current = true
      void navigate(projectListPath(listSearch), { replace: true, state: { deleted: true } })
    }
  }

  return (
    <>
      <ProjectHeader title={project?.title ?? 'Novo projeto'} back={projectListPath(listSearch)}
        description={creating ? 'Salve o primeiro rascunho para adicionar imagens à galeria.' : undefined}
        metadata={project && <>
          <ProjectStatusTag status={project.status} />
          {project.featured && <FeaturedMark label />}
        </>} />
      {project && <ProjectTabs id={project.id} listSearch={listSearch} />}
      <div className={styles.editorGrid}>
        <form className={styles.form} noValidate onSubmit={(event) => void submit(event)}>
          {error && <Alert>{error}</Alert>}
          {(feedback || created) && <Alert info>{feedback ?? 'Rascunho criado.'}</Alert>}
          {!categories.length && <Alert>Cadastre pelo menos uma categoria para salvar um projeto.</Alert>}
          <ProjectFormFields form={form} categories={categories} creating={creating} slugEditable={slugEditable} busy={mutation.pending} />
          <div className={styles.saveBar}>
            <span role="status">{isDirty ? 'Alterações não salvas' : ''}</span>
            {isDirty && project && (
              <button type="button" className={base.button + ' ' + base.secondary} disabled={isSubmitting || mutation.pending}
                onClick={discard}>Descartar</button>
            )}
            <button type="submit" className={base.button}
              disabled={isSubmitting || mutation.pending || !categories.length || (!creating && !isDirty)}>
              {isSubmitting ? 'Salvando…' : creating ? 'Salvar rascunho' : 'Salvar alterações'}
            </button>
          </div>
        </form>
        {project && <ProjectDetails project={project} dirty={isDirty} pending={mutation.pending} onAction={setSelected} />}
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

function EditorContent({ project, listSearch, created = false }: { project?: Project; listSearch: string; created?: boolean }) {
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
  return <ProjectForm project={project} listSearch={listSearch} categories={categories.data} created={created} />
}

function EditProject({ id, listSearch, created }: { id: string; listSearch: string; created: boolean }) {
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
  return <EditorContent project={query.data} listSearch={listSearch} created={created} />
}

export default function ProjectEditor({ creating = false }: { creating?: boolean }) {
  const { id } = useParams()
  const location = useLocation()
  const candidate: unknown = location.state?.listSearch
  const listSearch = typeof candidate === 'string' && candidate.startsWith('?') ? candidate : ''

  if (creating) return <EditorContent key="new" listSearch={listSearch} />
  if (!id || !resourceId.test(id)) {
    return (
      <>
        <ProjectHeader title="Editar projeto" back={projectListPath(listSearch)} />
        <ProjectFailure message="O identificador deste projeto é inválido." />
      </>
    )
  }
  return <EditProject key={id} id={id} listSearch={listSearch} created={location.state?.created === true} />
}
