import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { authReturnPath } from '../auth/returnPath'
import PasswordField from '../components/PasswordField'
import AuthLayout from '../components/AuthLayout'
import { useAuth } from '../hooks/useAuth'
import { parseApiError } from '../utils/formErrors'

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
    <AuthLayout
      title="Create an account"
      footer={
        <p className="flex flex-wrap items-center justify-center gap-x-1 text-center text-sm text-muted">
          Already have an account?{' '}
          <Link to="/login" state={state} className="inline-flex min-h-11 items-center rounded px-1 font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-focus">
            Log in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <div>
          <label
            htmlFor="register-email"
            className="mb-2 block text-sm font-semibold text-ink"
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
            className="tb-field"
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
            className="mb-2 block text-sm font-semibold text-ink"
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
            className="tb-field"
          />
          {fieldErrors.full_name && (
            <p id="register-full-name-error" className="mt-1 text-sm text-danger">
              {fieldErrors.full_name}
            </p>
          )}
        </div>
        <PasswordField
          id="register-password"
          label="Password"
          name="password"
          inputRef={passwordRef}
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          error={fieldErrors.password}
          hint="Use 8–128 characters, including a letter and a number."
        />
        <PasswordField
          id="register-password2"
          label="Confirm password"
          name="password2"
          inputRef={password2Ref}
          autoComplete="new-password"
          value={password2}
          onChange={setPassword2}
          error={fieldErrors.password2}
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="tb-primary mt-1"
        >
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthLayout>
  )
}
