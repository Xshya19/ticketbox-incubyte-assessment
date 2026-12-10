import type { ReactElement } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

/** Any logged-in user may enter; otherwise redirect to /login. */
export default function ProtectedRoute({ children }: { children: ReactElement }) {
  const { user, isLoading } = useAuth()
  if (isLoading) {
    return (
      <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
        <p className="text-sm text-muted">Loading…</p>
      </main>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return children
}
