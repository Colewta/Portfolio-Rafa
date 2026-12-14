import { useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, ImageOff, LoaderCircle, Star } from 'lucide-react'
import { Link } from 'react-router'
import { Alert } from '../../../Components/admin/Alert'
import base from '../../../styles/admin.module.css'
import { statusLabels } from '../projectContract'
import type { ProjectStatus, ProjectSummary } from '../projectContract'
import { projectMediaUrl } from '../projects.api'
import styles from './ProjectDisplay.module.css'

export function ProjectHeader({ title, description, back, metadata, children }: {
  title: string
  description?: string
  back?: string
  metadata?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className={styles.header}>
      {back && <Link className={base.textLink} to={back}><ArrowLeft size={16} aria-hidden="true" /> Voltar aos projetos</Link>}
      <div className={styles.headerRow}>
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
          {metadata && <div className={styles.metadata}>{metadata}</div>}
        </div>
        {children && <div className={styles.headerActions}>{children}</div>}
      </div>
    </header>
  )
}

export function ProjectStatusTag({ status }: { status: ProjectStatus }) {
  return <span className={styles.tag} data-status={status}>{statusLabels[status]}</span>
}

export function FeaturedMark({ label = false }: { label?: boolean }) {
  return (
    <span className={styles.featured}>
      <Star size={15} fill="currentColor" aria-hidden="true" />
      {label ? <span>Destaque</span> : <span className={styles.srOnly}>Destaque</span>}
    </span>
  )
}

export function ProjectCover({ image, size = 'medium', priority = false }: {
  image: ProjectSummary['coverImage']
  size?: 'thumbnail' | 'medium'
  priority?: boolean
}) {
  const [failed, setFailed] = useState<string>()
  const variant = image?.variants?.find((item) => item.kind === size) ??
    image?.variants?.find((item) => item.kind === (size === 'thumbnail' ? 'medium' : 'thumbnail'))
  const source = image && projectMediaUrl(variant?.url ?? image.url)
  const thumbnail = size === 'thumbnail'

  return (
    <div className={styles.cover} data-thumbnail={thumbnail}>
      {source && failed !== source ? (
        <img
          src={source}
          alt={thumbnail ? '' : image?.alt ?? ''}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailed(source)}
        />
      ) : (
        <span
          className={styles.coverFallback}
          role="img"
          aria-label={image ? 'Capa indisponível' : 'Sem capa'}
        >
          <ImageOff size={thumbnail ? 17 : 24} strokeWidth={1.35} aria-hidden="true" />
          {!thumbnail && <span>{image ? 'Capa indisponível' : 'Sem capa'}</span>}
        </span>
      )}
    </div>
  )
}

export function ProjectLoading({ label, skeleton = false }: { label: string; skeleton?: boolean }) {
  return (
    <div>
      <p className={styles.loading} role="status">
        <LoaderCircle size={18} className={base.spinner} aria-hidden="true" /> {label}
      </p>
      {skeleton && (
        <div className={styles.skeletons} aria-hidden="true"><span /><span /><span /></div>
      )}
    </div>
  )
}

export function ProjectFailure({ message, retry, busy = false }: {
  message: string
  retry?: () => void
  busy?: boolean
}) {
  return (
    <div className={styles.failure}>
      <Alert>{message}</Alert>
      {retry && (
        <button type="button" className={base.textLink + ' ' + styles.linkButton} disabled={busy} onClick={retry}>
          Tentar novamente
        </button>
      )}
    </div>
  )
}
