import { useCallback } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router'

export function useInstitutionalGuard(dirty: boolean) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty && nextLocation.pathname !== '/admin/login' && currentLocation.pathname !== nextLocation.pathname,
  )
  useBeforeUnload(useCallback((event: BeforeUnloadEvent) => {
    if (dirty) event.preventDefault()
  }, [dirty]))
  return blocker
}
