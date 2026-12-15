import { useEffect, useId, useRef, useState } from 'react'
import { ArrowUpRight, ChevronDown, FolderOpen, Grid2X2, Layers, LogOut, Menu, ShieldCheck, X } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { institutionalNavigation } from '../../app/router/institutionalNavigation'
import { AdminFeedbackProvider } from '../../Components/admin/AdminFeedbackProvider'
import { Alert } from '../../Components/admin/Alert'
import { Brand } from '../../Components/admin/Brand'
import { Modal } from '../../Components/admin/Modal'
import type { Admin } from '../../features/auth/auth.api'
import { authErrorMessage } from '../../features/auth/authMessages'
import base from '../../styles/admin.module.css'
import styles from './AdminLayout.module.css'

function Navigation({ close }: { close?: () => void }) {
  return (
    <nav className={styles.nav} aria-label="Painel administrativo">
      <NavLink className={styles.navLink} to="/admin" end onClick={close}>
        <Grid2X2 size={18} aria-hidden="true" /> Visão geral
      </NavLink>
      <NavLink className={styles.navLink} to="/admin/projects" onClick={close}>
        <FolderOpen size={18} aria-hidden="true" /> Projetos
      </NavLink>
      <NavLink className={styles.navLink} to="/admin/categories" end onClick={close}>
        <Layers size={18} aria-hidden="true" /> Categorias
      </NavLink>
      <span className={styles.navGroup}>Conteúdo institucional</span>
      {institutionalNavigation.map(({ path, label, icon: Icon }) => (
        <NavLink className={styles.navLink} to={path} end onClick={close} key={path}>
          <Icon size={18} aria-hidden="true" /> {label}
        </NavLink>
      ))}
      <Link className={styles.navLink} to="/" onClick={close}>
        <ArrowUpRight size={18} aria-hidden="true" /> Portfólio público
      </Link>
    </nav>
  )
}

export function AdminLayout({ admin, pending, onLogout, sessionWarning }: {
  admin: Admin
  pending: boolean
  sessionWarning?: string
  onLogout: (scope: 'current' | 'all') => Promise<void>
}) {
  const [drawer, setDrawer] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [logoutError, setLogoutError] = useState<string>()
  const account = useRef<HTMLDivElement>(null)
  const accountButton = useRef<HTMLButtonElement>(null)
  const main = useRef<HTMLElement>(null)
  const menuId = useId()
  const { pathname } = useLocation()
  const normalizedPath = pathname.toLowerCase().replace(/\/$/, '')
  const institutionalSection = institutionalNavigation.find(({ path }) => path === normalizedPath)
  const pageLabel = institutionalSection?.label ??
    (normalizedPath === '/admin' ? 'Visão geral' :
      normalizedPath === '/admin/categories' ? 'Categorias' :
        /^\/admin\/projects(?:\/|$)/i.test(pathname) ? 'Projetos' : 'Painel administrativo')
  const initials = admin.name.trim().split(/\s+/).slice(0, 2)
    .map((name) => Array.from(name)[0]?.toLocaleUpperCase('pt-BR')).join('')

  useEffect(() => {
    main.current?.focus()
  }, [pathname])

  useEffect(() => {
    if (!accountOpen) return
    function onOutside(event: PointerEvent) {
      if (event.target instanceof Node && !account.current?.contains(event.target)) setAccountOpen(false)
    }
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setAccountOpen(false)
        accountButton.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('keydown', onEscape)
    return () => {
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('keydown', onEscape)
    }
  }, [accountOpen])

  useEffect(() => {
    if (!drawer) return
    const desktop = window.matchMedia('(min-width: 761px)')
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) setDrawer(false)
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [drawer])

  async function logout(scope: 'current' | 'all') {
    setLogoutError(undefined)
    try {
      await onLogout(scope)
    } catch (error) {
      setLogoutError(authErrorMessage(error, 'logout'))
    }
  }

  function showConfirmation() {
    accountButton.current?.focus()
    setAccountOpen(false)
    setLogoutError(undefined)
    setConfirm(true)
  }

  function dismissConfirmation() {
    if (pending) return
    setConfirm(false)
    setLogoutError(undefined)
  }

  return (
    <div className={styles.shell}>
      <a href="#admin-main" className={styles.skip}>Ir para o conteúdo</a>
      <aside className={styles.sidebar}>
        <Brand />
        <Navigation />
      </aside>

      <div className={styles.workspace}>
        <header className={styles.header}>
          <div className={styles.headerStart}>
            <button
              type="button"
              className={`${base.iconButton} ${styles.menuToggle}`}
              aria-label="Abrir navegação"
              aria-haspopup="dialog"
              onClick={() => setDrawer(true)}
            >
              <Menu size={22} aria-hidden="true" />
            </button>
            <span className={styles.headerLabel}>{pageLabel}</span>
          </div>
          <div className={styles.account} ref={account} onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setAccountOpen(false)
          }}>
            <button
              ref={accountButton}
              className={styles.accountToggle}
              type="button"
              aria-label="Minha conta"
              aria-controls={menuId}
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen(!accountOpen)}
            >
              <span className={styles.avatar} aria-hidden="true">{initials}</span>
              <span className={styles.accountName}>{admin.name}</span>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            <div className={styles.accountPanel} id={menuId} hidden={!accountOpen}>
              <div className={styles.accountInfo}>
                <strong>{admin.name}</strong>
                <span>{admin.email}</span>
              </div>
              <button type="button" onClick={() => void logout('current')} disabled={pending}>
                <LogOut size={17} aria-hidden="true" /> {pending ? 'Saindo…' : 'Sair'}
              </button>
              <button type="button" onClick={showConfirmation} disabled={pending}>
                <ShieldCheck size={17} aria-hidden="true" /> Encerrar todas as sessões
              </button>
            </div>
          </div>
        </header>
        <main ref={main} id="admin-main" className={styles.main} tabIndex={-1}>
          {sessionWarning && <Alert>{sessionWarning}</Alert>}
          {logoutError && !confirm && <Alert>{logoutError}</Alert>}
          <AdminFeedbackProvider><Outlet /></AdminFeedbackProvider>
        </main>
      </div>

      <Modal title="Navegação administrativa" open={drawer} onClose={() => setDrawer(false)} drawer>
        <div className={styles.drawerHeader}>
          <Brand />
          <button type="button" className={base.iconButton} aria-label="Fechar navegação" onClick={() => setDrawer(false)}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <Navigation close={() => setDrawer(false)} />
      </Modal>
      <Modal title="Encerrar todas as sessões?" open={confirm} onClose={dismissConfirmation}>
        <p className={styles.confirmText}>Sua conta será desconectada deste navegador e dos outros dispositivos.</p>
        {logoutError && confirm && <Alert>{logoutError}</Alert>}
        <div className={styles.confirmActions}>
          <button type="button" className={`${base.button} ${base.secondary}`} onClick={dismissConfirmation} disabled={pending}>
            Cancelar
          </button>
          <button type="button" className={base.button} onClick={() => void logout('all')} disabled={pending}>
            {pending ? 'Encerrando…' : 'Encerrar sessões'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
