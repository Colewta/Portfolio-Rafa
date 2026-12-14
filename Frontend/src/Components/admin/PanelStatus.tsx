import { LoaderCircle } from 'lucide-react'
import styles from '../../styles/admin.module.css'
import { Alert } from './Alert'

export function PanelStatus({ title, message, busy, onRetry }: {
  title: string
  message?: string
  busy?: boolean
  onRetry?: () => void
}) {
  return (
    <section className={styles.status} aria-busy={busy}>
      {!onRetry && <LoaderCircle className={styles.spinner} size={25} aria-hidden="true" />}
      <h1 role={onRetry ? undefined : 'status'}>{title}</h1>
      {message && <Alert>{message}</Alert>}
      {onRetry && (
        <button type="button" className={styles.button} onClick={onRetry} disabled={busy}>
          {busy ? 'Verificando…' : 'Tentar novamente'}
        </button>
      )}
    </section>
  )
}
