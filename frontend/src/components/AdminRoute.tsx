import { useEffect, type ReactElement } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { returnPathState } from '../auth/returnPath'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'

/** Only users with role `admin` may enter; others go home with a toast. */
export default function AdminRoute({ children }: { children: ReactElement }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  const { showToast } = useToast()
  const isAdmin = user?.role === 'admin'

  useEffect(() => {
    if (!isLoading && user && !isAdmin) showToast('Admins only', 'error')
  }, [isLoading, user, isAdmin, showToast])

  if (isLoading) {
    return (
      <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
        <p className="text-sm text-muted">Loading…</p>
      </main>
    )
  }
  if (!user) return <Navigate to="/login" replace state={returnPathState(location)} />
  if (!isAdmin) return <Navigate to="/" replace />
  return children
}
