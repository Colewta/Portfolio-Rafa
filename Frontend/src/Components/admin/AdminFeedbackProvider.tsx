import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Alert } from './Alert'
import { AdminFeedback } from './adminFeedback'
import styles from './AdminFeedback.module.css'

export function AdminFeedbackProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ message: string }>()

  useEffect(() => {
    if (!notice) return
    const expiration = window.setTimeout(() => setNotice(undefined), 4000)
    return () => window.clearTimeout(expiration)
  }, [notice])

  return (
    <AdminFeedback.Provider value={(message) => setNotice({ message })}>
      {children}
      {notice && <div className={styles.notice}><Alert info>{notice.message}</Alert></div>}
    </AdminFeedback.Provider>
  )
}
