import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { authReturnPath } from '../auth/returnPath'
import { useAuth } from '../hooks/useAuth'
import { parseApiError } from '../utils/formErrors'

const inputClass =
  'min-h-11 w-full border border-control-edge bg-card px-3 py-2 text-base text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:text-sm'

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
  const [isSubmitting, setIsSubmitting] = useState(false)
  const isSubmittingRef = useRef(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const fullNameRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const password2Ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (fieldErrors.email) emailRef.current?.focus()
    else if (fieldErrors.full_name) fullNameRef.current?.focus()
    else if (fieldErrors.password) passwordRef.current?.focus()
    else if (fieldErrors.password2) password2Ref.current?.focus()
  }, [fieldErrors])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (isSubmittingRef.current) return
    setError('')
    setFieldErrors({})
    if (password !== password2) {
      setError('Passwords do not match.')
      setFieldErrors({ password2: 'Re-enter the same password.' })
      return
    }
    isSubmittingRef.current = true
    setIsSubmitting(true)
    try {
      await register(email, fullName, password, password2)
      navigate(authReturnPath(state), { replace: true })
    } catch (err) {
      const parsed = parseApiError(err)
      setError(parsed.message)
      setFieldErrors(parsed.fields)
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-[1200px] flex-col items-center justify-center bg-paper px-6 py-8 font-sans text-ink">
      <div className="w-full max-w-md border-2 border-ink bg-card p-6">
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
              name="email"
              ref={emailRef}
              type="email"
              autoComplete="email"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
              className={inputClass}
            />
            {fieldErrors.email && (
              <p id="register-email-error" className="mt-1 text-sm text-danger">
                {fieldErrors.email}
              </p>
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
              name="full_name"
              ref={fullNameRef}
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              aria-invalid={fieldErrors.full_name ? true : undefined}
              aria-describedby={fieldErrors.full_name ? 'register-full-name-error' : undefined}
              className={inputClass}
            />
            {fieldErrors.full_name && (
              <p id="register-full-name-error" className="mt-1 text-sm text-danger">
                {fieldErrors.full_name}
              </p>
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
              name="password"
              ref={passwordRef}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              aria-invalid={fieldErrors.password ? true : undefined}
              aria-describedby={fieldErrors.password ? 'register-password-error' : undefined}
              className={inputClass}
            />
            {fieldErrors.password && (
              <p id="register-password-error" className="mt-1 text-sm text-danger">
                {fieldErrors.password}
              </p>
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
              name="password2"
              ref={password2Ref}
              type="password"
              autoComplete="new-password"
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              required
              aria-invalid={fieldErrors.password2 ? true : undefined}
              aria-describedby={fieldErrors.password2 ? 'register-password2-error' : undefined}
              className={inputClass}
            />
            {fieldErrors.password2 && (
              <p id="register-password2-error" className="mt-1 text-sm text-danger">
                {fieldErrors.password2}
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {isSubmitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>
        <p className="mt-4 text-sm text-muted">
          Already have an account?{' '}
          <Link
            to="/login"
            state={state}
            className="-mx-1 inline-flex min-h-11 items-center px-1 font-medium text-primary underline hover:text-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Log in
          </Link>
        </p>
      </div>
    </main>
  )
}
