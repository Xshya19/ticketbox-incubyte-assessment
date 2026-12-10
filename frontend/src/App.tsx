import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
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

function Header() {
  const { user, logout } = useAuth()
  return (
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between px-6 py-3 font-sans text-ink">
        <Link
          to="/"
          className="font-display text-xl font-extrabold tracking-tight"
        >
          TicketBox
        </Link>
        {user && (
          <div className="flex items-center gap-3">
            <Link
              to="/bookings"
              className="text-sm font-medium text-ink hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              My bookings
            </Link>
            {user.role === 'admin' && (
              <Link
                to="/admin"
                className="text-sm font-medium text-ink hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                Admin
              </Link>
            )}
            <span className="hidden text-sm text-muted sm:inline">
              {user.email}
            </span>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-line bg-card px-3 py-1.5 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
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
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </div>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
