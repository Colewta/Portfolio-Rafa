import { useEffect, useId, useRef } from 'react'
import type { KeyboardEventHandler, PointerEvent, ReactNode } from 'react'
import styles from './Modal.module.css'

const clickTolerance = 8

function onBackdrop(event: PointerEvent<HTMLDialogElement>) {
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
  const { clientX: x, clientY: y } = event
  return event.target === event.currentTarget && (x < left || x >= right || y < top || y >= bottom)
}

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
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const backdropClick = useRef(false)

  function moved(event: PointerEvent<HTMLDialogElement>) {
    const start = pointer.current
    return !start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > clickTolerance
  }

  useEffect(() => {
    const dialog = ref.current
    if (!dialog || !open) return
    const previousFocus = document.activeElement
    dialog.showModal()
    return () => {
      pointer.current = null
      backdropClick.current = false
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
      onPointerDown={(event) => {
        backdropClick.current = false
        pointer.current = event.isPrimary && event.button === 0 && onBackdrop(event)
          ? { id: event.pointerId, x: event.clientX, y: event.clientY }
          : null
      }}
      onPointerMove={(event) => {
        if (pointer.current?.id === event.pointerId && moved(event)) pointer.current = null
      }}
      onPointerCancel={(event) => {
        if (pointer.current?.id === event.pointerId) pointer.current = null
        backdropClick.current = false
      }}
      onPointerUp={(event) => {
        backdropClick.current = pointer.current?.id === event.pointerId && onBackdrop(event) && !moved(event)
        pointer.current = null
      }}
      onClick={(event) => {
        const close = backdropClick.current && event.target === event.currentTarget
        backdropClick.current = false
        if (close) onClose()
      }}
    >
      <div className={styles.content}>
        <h2 id={titleId} className={drawer ? styles.srOnly : undefined}>{title}</h2>
        {children}
      </div>
    </dialog>
  )
}
