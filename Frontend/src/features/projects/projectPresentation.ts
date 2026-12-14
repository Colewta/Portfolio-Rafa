import type { ProjectAction, ProjectSummary } from './projectContract'

export type SelectedAction = { action: ProjectAction; project: ProjectSummary }

export function actionLabel({ action, project }: SelectedAction) {
  switch (action) {
    case 'publish': return 'Publicar'
    case 'archive': return 'Arquivar'
    case 'unpublish': return project.status === 'ARCHIVED' ? 'Restaurar para rascunho' : 'Despublicar'
    case 'delete': return 'Excluir projeto'
    case 'feature': return project.featured ? 'Remover destaque' : 'Marcar como destaque'
  }
}

export function actionMessage({ action, project }: SelectedAction) {
  switch (action) {
    case 'publish': return 'Projeto publicado.'
    case 'archive': return 'Projeto arquivado.'
    case 'unpublish': return 'Projeto em rascunho.'
    case 'delete': return 'Projeto excluído.'
    case 'feature': return project.featured ? 'Destaque removido.' : 'Projeto marcado como destaque.'
  }
}

export function actionDescription({ action, project }: SelectedAction) {
  switch (action) {
    case 'publish': return 'O projeto ficará visível no portfólio público assim que for publicado.'
    case 'archive': return 'O projeto sairá do portfólio público. Você poderá restaurá-lo para rascunho.'
    case 'unpublish': return project.status === 'ARCHIVED'
      ? 'O projeto voltará a ficar disponível para edição como rascunho.'
      : 'O projeto sairá do portfólio público e voltará para rascunho.'
    case 'delete': return 'A exclusão é definitiva.'
    case 'feature': return 'Apenas projetos publicados podem aparecer nos destaques da Home pública.'
  }
}

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' })

export function formatDate(value: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : '—'
}
