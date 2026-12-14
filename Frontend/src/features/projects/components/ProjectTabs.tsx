import { NavLink } from 'react-router'
import styles from './ProjectTabs.module.css'

export function ProjectTabs({ id, listSearch }: { id: string; listSearch: string }) {
  const project = '/admin/projects/' + id
  return (
    <nav className={styles.tabs} aria-label="Seções do projeto">
      <NavLink to={project} end state={{ listSearch }}>Informações gerais</NavLink>
      <NavLink to={project + '/images'} end state={{ listSearch }}>Galeria de imagens</NavLink>
    </nav>
  )
}
