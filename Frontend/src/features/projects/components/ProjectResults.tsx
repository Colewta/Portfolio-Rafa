import { formatDate } from '../projectPresentation'
import { Link } from 'react-router'
import type { ProjectSummary } from '../projectContract'
import { ProjectActionMenu } from './ProjectActions'
import type { SelectedAction } from '../projectPresentation'
import { FeaturedMark, ProjectCover, ProjectStatusTag } from './ProjectDisplay'
import styles from './ProjectResults.module.css'

type ResultsProps = {
  projects: ProjectSummary[]
  listSearch: string
  onAction: (selection: SelectedAction) => void
}

export function ProjectGallery({ projects, listSearch, onAction }: ResultsProps) {
  return (
    <ul className={styles.gallery} aria-label="Galeria de projetos">
      {projects.map((project) => (
        <li className={styles.card} key={project.id}>
          <div className={styles.coverFrame}>
            <ProjectCover image={project.coverImage} />
          </div>
          <div className={styles.cardBody}>
            <div className={styles.cardTitle}>
              <h2><Link to={project.id} state={{ listSearch }}>{project.title}</Link></h2>
              <ProjectActionMenu project={project} onSelect={onAction} />
            </div>
            <p>{project.category.name}{project.year === null ? '' : ' · ' + project.year}</p>
            <div className={styles.badges}>
              <ProjectStatusTag status={project.status} />
              {project.featured && <FeaturedMark label />}
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function ProjectTable({ projects, listSearch, onAction }: ResultsProps) {
  return (
    <div className={styles.tableFrame}>
      <table className={styles.table} aria-label="Tabela de projetos">
        <thead><tr>
          <th scope="col"><span className={styles.srOnly}>Capa</span></th>
          <th scope="col">Título</th>
          <th scope="col" className={styles.adaptive}>Categoria</th>
          <th scope="col">Status</th>
          <th scope="col" className={styles.adaptive}>Ano</th>
          <th scope="col" className={styles.adaptive}>Destaque</th>
          <th scope="col" className={styles.adaptive}>Ordem</th>
          <th scope="col" className={styles.adaptive}>Atualizado</th>
          <th scope="col"><span className={styles.srOnly}>Ações</span></th>
        </tr></thead>
        <tbody>
          {projects.map((project) => (
            <tr key={project.id}>
              <td><ProjectCover image={project.coverImage} size="thumbnail" /></td>
              <th scope="row" className={styles.rowTitle}>
                <Link to={project.id} state={{ listSearch }}>{project.title}</Link>
                <span className={styles.compactMeta}>
                  {project.category.name}{project.year === null ? '' : ' · ' + project.year}
                  {project.featured && <> · <FeaturedMark /></>}
                </span>
              </th>
              <td className={styles.adaptive}>{project.category.name}</td>
              <td><ProjectStatusTag status={project.status} /></td>
              <td className={styles.adaptive}>{project.year ?? '—'}</td>
              <td className={styles.adaptive}>{project.featured ? <FeaturedMark /> : '—'}</td>
              <td className={styles.adaptive}>{project.sortOrder}</td>
              <td className={styles.adaptive}>{formatDate(project.updatedAt)}</td>
              <td><ProjectActionMenu project={project} onSelect={onAction} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
