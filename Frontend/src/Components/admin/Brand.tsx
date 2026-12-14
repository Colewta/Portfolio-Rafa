import { PanelsTopLeft } from 'lucide-react'
import styles from './Brand.module.css'

export function Brand() {
  return (
    <span className={styles.brand}>
      <span className={styles.mark}><PanelsTopLeft size={20} aria-hidden="true" /></span>
      PortfolioArq
    </span>
  )
}
