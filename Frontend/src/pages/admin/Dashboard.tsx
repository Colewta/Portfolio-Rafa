import { ArrowRight, CircleCheck } from 'lucide-react'
import { Link } from 'react-router'
import base from '../../styles/admin.module.css'
import type { Admin } from '../../features/auth/auth.api'
import styles from './Dashboard.module.css'

const modules = [
  'Perfil profissional',
  'Conteúdo do site',
  'Serviços',
  'Redes sociais',
]

export function Dashboard({ admin }: { admin: Admin }) {
  return (
    <>
      <h1 className={styles.title}>Olá, {admin.name}.</h1>
      <p className={styles.session}><CircleCheck size={19} aria-hidden="true" /> Sua sessão administrativa está ativa.</p>
      <Link to="/admin/categories" className={base.textLink}>Gerenciar categorias <ArrowRight size={16} aria-hidden="true" /></Link>
      <section className={styles.modules} aria-labelledby="module-title">
        <h2 id="module-title">Módulos planejados</h2>
        <ul>{modules.map((name) => <li key={name}>{name}</li>)}</ul>
      </section>
    </>
  )
}
