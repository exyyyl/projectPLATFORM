import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useSession } from '@/providers/session-context'

export function RequireSession() {
  const { user } = useSession()
  const location = useLocation()
  return user ? <Outlet /> : (
    <Navigate to="/login" replace state={{ from: location.pathname + location.search + location.hash }} />
  )
}
