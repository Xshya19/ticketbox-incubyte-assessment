import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { X } from 'lucide-react'
import { ToastContext } from '../hooks/useToast'

interface ToastItem {
  id: number
  message: string
  kind: 'success' | 'error'
  entered: boolean
  leaving: boolean
}

/** Success toasts clear in 5s; errors linger 8s so they can be read. */
const AUTO_DISMISS_MS: Record<ToastItem['kind'], number> = {
  success: 5000,
  error: 8000,
}

/** Matches `--toast-close` in index.css (the exit transition). */
const EXIT_MS = 250

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const nextId = useRef(1)
  const timersRef = useRef<number[]>([])

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      // Prune fired timers so the registry can't grow without bound.
      timersRef.current = timersRef.current.filter((t) => t !== id)
      fn()
    }, ms)
    timersRef.current.push(id)
    return id
  }, [])

  useEffect(() => {
    const timers = timersRef.current
    return () => timers.forEach((id) => window.clearTimeout(id))
  }, [])

  const dismiss = useCallback(
    (id: number) => {
      const reducedMotion =
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ??
        false
      if (reducedMotion) {
        setToasts((prev) => prev.filter((t) => t.id !== id))
        return
      }
      setToasts((prev) =>
        prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)),
      )
      later(
        () => setToasts((prev) => prev.filter((t) => t.id !== id)),
        EXIT_MS,
      )
    },
    [later],
  )

  const showToast = useCallback(
    (message: string, kind: 'success' | 'error' = 'success') => {
      const id = nextId.current++
      setToasts((prev) => [
        ...prev,
        { id, message, kind, entered: false, leaving: false },
      ])
      // Next tick so the enter transition runs from the resting state.
      later(() => {
        setToasts((prev) =>
          prev.map((t) => (t.id === id ? { ...t, entered: true } : t)),
        )
      }, 16)
      later(() => dismiss(id), AUTO_DISMISS_MS[kind])
    },
    [dismiss, later],
  )

  const value = useMemo(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        data-testid="toast-region"
        className="fixed bottom-4 right-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col gap-2 [margin-bottom:env(safe-area-inset-bottom)]"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className={`t-toast flex items-center gap-1 rounded-xl py-1.5 pl-4 pr-1.5 text-sm font-medium text-white shadow-lg ${
              toast.kind === 'success' ? 'bg-success' : 'bg-danger'
            } ${toast.entered && !toast.leaving ? 'is-open' : ''}`}
          >
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {toast.message}
            </span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="flex min-h-11 w-11 shrink-0 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              <X size={16} strokeWidth={2} aria-hidden="true" focusable="false" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
