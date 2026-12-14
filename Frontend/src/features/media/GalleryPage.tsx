import { useCallback, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useBeforeUnload, useBlocker, useLocation, useParams } from 'react-router'
import type { BlockerFunction } from 'react-router'
import { Alert } from '../../Components/admin/Alert'
import { Modal } from '../../Components/admin/Modal'
import { ApiHttpError } from '../../services/api/errors'
import base from '../../styles/admin.module.css'
import actions from '../projects/components/ProjectActions.module.css'
import { ProjectFailure, ProjectHeader, ProjectLoading, ProjectStatusTag } from '../projects/components/ProjectDisplay'
import { ProjectTabs } from '../projects/components/ProjectTabs'
import { resourceId } from '../projects/projectContract'
import type { Project } from '../projects/projectContract'
import { projectListPath } from '../projects/projectFilters'
import { projectQuery } from '../projects/projectQueries'
import { GalleryUpload } from './components/GalleryUpload'
import { ConfirmImageAction, EditImageDialog } from './components/ImageDialogs'
import { ImageViewer } from './components/ImageViewer'
import { MediaGallery } from './components/MediaGallery'
import type { GallerySelection } from './components/MediaGallery'
import { mediaErrorMessage } from './mediaErrors'
import { galleryQuery } from './mediaQueries'
import { useMediaMutation } from './useMediaMutation'
import { useUploadQueue } from './useUploadQueue'

function GalleryContent({ project }: { project: Project }) {
  const gallery = useQuery(galleryQuery(project.id))
  const queue = useUploadQueue(project)
  const mutation = useMediaMutation(project)
  const [selection, setSelection] = useState<GallerySelection>()
  const [message, setMessage] = useState<string>()
  const [reordering, setReordering] = useState(false)
  const [editing, setEditing] = useState(false)
  const pending = queue.pending || queue.reading || queue.rows.some(({ source }) => source) || reordering || editing || mutation.busy

  const blockNavigation: BlockerFunction = ({ currentLocation, nextLocation }) =>
    pending && nextLocation.pathname !== '/admin/login' &&
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search)
  const blocker = useBlocker(blockNavigation)
  useBeforeUnload(useCallback((event: BeforeUnloadEvent) => {
    if (pending) event.preventDefault()
  }, [pending]))

  function finish(message: string) {
    setSelection(undefined)
    setMessage(message)
  }

  const images = gallery.data ?? []
  const confirmAction = selection?.action

  return (
    <>
      {message && <Alert info>{message}</Alert>}
      {gallery.isError && (
        <ProjectFailure message={mediaErrorMessage(gallery.error, 'Não foi possível carregar a galeria.')}
          retry={() => void gallery.refetch()} busy={gallery.isFetching} />
      )}
      {gallery.isPending && <ProjectLoading label="Carregando imagens…" skeleton />}
      {gallery.data && (
        <>
          <GalleryUpload queue={queue} disabled={reordering || mutation.busy || Boolean(selection)} />
          <MediaGallery
            images={images}
            disabled={queue.pending || mutation.busy}
            onAction={setSelection}
            mutation={mutation}
            onDirty={setReordering}
            onMessage={setMessage}
          />
        </>
      )}
      {selection?.action === 'view' && (
        <ImageViewer projectId={project.id} image={selection.image} images={images}
          onSelect={(image) => setSelection({ action: 'view', image })} onClose={() => setSelection(undefined)} />
      )}
      {selection?.action === 'edit' && (
        <EditImageDialog projectId={project.id} image={selection.image} mutation={mutation} onDirty={setEditing}
          onClose={() => setSelection(undefined)} onSuccess={finish} />
      )}
      {selection && (confirmAction === 'cover' || confirmAction === 'clear' || confirmAction === 'delete') && (
        <ConfirmImageAction selection={{ action: confirmAction, image: selection.image }} mutation={mutation}
          onClose={() => setSelection(undefined)} onSuccess={finish} />
      )}
      <Modal title="Sair da galeria?" open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()}>
        <p className={actions.dialogText}>{queue.pending
          ? 'O envio será interrompido. Confira a galeria ao voltar para verificar se o servidor recebeu o lote.'
          : mutation.busy ? 'Aguarde a conclusão da operação antes de sair.'
            : 'As alterações locais e os arquivos ainda na fila serão descartados.'}</p>
        <div className={actions.dialogActions}>
          <button type="button" className={base.button + ' ' + base.secondary} onClick={() => blocker.reset?.()}>Continuar na galeria</button>
          <button type="button" className={base.button} disabled={mutation.busy} onClick={() => {
            queue.cancel()
            blocker.proceed?.()
          }}>Descartar e sair</button>
        </div>
      </Modal>
    </>
  )
}

function ProjectGallery({ id, listSearch }: { id: string; listSearch: string }) {
  const query = useQuery(projectQuery(id))
  const missing = query.error instanceof ApiHttpError && query.error.status === 404

  return (
    <>
      <ProjectHeader title={missing ? 'Galeria de imagens' : query.data?.title ?? 'Galeria de imagens'} back={projectListPath(listSearch)}
        metadata={query.data && !missing && <ProjectStatusTag status={query.data.status} />} />
      {query.data && !missing ? (
        <>
          <ProjectTabs id={id} listSearch={listSearch} />
          <GalleryContent project={query.data} />
        </>
      ) : query.isError ? (
        <ProjectFailure message={mediaErrorMessage(query.error, 'Não foi possível carregar o projeto.')}
          retry={missing ? undefined : () => void query.refetch()} busy={query.isFetching} />
      ) : <ProjectLoading label="Carregando projeto…" />}
    </>
  )
}

export default function GalleryPage() {
  const { id } = useParams()
  const location = useLocation()
  const candidate: unknown = location.state?.listSearch
  const listSearch = typeof candidate === 'string' && candidate.startsWith('?') ? candidate : ''
  if (!id || !resourceId.test(id)) {
    return <>
      <ProjectHeader title="Galeria de imagens" back={projectListPath(listSearch)} />
      <ProjectFailure message="O identificador deste projeto é inválido." />
    </>
  }
  return <ProjectGallery key={id} id={id} listSearch={listSearch} />
}
