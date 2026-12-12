import type { ReactElement } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { returnPathState } from '../auth/returnPath'
import { useAuth } from '../hooks/useAuth'
import LoadingPage from './LoadingPage'

/** Any logged-in user may enter; otherwise redirect to /login. */
export default function ProtectedRoute({ children }: { children: ReactElement }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <LoadingPage />
  if (!user) return <Navigate to="/login" replace state={returnPathState(location)} />
  return children
}
