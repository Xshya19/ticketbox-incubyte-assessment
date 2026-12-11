import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { useAuth } from './hooks/useAuth'
import { ToastProvider } from './components/Toast'
import AdminRoute from './components/AdminRoute'
import AdminEventForm from './components/AdminEventForm'
import ProtectedRoute from './components/ProtectedRoute'
import AdminPage from './pages/AdminPage'
import DashboardPage from './pages/DashboardPage'
import EventDetailPage from './pages/EventDetailPage'
import LoginPage from './pages/LoginPage'
import MyBookingsPage from './pages/MyBookingsPage'
import RegisterPage from './pages/RegisterPage'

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
        className="mt-6 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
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
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-4 py-2 font-sans text-ink sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-3">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center font-display text-xl font-extrabold tracking-tight"
        >
          TicketBox
        </Link>
        {user && (
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-3">
            <nav
              aria-label="Account navigation"
              className="flex items-center gap-1 sm:gap-3"
            >
              <Link
                to="/bookings"
                className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-sm font-medium text-ink hover:bg-paper hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                My bookings
              </Link>
              {user.role === 'admin' && (
                <Link
                  to="/admin"
                  className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-sm font-medium text-ink hover:bg-paper hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  Admin
                </Link>
              )}
            </nav>
            <span className="hidden text-sm text-muted sm:inline">
              {user.email}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-11 items-center rounded-lg border border-line bg-card px-3 py-2 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Log out
            </button>
          </div>
        )}
      </div>
    </header>
  )
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <div className="min-h-screen bg-paper">
              <Header />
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
            </div>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
