import { Link } from 'react-router'
import styles from './PublicPage.module.css'

export function PublicPage({ notFound = false }: { notFound?: boolean }) {
  return (
    <main className={styles.page}>
      <h1>{notFound ? 'Página não encontrada' : 'PortfolioArq'}</h1>
      {notFound ? <Link to="/">Voltar ao início</Link> : (
        <>
          <p>Portfólio em preparação.</p>
          <Link to="/admin/login">Acesso administrativo</Link>
        </>
      )}
    </main>
  )
}
