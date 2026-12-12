import { useEffect, type ReactElement } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { returnPathState } from '../auth/returnPath'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import LoadingPage from './LoadingPage'

/** Only users with role `admin` may enter; others go home with a toast. */
export default function AdminRoute({ children }: { children: ReactElement }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  const { showToast } = useToast()
  const isAdmin = user?.role === 'admin'

  useEffect(() => {
    if (!isLoading && user && !isAdmin) showToast('Admins only', 'error')
  }, [isLoading, user, isAdmin, showToast])

  if (isLoading) return <LoadingPage />
  if (!user) return <Navigate to="/login" replace state={returnPathState(location)} />
  if (!isAdmin) return <Navigate to="/" replace />
  return children
}
