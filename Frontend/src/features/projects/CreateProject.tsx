import { useCallback, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { isCancelledError, useQuery } from '@tanstack/react-query'
import { Check, Image, LoaderCircle, Star } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useBeforeUnload, useBlocker, useLocation, useNavigate } from 'react-router'
import { Alert } from '../../Components/admin/Alert'
import { useAdminFeedback } from '../../Components/admin/adminFeedback'
import { Modal } from '../../Components/admin/Modal'
import { ApiHttpError } from '../../services/api/errors'
import base from '../../styles/admin.module.css'
import { resetSavedFields } from '../../utils/resetSavedFields'
import { categoriesQuery } from '../categories/categoryQueries'
import { GalleryUpload } from '../media/components/GalleryUpload'
import { useUploadQueue } from '../media/useUploadQueue'
import actions from './components/ProjectActions.module.css'
import { ProjectFailure, ProjectHeader, ProjectLoading } from './components/ProjectDisplay'
import { ProjectFormFields } from './components/ProjectFormFields'
import { projectErrorMessage } from './projectErrors'
import { projectListPath } from './projectFilters'
import { projectFormSchema, projectFormValues } from './projectForm'
import type { ProjectFormValues } from './projectForm'
import { CreationInterrupted, useProjectCreation } from './useProjectCreation'
import type { CreationIntent } from './useProjectCreation'
import styles from './CreateProject.module.css'

const tabs = [{ id: 'general', label: 'Informações gerais' }, { id: 'gallery', label: 'Galeria de imagens' }] as const
type Tab = typeof tabs[number]['id']

