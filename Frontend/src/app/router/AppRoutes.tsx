import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import { PublicPage } from '../../pages/public/PublicPage'

const AdminRoutes = lazy(() => import('./AdminRoutes'))

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<PublicPage />} />
      <Route
        path="/admin/*"
        element={
          <Suspense fallback={<p role="status">Carregando painel…</p>}>
            <AdminRoutes />
          </Suspense>
        }
      />
      <Route path="*" element={<PublicPage notFound />} />
    </Routes>
  )
}
