import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { BrowserRouter, Link, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { useAuth } from './hooks/useAuth'
import { ToastProvider } from './components/Toast'
import AdminRoute from './components/AdminRoute'
import ProtectedRoute from './components/ProtectedRoute'
import RouteErrorBoundary from './components/RouteErrorBoundary'
import DashboardPage from './pages/DashboardPage'
import EventDetailPage from './pages/EventDetailPage'
import LoginPage from './pages/LoginPage'
import MyBookingsPage from './pages/MyBookingsPage'
import RegisterPage from './pages/RegisterPage'

const AdminPage = lazy(() => import('./pages/AdminPage'))
const AdminEventForm = lazy(() => import('./components/AdminEventForm'))

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})

function NotFoundPage() {
  return (
    <main className="mx-auto max-w-[1200px] bg-paper px-6 py-16 font-sans text-ink">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">
        That page doesn&apos;t exist.
      </h1>
      <p className="mt-2 text-sm text-muted">
        The link may be old. Browse the events to find your way back.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex min-h-11 items-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        Browse events
      </Link>
    </main>
  )
}

function Header() {
  const { user, logout } = useAuth()
  const queryClient = useQueryClient()
  const handleLogout = () => {
    queryClient.removeQueries({ queryKey: ['bookings', 'me'] })
    logout()
  }
  return (
    <header className="border-b-2 border-ink bg-paper">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 font-sans text-ink sm:px-6 sm:py-3">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center font-display text-2xl font-extrabold tracking-[-0.03em] transition-colors hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          TicketBox<span aria-hidden="true" className="text-primary">.</span>
        </Link>
        {user && (
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-3">
            <nav
              aria-label="Account navigation"
              className="flex items-center gap-1 sm:gap-3"
            >
              <Link
                to="/bookings"
                className="inline-flex min-h-11 items-center px-2.5 text-sm font-medium text-ink hover:bg-paper hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                My bookings
              </Link>
              {user.role === 'admin' && (
                <Link
                  to="/admin"
                  className="inline-flex min-h-11 items-center px-2.5 text-sm font-medium text-ink hover:bg-paper hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  Admin
                </Link>
              )}
            </nav>
            <span className="hidden max-w-56 truncate text-sm text-muted sm:inline" title={user.email}>
              {user.email}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-11 items-center border border-control-edge bg-card px-3 py-2 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Log out
            </button>
          </div>
        )}
      </div>
    </header>
  )
}

function RouteContent({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  const previousPath = useRef(pathname)
  const content = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (pathname === previousPath.current) return
    previousPath.current = pathname
    // PUSH navigations start at the top; POP (back/forward) lets the
    // browser restore the previous scroll position.
    if (navigationType === 'PUSH') window.scrollTo(0, 0)
    // Land focus on the page heading so screen readers announce the new
    // page (and keyboard users start from its first element); the
    // container is the fallback for heading-less views.
    const heading = content.current?.querySelector<HTMLElement>('h1, h2')
    if (heading) {
      heading.setAttribute('tabindex', '-1')
      heading.focus({ preventScroll: navigationType !== 'PUSH' })
    } else {
      content.current?.focus({ preventScroll: navigationType !== 'PUSH' })
    }
  }, [pathname, navigationType])

  return (
    <div id="app-content" ref={content} tabIndex={-1} className="focus:outline-none">
      {/* Enter-only route transition (transitions-dev 08 adaptation):
          keyed by pathname so each navigation plays it once. */}
      <div key={pathname} className="route-enter">
        {children}
      </div>
    </div>
  )
}

function LazyRoutes() {
  const { pathname } = useLocation()
  return (
    <RouteErrorBoundary resetKey={pathname}>
      <Suspense
        fallback={
          <main className="mx-auto max-w-[1200px] px-6 py-8 text-ink">
            <p role="status" className="text-sm text-muted">Loading page…</p>
          </main>
        }
      >
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/events/:id"
            element={
              <ProtectedRoute>
                <EventDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bookings"
            element={
              <ProtectedRoute>
                <MyBookingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <AdminPage />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/events/new"
            element={
              <AdminRoute>
                <AdminEventForm />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/events/:id/edit"
            element={
              <AdminRoute>
                <AdminEventForm />
              </AdminRoute>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </RouteErrorBoundary>
  )
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <div className="min-h-screen bg-paper">
              <a
                href="#app-content"
                className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-card focus:px-3 focus:font-semibold focus:text-ink focus:ring-2 focus:ring-focus"
              >
                Skip to content
              </a>
              <Header />
              <RouteContent>
                <LazyRoutes />
              </RouteContent>
            </div>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