export default function CreateProject() {
  const navigate = useNavigate()
  const { state } = useLocation()
  const listSearch = typeof state?.listSearch === 'string' && state.listSearch.startsWith('?') ? state.listSearch : ''
  const categories = useQuery(categoriesQuery)
  const notice = useAdminFeedback()
  const queue = useUploadQueue(undefined, true)
  const creation = useProjectCreation(queue)
  const [tab, setTab] = useState<Tab>('general')
  const [selectedCover, setSelectedCover] = useState<string>()
  const [failure, setFailure] = useState<string>()
  const [intent, setIntent] = useState<CreationIntent>()
  const submitting = useRef(false)
  const allowLeave = useRef(false)
  const tabButtons = useRef<Partial<Record<Tab, HTMLButtonElement>>>({})
  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema(true, true)),
    defaultValues: projectFormValues(),
  })
  const { isDirty, isSubmitting, errors } = form.formState
  const pending = creation.pending || isSubmitting
  const hasDraft = isDirty || queue.reading || queue.rows.length > 0 || Boolean(creation.project)
  const coverId = queue.rows.some(({ id }) => id === selectedCover) ? selectedCover : undefined
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    (hasDraft || pending) && !allowLeave.current && nextLocation.pathname !== '/admin/login' &&
    currentLocation.pathname !== nextLocation.pathname,
  )
  useBeforeUnload(useCallback((event) => {
    if ((hasDraft || pending) && !allowLeave.current) event.preventDefault()
  }, [hasDraft, pending]))

  async function submit(mode: CreationIntent) {
    if (submitting.current || queue.reading || queue.checking) return
    submitting.current = true
    setIntent(mode)
    setFailure(undefined)
    const submitted = form.getValues()
    try {
      await form.handleSubmit(async (values) => {
        if (!creation.publicationUnconfirmed && !queue.prepare()) {
          setTab('gallery')
          tabButtons.current.gallery?.focus()
          return
        }
        try {
          const project = await creation.run({
            values, coverId, intent: mode,
            saved: (saved) => resetSavedFields(form, submitted, projectFormValues(saved)),
            showGallery: () => setTab('gallery'),
          })
          notice(project.status === 'PUBLISHED' ? 'Projeto publicado.' : 'Rascunho criado.')
          allowLeave.current = true
          void navigate('/admin/projects/' + project.id, { replace: true, state: { listSearch } })
        } catch (error) {
          if (isCancelledError(error)) return
          setFailure(error instanceof CreationInterrupted ? error.message : projectErrorMessage(error))
          if (error instanceof ApiHttpError && (error.code === 'PROJECT_SLUG_CONFLICT' || error.code === 'CATEGORY_NOT_FOUND')) {
            setTab('general')
            form.setError(error.code === 'PROJECT_SLUG_CONFLICT' ? 'slug' : 'categoryId', { message: projectErrorMessage(error) })
          }
        }
      }, () => {
        setTab('general')
        tabButtons.current.general?.focus()
      })()
    } finally {
      submitting.current = false
      setIntent(undefined)
    }
  }

  return (
    <>
      <ProjectHeader title="Novo projeto" back={projectListPath(listSearch)}
        description="Prepare as informações, as imagens e a capa do projeto antes de salvar." />
      <div className={styles.tabs} role="tablist" aria-label="Criação do projeto">
        {tabs.map(({ id, label }) => (
          <button key={id} ref={(element) => { if (element) tabButtons.current[id] = element }}
            type="button" role="tab" id={'new-project-tab-' + id} aria-controls={'new-project-panel-' + id}
            aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}
            onKeyDown={(event) => {
              const destination = event.key === 'Home' ? 'general' : event.key === 'End' ? 'gallery'
                : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? id === 'general' ? 'gallery' : 'general' : undefined
              if (!destination) return
              event.preventDefault()
              setTab(destination)
              tabButtons.current[destination]?.focus()
            }}>
            {id === 'gallery' && <Image size={17} aria-hidden="true" />}
            {label}
            {id === 'gallery' && queue.rows.length > 0 && <span className={styles.badge}>{queue.rows.length}</span>}
            {(id === 'general' ? Object.keys(errors).length > 0 : queue.validation || queue.error) &&
              <span className={styles.invalid}>Revisar</span>}
          </button>
        ))}
      </div>
      {failure && <Alert>{failure}</Alert>}
      {creation.project && !pending && <div className={styles.draftStatus}>
        <span><Check size={17} aria-hidden="true" /> Rascunho salvo. As alterações pendentes ficam nesta página.</span>
        <Link className={base.textLink} to={'/admin/projects/' + creation.project.id}>Abrir edição do rascunho</Link>
      </div>}
      <section role="tabpanel" id="new-project-panel-general" aria-labelledby="new-project-tab-general" hidden={tab !== 'general'}>
        {categories.isPending && <ProjectLoading label="Carregando categorias…" />}
        {categories.isError && !categories.data && <ProjectFailure message="Não foi possível carregar as categorias."
          retry={() => void categories.refetch()} busy={categories.isFetching} />}
        {categories.data?.length === 0 && <>
          <Alert>Cadastre uma categoria para salvar o projeto.</Alert>
          <Link className={base.textLink} to="/admin/categories">Gerenciar categorias</Link>
        </>}
        <form id="new-project-info" noValidate onSubmit={(event) => {
          event.preventDefault()
          const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
          void submit(action === 'publish' ? 'publish' : 'draft')
        }}>
          <ProjectFormFields form={form} categories={categories.data ?? []} creating={!creation.project} slugEditable
            busy={pending || creation.publicationUnconfirmed} />
        </form>
      </section>
      <section role="tabpanel" id="new-project-panel-gallery" aria-labelledby="new-project-tab-gallery" hidden={tab !== 'gallery'}>
        <GalleryUpload queue={queue} disabled={pending || creation.publicationUnconfirmed} local={{ coverId, selectCover: setSelectedCover }} />
      </section>
      <div className={styles.finish}>
        <div>
          {pending ? <strong role="status"><LoaderCircle size={18} className={base.spinner} aria-hidden="true" />{creation.phase ?? 'Validando informações…'}</strong>
            : <strong><Star size={17} aria-hidden="true" />{coverId ? 'Capa escolhida' : 'Capa opcional'}</strong>}
          <p>Publicar disponibiliza o projeto no portfólio público.</p>
        </div>
        <div className={styles.buttons}>
          <button form="new-project-info" type="submit" value="draft" className={base.button + ' ' + base.secondary}
            disabled={pending || queue.reading || queue.checking || !categories.data?.length || creation.publicationUnconfirmed}>
            {pending && intent === 'draft' ? 'Salvando…' : 'Salvar como rascunho'}
          </button>
          <button form="new-project-info" type="submit" value="publish" className={base.button}
            disabled={pending || queue.reading || queue.checking || !categories.data?.length}>
            {pending && intent === 'publish' ? 'Processando…' : creation.publicationUnconfirmed ? 'Conferir publicação' : 'Publicar projeto'}
          </button>
        </div>
      </div>

      <Modal title="Sair com alterações não salvas?" open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()}>
        <p className={actions.dialogText}>{pending ? 'Aguarde a conclusão da operação.'
          : creation.project ? 'O rascunho e as imagens confirmadas permanecem salvos. Os arquivos locais e alterações pendentes serão descartados.'
          : 'As informações preenchidas e os arquivos que ainda estão no navegador serão descartados.'}</p>
        <div className={actions.dialogActions}>
          <button type="button" className={base.button + ' ' + base.secondary} onClick={() => blocker.reset?.()}>Continuar editando</button>
          <button type="button" className={base.button} disabled={pending} onClick={() => blocker.proceed?.()}>Descartar e sair</button>
        </div>
      </Modal>
    </>
  )
}
