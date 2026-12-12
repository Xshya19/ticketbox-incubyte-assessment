import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { authReturnPath } from '../auth/returnPath'
import PasswordField from '../components/PasswordField'
import AuthLayout from '../components/AuthLayout'
import { useAuth } from '../hooks/useAuth'
import { parseApiError } from '../utils/formErrors'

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

  const signIn = async (loginEmail: string, loginPassword: string, destination: string) => {
    if (isSubmitting) return
    setIsSubmitting(true)
    setError('')
    setFieldErrors({})
    try {
      await login(loginEmail, loginPassword)
      navigate(destination, { replace: true })
    } catch (err) {
      const parsed = parseApiError(err)
      setError(parsed.message)
      setFieldErrors(parsed.fields)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    void signIn(email, password, authReturnPath(state))
  }

  return (
    <AuthLayout
      title="Log in"
      footer={
        <p className="flex flex-wrap items-center justify-center gap-x-1 text-center text-sm text-muted">
          No account yet?{' '}
          <Link to="/register" state={state} className="inline-flex min-h-11 items-center rounded px-1 font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-focus">
            Create an account
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <div>
          <label htmlFor="login-email" className="mb-2 block text-sm font-semibold text-ink">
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
            className="tb-field"
          />
          {fieldErrors.email && (
            <p id="login-email-error" className="mt-1 text-sm text-danger">
              {fieldErrors.email}
            </p>
          )}
        </div>
        <PasswordField
          id="login-password"
          label="Password"
          name="password"
          inputRef={passwordRef}
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          error={fieldErrors.password}
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="tb-primary mt-1"
        >
          {isSubmitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <div className="mt-6 border-t border-line pt-5">
        <p className="mb-3 text-center text-sm font-semibold text-muted">Explore the demo</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void signIn('userdemo@ticketbox.demo', 'userdemo', '/')}
            className="tb-secondary min-h-11 px-3 text-sm"
          >
            Continue as attendee
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void signIn('admindemo@ticketbox.demo', 'admindemo', '/admin')}
            className="tb-secondary min-h-11 px-3 text-sm"
          >
            Continue as admin
          </button>
        </div>
      </div>
    </AuthLayout>
  )
}
