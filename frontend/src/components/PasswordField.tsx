import { useState, type Ref } from 'react'
import { Eye, EyeOff } from 'lucide-react'

interface PasswordFieldProps {
  id: string
  label: string
  name: 'password' | 'password2'
  autoComplete: 'current-password' | 'new-password'
  value: string
  onChange: (value: string) => void
  inputRef: Ref<HTMLInputElement>
  error?: string
  hint?: string
}

export default function PasswordField({
  id, label, name, autoComplete, value, onChange, inputRef, error, hint,
}: PasswordFieldProps) {
  const [revealed, setRevealed] = useState(false)
  const ShowIcon = revealed ? EyeOff : Eye

  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold text-ink">{label}</label>
      <div className="relative">
        <input
          id={id}
          name={name}
          ref={inputRef}
          type={revealed ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className="tb-field pr-12"
        />
        <button
          type="button"
          aria-controls={id}
          onClick={() => setRevealed(!revealed)}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-focus"
        >
          <ShowIcon aria-hidden="true" size={18} strokeWidth={1.75} />
          <span className="sr-only">{revealed ? 'Hide' : 'Show'} {label.toLowerCase()}</span>
        </button>
      </div>
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-sm text-danger">{error}</p>
      ) : hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs leading-relaxed text-muted">{hint}</p>
      )}
    </div>
  )
}
