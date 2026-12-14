import { createBrowserRouter, RouterProvider } from 'react-router'
import { AppRoutes } from './app/router/AppRoutes'

const router = createBrowserRouter([{ path: '*', element: <AppRoutes /> }])

export default function App() {
  return <RouterProvider router={router} />
}
