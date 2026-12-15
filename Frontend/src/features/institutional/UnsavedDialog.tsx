import { Modal } from '../../Components/admin/Modal'
import base from '../../styles/admin.module.css'
import actions from '../projects/components/ProjectActions.module.css'
import type { useInstitutionalGuard } from './useInstitutionalGuard'

export function UnsavedDialog({ blocker, pending }: {
  blocker: ReturnType<typeof useInstitutionalGuard>
  pending: boolean
}) {
  return (
    <Modal title="Sair com alterações pendentes?" open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()}>
      <p className={actions.dialogText}>{pending
        ? 'Aguarde a conclusão do salvamento.' : 'As alterações ainda não salvas serão descartadas.'}</p>
      <div className={actions.dialogActions}>
        <button type="button" className={base.button + ' ' + base.secondary} onClick={() => blocker.reset?.()}>Continuar aqui</button>
        <button type="button" className={base.button} disabled={pending} onClick={() => blocker.proceed?.()}>Descartar e sair</button>
      </div>
    </Modal>
  )
}
