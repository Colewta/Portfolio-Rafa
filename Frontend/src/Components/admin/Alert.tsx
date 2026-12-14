import type { ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import styles from '../../styles/admin.module.css'

export function Alert({ children, info = false }: { children: ReactNode; info?: boolean }) {
  return (
    <p className={info ? styles.info : styles.alert} role={info ? 'status' : 'alert'}>
      <CircleAlert size={17} aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}
