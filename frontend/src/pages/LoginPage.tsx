import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { authReturnPath } from '../auth/returnPath'
import { useAuth } from '../hooks/useAuth'
import { parseApiError } from '../utils/formErrors'

const inputClass =
  'min-h-11 w-full border border-control-edge bg-card px-3 py-2 text-base text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:text-sm'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const { state } = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (fieldErrors.email) emailRef.current?.focus()
    else if (fieldErrors.password) passwordRef.current?.focus()
  }, [fieldErrors])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return
    setIsSubmitting(true)
    setError('')
    setFieldErrors({})
    try {
      await login(email, password)
      navigate(authReturnPath(state), { replace: true })
    } catch (err) {
      const parsed = parseApiError(err)
      setError(parsed.message)
      setFieldErrors(parsed.fields)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-[1200px] flex-col items-center justify-center bg-paper px-6 py-8 font-sans text-ink">
      <div className="w-full max-w-md border-2 border-ink bg-card p-6">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">
          TicketBox
        </h1>
        <h2 className="mt-1 font-display text-xl font-bold">Log in</h2>
        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <div>
            <label htmlFor="login-email" className="mb-1 block text-sm font-medium">
              Email
            </label>
            <input
              id="login-email"
              name="email"
              ref={emailRef}
              type="email"
              autoComplete="email"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
              className={inputClass}
            />
            {fieldErrors.email && (
              <p id="login-email-error" className="mt-1 text-sm text-danger">
                {fieldErrors.email}
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor="login-password"
              className="mb-1 block text-sm font-medium"
            >
              Password
            </label>
            <input
              id="login-password"
              name="password"
              ref={passwordRef}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              aria-invalid={fieldErrors.password ? true : undefined}
              aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
              className={inputClass}
            />
            {fieldErrors.password && (
              <p id="login-password-error" className="mt-1 text-sm text-danger">
                {fieldErrors.password}
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {isSubmitting ? 'Logging in…' : 'Log in'}
          </button>
        </form>
        <p className="mt-4 text-sm text-muted">
          No account yet?{' '}
          <Link
            to="/register"
            state={state}
            className="-mx-1 inline-flex min-h-11 items-center px-1 font-medium text-primary underline hover:text-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Create an account
          </Link>
        </p>
      </div>
    </main>
  )
}
