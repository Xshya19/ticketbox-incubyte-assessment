import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CalendarDays, LogOut, Settings2, Ticket, TicketCheck } from 'lucide-react'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { useAuth } from './hooks/useAuth'
import { ToastProvider } from './components/Toast'
import AdminRoute from './components/AdminRoute'
import LoadingPage from './components/LoadingPage'
import ProtectedRoute from './components/ProtectedRoute'
import RouteErrorBoundary from './components/RouteErrorBoundary'
import DashboardPage from './pages/DashboardPage'
import EventDetailPage from './pages/EventDetailPage'
import LoginPage from './pages/LoginPage'
import MyBookingsPage from './pages/MyBookingsPage'
import RegisterPage from './pages/RegisterPage'

const AdminPage = lazy(() => import('./pages/AdminPage'))
const AdminEventForm = lazy(() => import('./components/AdminEventForm'))
const VerifyTicketPage = lazy(() => import('./pages/VerifyTicketPage'))

function NotFoundPage() {
  return (
    <main className="tb-page">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">
        That page doesn&apos;t exist.
      </h1>
      <p className="mt-2 text-sm text-muted">
        The link may be old. Browse the events to find your way back.
      </p>
      <Link
        to="/"
        className="tb-primary mt-6"
      >
        Browse events
      </Link>
    </main>
  )
}

function Header() {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  if (!user && (pathname === '/login' || pathname === '/register')) return null
  const navClass = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-2 text-sm font-semibold text-muted hover:bg-panel hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-[current=page]:bg-panel aria-[current=page]:text-stage sm:px-3'
  return (
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-1 px-4 py-2 font-sans text-ink sm:px-6 sm:py-2.5">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg font-display text-lg font-extrabold tracking-tight hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:gap-2 sm:text-[1.375rem]"
        >
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-white" aria-hidden="true">
            <Ticket size={19} focusable="false" />
          </span>
          TicketBox
        </Link>
        {user && (
          <div className="flex items-center gap-1 sm:gap-2">
            <nav
              aria-label="Account navigation"
              className="flex items-center gap-1"
            >
              <NavLink to="/" end className={`${navClass} max-sm:hidden`}>
                <CalendarDays size={17} aria-hidden="true" />
                Events
              </NavLink>
              <NavLink to="/bookings" title="My bookings" className={navClass}>
                <TicketCheck size={18} aria-hidden="true" />
                <span className={user.role === 'admin' ? 'max-[420px]:sr-only' : 'max-[340px]:sr-only'}>My bookings</span>
              </NavLink>
              {user.role === 'admin' && (
                <NavLink to="/admin" title="Admin" className={navClass}>
                  <Settings2 size={18} aria-hidden="true" />
                  <span className="max-sm:sr-only">Admin</span>
                </NavLink>
              )}
            </nav>
            <span className="ml-2 hidden max-w-52 truncate border-l border-line pl-4 text-sm text-muted lg:inline" title={user.email}>
              {user.email}
            </span>
            <button
              type="button"
              onClick={logout}
              title="Log out"
              className="tb-secondary min-w-11 border-transparent bg-transparent px-2 sm:px-3"
            >
              <LogOut size={17} aria-hidden="true" focusable="false" />
              <span className="max-sm:sr-only">Log out</span>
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
      <div key={pathname}>
        {children}
      </div>
    </div>
  )
}

function LazyRoutes() {
  const { pathname } = useLocation()
  return (
    <RouteErrorBoundary resetKey={pathname}>
      <Suspense fallback={<LoadingPage />}>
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
            path="/admin/tickets/verify"
            element={
              <AdminRoute>
                <VerifyTicketPage />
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

function SessionContent() {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }))

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <div className="min-h-screen bg-paper">
          <a
            href="#app-content"
            className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-lg focus:bg-card focus:px-3 focus:font-semibold focus:text-ink focus:ring-2 focus:ring-focus"
          >
            Skip to content
          </a>
          <Header />
          <RouteContent>
            <LazyRoutes />
          </RouteContent>
        </div>
      </ToastProvider>
    </QueryClientProvider>
  )
}

function SessionBoundary() {
  const { sessionKey } = useAuth()
  // A new sign-in must not inherit private queries, mutations, or page state.
  return <SessionContent key={sessionKey ?? 'signed-out'} />
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <SessionBoundary />
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
