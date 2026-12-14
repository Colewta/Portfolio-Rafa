import { useRef, useState } from 'react'
import { isCancelledError } from '@tanstack/react-query'
import { Ellipsis } from 'lucide-react'
import { Alert } from '../../../Components/admin/Alert'
import { Modal } from '../../../Components/admin/Modal'
import base from '../../../styles/admin.module.css'
import { allowedTransitions, canDelete } from '../projectContract'
import { actionDescription, actionLabel } from '../projectPresentation'
import type { SelectedAction } from '../projectPresentation'
import type { ProjectAction, ProjectSummary } from '../projectContract'
import { projectErrorMessage } from '../projectErrors'
import type { useProjectMutation } from '../useProjectMutation'
import styles from './ProjectActions.module.css'

export function ProjectActionMenu({ project, onSelect }: {
  project: ProjectSummary
  onSelect: (selection: SelectedAction) => void
}) {
  const details = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const actions: ProjectAction[] = [...allowedTransitions[project.status], 'feature']
  if (canDelete(project)) actions.push('delete')

  function select(action: ProjectAction) {
    summary.current?.focus()
    if (details.current) details.current.open = false
    onSelect({ action, project })
  }

  return (
    <details
      className={styles.menu}
      ref={details}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.stopPropagation()
          summary.current?.focus()
          event.currentTarget.open = false
        }
      }}
    >
      <summary ref={summary} className={base.iconButton} aria-label={'Ações de ' + project.title}>
        <Ellipsis size={21} aria-hidden="true" />
      </summary>
      <div className={styles.menuPanel}>
        {actions.map((action) => (
          <button key={action} type="button" data-danger={action === 'delete'} onClick={() => select(action)}>
            {actionLabel({ action, project })}
          </button>
        ))}
        {project.status === 'DRAFT' && project.imageCount > 0 && (
          <p>Para excluir este rascunho, remova as imagens associadas.</p>
        )}
      </div>
    </details>
  )
}

export function ProjectActionDialog({ selection, mutation, onClose, onSuccess }: {
  selection: SelectedAction
  mutation: ReturnType<typeof useProjectMutation>
  onClose: () => void
  onSuccess: (selection: SelectedAction) => void
}) {
  const [error, setError] = useState<string>()
  const submitting = useRef(false)
  const label = actionLabel(selection)
  const { project, action } = selection

  async function confirm() {
    if (submitting.current) return
    submitting.current = true
    setError(undefined)
    try {
      if (action === 'feature') {
        await mutation.run({ kind: 'update', project, input: { featured: !project.featured } })
      } else if (action === 'delete') {
        await mutation.run({ kind: 'delete', project })
      } else {
        await mutation.run({ kind: 'status', project, action })
      }
      onSuccess(selection)
    } catch (error) {
      if (!isCancelledError(error)) setError(projectErrorMessage(error))
    } finally {
      submitting.current = false
    }
  }

  function dismiss() {
    if (!submitting.current) onClose()
  }

  return (
    <Modal title={label + '?'} open onClose={dismiss}>
      <p className={styles.dialogText}><strong>{project.title}</strong></p>
      <p className={styles.dialogText}>{actionDescription(selection)}</p>
      {error && <Alert>{error}</Alert>}
      <div className={styles.dialogActions}>
        <button className={base.button + ' ' + base.secondary} type="button" disabled={mutation.pending} onClick={dismiss}>
          Cancelar
        </button>
        <button className={base.button} data-danger={action === 'delete'} type="button" disabled={mutation.pending} onClick={() => void confirm()}>
          {mutation.pending ? 'Aguarde…' : label}
        </button>
      </div>
    </Modal>
  )
}
