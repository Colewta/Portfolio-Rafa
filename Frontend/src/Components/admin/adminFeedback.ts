import { createContext, useContext } from 'react'

export const AdminFeedback = createContext<(message: string) => void>(() => {})

export function useAdminFeedback() {
  return useContext(AdminFeedback)
}
