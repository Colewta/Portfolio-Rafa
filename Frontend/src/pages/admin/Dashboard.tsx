import { CircleCheck } from 'lucide-react'
import type { Admin } from '../../features/auth/auth.api'
import styles from './Dashboard.module.css'

const modules = [
  'Projetos',
  'Categorias',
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
      <section className={styles.modules} aria-labelledby="module-title">
        <h2 id="module-title">Módulos planejados</h2>
        <ul>{modules.map((name) => <li key={name}>{name}</li>)}</ul>
      </section>
    </>
  )
}
