import { useCallback, useEffect, useRef, useState } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router'
import { isCancelledError } from '@tanstack/react-query'
import { Alert } from '../../../Components/admin/Alert'
import { Modal } from '../../../Components/admin/Modal'
import base from '../../../styles/admin.module.css'
import { maximumOrder } from '../projectContract'
import type { ProjectSummary } from '../projectContract'
import { projectErrorMessage } from '../projectErrors'
import type { useProjectMutation } from '../useProjectMutation'
import styles from './ProjectFilters.module.css'
import actions from './ProjectActions.module.css'

export function ProjectReorder({ projects, mutation, onClose, onSuccess }: {
  projects: ProjectSummary[]
  mutation: ReturnType<typeof useProjectMutation>
  onClose: () => void
  onSuccess: () => void
}) {
  const [values, setValues] = useState(() => projects.map((project) => String(project.sortOrder)))
  const [error, setError] = useState<string>()
  const [confirmClose, setConfirmClose] = useState(false)
  const keepButton = useRef<HTMLButtonElement>(null)
  const submitting = useRef(false)
  const changed = projects.some((project, index) => values[index] !== String(project.sortOrder))

  const shouldProtect = changed || mutation.pending
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    shouldProtect && nextLocation.pathname !== '/admin/login' &&
      (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))
  const confirming = confirmClose || blocker.state === 'blocked'
  useBeforeUnload(useCallback((event) => {
    if (shouldProtect) event.preventDefault()
  }, [shouldProtect]))

  useEffect(() => {
    if (confirming) keepButton.current?.focus()
  }, [confirming])

  function continueEditing() {
    setConfirmClose(false)
    blocker.reset?.()
  }

  async function save() {
    if (submitting.current) return
    setError(undefined)
    if (values.some((value) => !/^\d+$/.test(value) || Number(value) > maximumOrder)) {
      setError('Informe prioridades inteiras de 0 a 2.147.483.647.')
      return
    }
    const items = projects.flatMap((project, index) => {
      const sortOrder = Number(values[index])
      return sortOrder === project.sortOrder ? [] : [{ id: project.id, sortOrder }]
    })
    if (!items.length) {
      setError('Altere ao menos uma prioridade para salvar.')
      return
    }

    submitting.current = true
    try {
      await mutation.run({ kind: 'reorder', items })
      onSuccess()
    } catch (error) {
      if (!isCancelledError(error)) setError(projectErrorMessage(error))
    } finally {
      submitting.current = false
    }
  }

  function dismiss() {
    if (submitting.current) return
    if (confirming) continueEditing()
    else if (changed) setConfirmClose(true)
    else onClose()
  }

  if (confirming) {
    return (
      <Modal title="Descartar a reordenação?" open onClose={continueEditing}>
        <p className={actions.dialogText}>{mutation.pending
          ? 'Aguarde a conclusão do salvamento.' : 'As prioridades editadas serão descartadas.'}</p>
        <div className={actions.dialogActions}>
          <button ref={keepButton} type="button" className={base.button + ' ' + base.secondary}
            onClick={continueEditing}>Continuar editando</button>
          <button type="button" className={base.button} disabled={mutation.pending} onClick={() => {
            if (blocker.state === 'blocked') blocker.proceed()
            else onClose()
          }}>Descartar prioridades</button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title="Editar ordem manual" open onClose={dismiss}>
      <p className={actions.dialogText}>
        Números menores aparecem primeiro. Em caso de empate, a ordem segue o slug.
        Só as prioridades alteradas nesta página serão salvas.
      </p>
      <form onSubmit={(event) => { event.preventDefault(); void save() }}>
        <div className={styles.priorities}>
          {projects.map((project, index) => (
            <label key={project.id}>
              <span>{project.title}</span>
              <input
                aria-label={'Prioridade de ' + project.title}
                className={styles.control}
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={values[index]}
                disabled={mutation.pending}
                onChange={(event) => setValues((previous) =>
                  previous.map((value, position) => index === position ? event.target.value : value),
                )}
              />
            </label>
          ))}
        </div>
        {error && <Alert>{error}</Alert>}
        <div className={actions.dialogActions}>
          <button type="button" className={base.button + ' ' + base.secondary} disabled={mutation.pending} onClick={dismiss}>Cancelar</button>
          <button type="submit" className={base.button} disabled={!changed || mutation.pending}>
            {mutation.pending ? 'Salvando…' : 'Salvar ordem'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
