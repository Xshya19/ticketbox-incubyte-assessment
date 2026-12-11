import type { ReactElement } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { returnPathState } from '../auth/returnPath'
import { useAuth } from '../hooks/useAuth'

/** Any logged-in user may enter; otherwise redirect to /login. */
export default function ProtectedRoute({ children }: { children: ReactElement }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) {
    return (
      <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
        <p className="text-sm text-muted">Loading…</p>
      </main>
    )
  }
  if (!user) return <Navigate to="/login" replace state={returnPathState(location)} />
  return children
}
