import { useEffect, useId, useRef } from 'react'
import type { KeyboardEventHandler, ReactNode } from 'react'
import styles from './Modal.module.css'

export function Modal({ title, open, onClose, children, drawer = false, wide = false, onKeyDown }: {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
  drawer?: boolean
  wide?: boolean
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog || !open) return
    const previousFocus = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (previousFocus instanceof HTMLElement) previousFocus.focus()
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      className={drawer ? styles.drawer : styles.dialog + (wide ? ' ' + styles.wide : '')}
      onKeyDown={onKeyDown}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className={styles.content}>
        <h2 id={titleId} className={drawer ? styles.srOnly : undefined}>{title}</h2>
        {children}
      </div>
    </dialog>
  )
}
