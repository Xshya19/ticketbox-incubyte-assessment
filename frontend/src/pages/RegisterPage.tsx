import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { authReturnPath } from '../auth/returnPath'
import { useAuth } from '../hooks/useAuth'
import { parseApiError } from '../utils/formErrors'

const inputClass =
  'min-h-11 w-full rounded-lg border border-control-edge bg-card px-3 py-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-focus'

export default function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const { state } = useLocation()
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setFieldErrors({})
    if (password !== password2) {
      setError('Passwords do not match.')
      return
    }
    try {
      await register(email, fullName, password, password2)
      navigate(authReturnPath(state), { replace: true })
    } catch (err) {
      const parsed = parseApiError(err)
      setError(parsed.message)
      setFieldErrors(parsed.fields)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-[1200px] flex-col items-center justify-center bg-paper px-6 py-8 font-sans text-ink">
      <div className="w-full max-w-md rounded-xl border border-line bg-card p-6">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">
          TicketBox
        </h1>
        <h2 className="mt-1 font-display text-xl font-bold">Create an account</h2>
        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <div>
            <label
              htmlFor="register-email"
              className="mb-1 block text-sm font-medium"
            >
              Email
            </label>
            <input
              id="register-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className={inputClass}
            />
            {fieldErrors.email && (
              <p className="mt-1 text-sm text-danger">{fieldErrors.email}</p>
            )}
          </div>
          <div>
            <label
              htmlFor="register-full-name"
              className="mb-1 block text-sm font-medium"
            >
              Full name
            </label>
            <input
              id="register-full-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className={inputClass}
            />
            {fieldErrors.full_name && (
              <p className="mt-1 text-sm text-danger">{fieldErrors.full_name}</p>
            )}
          </div>
          <div>
            <label
              htmlFor="register-password"
              className="mb-1 block text-sm font-medium"
            >
              Password
            </label>
            <input
              id="register-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className={inputClass}
            />
            {fieldErrors.password && (
              <p className="mt-1 text-sm text-danger">{fieldErrors.password}</p>
            )}
          </div>
          <div>
            <label
              htmlFor="register-password2"
              className="mb-1 block text-sm font-medium"
            >
              Confirm password
            </label>
            <input
              id="register-password2"
              type="password"
              autoComplete="new-password"
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              required
              className={inputClass}
            />
            {fieldErrors.password2 && (
              <p className="mt-1 text-sm text-danger">{fieldErrors.password2}</p>
            )}
          </div>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Create account
          </button>
        </form>
        <p className="mt-4 text-sm text-muted">
          Already have an account?{' '}
          <Link to="/login" state={state} className="font-medium text-primary underline">
            Log in
          </Link>
        </p>
      </div>
    </main>
  )
}
