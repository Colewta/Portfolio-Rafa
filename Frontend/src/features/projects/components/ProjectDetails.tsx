import { Alert } from '../../../Components/admin/Alert'
import base from '../../../styles/admin.module.css'
import { allowedTransitions, canDelete } from '../projectContract'
import type { Project } from '../projectContract'
import { actionLabel, formatDate } from '../projectPresentation'
import type { SelectedAction } from '../projectPresentation'
import { ProjectCover } from './ProjectDisplay'
import styles from '../ProjectEditor.module.css'

export function ProjectDetails({ project, dirty, pending, onAction }: {
  project: Project
  dirty: boolean
  pending: boolean
  onAction: (selection: SelectedAction) => void
}) {
  return (
    <aside className={styles.details} aria-label="Informações do projeto">
      <section className={styles.panel}>
        <h2>Publicação</h2>
        <dl>
          <div><dt>Categoria</dt><dd>{project.category.name}</dd></div>
          <div><dt>Criado em</dt><dd>{formatDate(project.createdAt)}</dd></div>
          <div><dt>Atualizado em</dt><dd>{formatDate(project.updatedAt)}</dd></div>
          {project.publishedAt && <div><dt>Publicado em</dt><dd>{formatDate(project.publishedAt)}</dd></div>}
        </dl>
        {dirty && <Alert info>Salve ou descarte as alterações para mudar o status ou excluir o projeto.</Alert>}
        <div className={styles.actions}>
          {allowedTransitions[project.status].map((action) => (
            <button key={action} type="button"
              className={action === 'publish' ? base.button : base.button + ' ' + base.secondary}
              disabled={dirty || pending} onClick={() => onAction({ action, project })}>
              {actionLabel({ action, project })}
            </button>
          ))}
        </div>
        {canDelete(project) && (
          <button className={styles.delete} type="button" disabled={dirty || pending}
            onClick={() => onAction({ action: 'delete', project })}>
            Excluir projeto
          </button>
        )}
        {project.status === 'DRAFT' && project.imageCount > 0 && (
          <p className={styles.note}>Para excluir este rascunho, remova as imagens associadas.</p>
        )}
      </section>
      <section className={styles.panel}>
        <h2>Galeria</h2>
        <ProjectCover image={project.coverImage} priority />
        <p className={styles.note}>{project.imageCount} {project.imageCount === 1 ? 'imagem associada' : 'imagens associadas'}</p>
      </section>
    </aside>
  )
}
