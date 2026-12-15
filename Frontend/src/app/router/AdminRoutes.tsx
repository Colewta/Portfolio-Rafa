import { lazy, Suspense, useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router'
import { createAppQueryClient } from '../providers/queryClient'
import { PanelStatus } from '../../Components/admin/PanelStatus'
import { authErrorMessage } from '../../features/auth/authMessages'
import { useAdminSession } from '../../features/auth/useAdminSession'
import { AdminLayout } from '../../layouts/AdminLayout/AdminLayout'
import { LoginPage, LoginLayout } from '../../pages/admin/LoginPage'
import { adminDestination } from './adminDestination'
import styles from '../../styles/admin.module.css'

const Dashboard = lazy(() => import('../../pages/admin/Dashboard'))
const ProjectsList = lazy(() => import('../../features/projects/ProjectsList'))
const CreateProject = lazy(() => import('../../features/projects/CreateProject'))
const ProjectEditor = lazy(() => import('../../features/projects/ProjectEditor'))
const GalleryPage = lazy(() => import('../../features/media/GalleryPage'))
const CategoriesPage = lazy(() => import('../../features/categories/CategoriesPage'))
const SingletonPage = lazy(() => import('../../features/institutional/SingletonPage'))
const CollectionsPage = lazy(() => import('../../features/institutional/CollectionsPage'))
const institutionalFallback = <PanelStatus title="Carregando conteúdo…" />
const projectsFallback = <PanelStatus title="Carregando projetos…" />

function SessionRoutes() {
  const { session, runAction, actionPending } = useAdminSession()
  const location = useLocation()
  const onLogin = /^\/admin\/login\/*$/i.test(location.pathname)
  const admin = session.data?.admin

  if (session.isPending || (!session.isFetchedAfterMount && session.isFetching) || (session.data?.rechecking && !session.isError)) {
    return (
      <LoginLayout>
        <PanelStatus title="Verificando sessão" />
      </LoginLayout>
    )
  }

  const canKeepPanel = admin && !onLogin && session.isFetchedAfterMount && !session.data?.rechecking
  if (session.isError && !canKeepPanel) {
    return (
      <LoginLayout>
        <PanelStatus
          title="Não foi possível verificar sua sessão"
          message={authErrorMessage(session.error, 'session')}
          busy={session.isFetching}
          onRetry={() => void session.refetch()}
        />
      </LoginLayout>
    )
  }

  if (onLogin) {
    if (admin) return <Navigate replace to={adminDestination(location.state?.from)} />
    return (
      <LoginLayout>
        <LoginPage
          ended={session.data?.ended ?? false}
          onLogin={(credentials) => runAction({ credentials })}
        />
      </LoginLayout>
    )
  }

  if (!admin) {
    const from = location.pathname + location.search + location.hash
    return <Navigate replace to="/admin/login" state={{ from }} />
  }

  return (
    <Routes>
      <Route element={
        <AdminLayout
          key={admin.id}
          admin={admin}
          pending={actionPending}
          onLogout={(scope) => runAction({ scope })}
          sessionWarning={session.isError ? authErrorMessage(session.error, 'session') : undefined}
        />
      }>
        <Route index element={<Suspense fallback={<PanelStatus title="Carregando visão geral…" />}><Dashboard admin={admin} /></Suspense>} />
        <Route path="profile" element={<Suspense fallback={institutionalFallback}><SingletonPage key="profile" resource="profile" /></Suspense>} />
        <Route path="site" element={<Suspense fallback={institutionalFallback}><SingletonPage key="site" resource="site" /></Suspense>} />
        <Route path="services" element={<Suspense fallback={institutionalFallback}><CollectionsPage key="services" resource="services" /></Suspense>} />
        <Route path="social-links" element={<Suspense fallback={institutionalFallback}><CollectionsPage key="social-links" resource="social-links" /></Suspense>} />
        <Route path="categories" element={<Suspense fallback={<PanelStatus title="Carregando categorias…" />}><CategoriesPage /></Suspense>} />
        <Route path="projects" element={<Suspense fallback={projectsFallback}><ProjectsList /></Suspense>} />
        <Route path="projects/new" element={<Suspense fallback={projectsFallback}><CreateProject /></Suspense>} />
        <Route path="projects/:id" element={<Suspense fallback={projectsFallback}><ProjectEditor /></Suspense>} />
        <Route path="projects/:id/images" element={<Suspense fallback={projectsFallback}><GalleryPage /></Suspense>} />
        <Route
          path="*"
          element={
            <>
              <h1>Página administrativa não encontrada</h1>
              <Link className={styles.textLink} to="/admin">Voltar à visão geral</Link>
            </>
          }
        />
      </Route>
    </Routes>
  )
}

export default function AdminRoutes({ client }: { client?: QueryClient }) {
  const [queryClient] = useState(() => client ?? createAppQueryClient())
  return (
    <QueryClientProvider client={queryClient}>
      <div className={styles.admin}>
        <SessionRoutes />
      </div>
    </QueryClientProvider>
  )
}
