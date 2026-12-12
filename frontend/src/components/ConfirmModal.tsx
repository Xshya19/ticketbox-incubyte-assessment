import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

interface ConfirmModalProps {
  open: boolean
  title: string
  children: ReactNode
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  /** Disables the confirm button while an action is in flight. */
  confirmDisabled?: boolean
  /**
   * Destructive confirmations (delete, cancel booking) focus the safe
   * action first, so a stray Enter cannot trigger the destructive button.
   */
  destructive?: boolean
  onConfirm: () => void
  onCancel: () => void
}

function requestFrame(callback: FrameRequestCallback): number {
  if (typeof window.requestAnimationFrame === 'function') {
    return window.requestAnimationFrame(callback)
  }
  return window.setTimeout(() => callback(0), 0)
}

function cancelFrame(frame: number): void {
  if (typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(frame)
  } else {
    window.clearTimeout(frame)
  }
}

/**
 * Generic confirm dialog: focus-trapped, Esc closes, focus returns to
 * the opener on close. Focus lands on the confirm button, or on the
 * safe cancel action first when `destructive` is set.
 */
export default function ConfirmModal({
  open,
  title,
  children,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmDisabled = false,
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [isMounted, setIsMounted] = useState(open)
  const [isVisible, setIsVisible] = useState(false)
  const isMountedRef = useRef(open)
  const closeTimerRef = useRef<number | null>(null)
  const openFrameRef = useRef<number | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const onCancelRef = useRef(onCancel)
  onCancelRef.current = onCancel
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    if (open) {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      if (openFrameRef.current !== null) {
        cancelFrame(openFrameRef.current)
        openFrameRef.current = null
      }

      isMountedRef.current = true
      setIsMounted(true)
      const reducedMotion =
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      if (reducedMotion) {
        setIsVisible(true)
        return
      }

      setIsVisible(false)
      openFrameRef.current = requestFrame(() => {
        openFrameRef.current = null
        setIsVisible(true)
      })
      return () => {
        if (openFrameRef.current !== null) {
          cancelFrame(openFrameRef.current)
          openFrameRef.current = null
        }
      }
    }

    setIsVisible(false)
    if (!isMountedRef.current) return

    const reducedMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reducedMotion) {
      isMountedRef.current = false
      setIsMounted(false)
      return
    }

    const closeMs =
      Number.parseFloat(
        window
          .getComputedStyle(document.documentElement)
          .getPropertyValue('--modal-close-dur'),
      ) || 150
    const timer = window.setTimeout(() => {
      closeTimerRef.current = null
      isMountedRef.current = false
      setIsMounted(false)
    }, closeMs)
    closeTimerRef.current = timer

    return () => {
      if (closeTimerRef.current === timer) {
        window.clearTimeout(timer)
        closeTimerRef.current = null
      }
    }
  }, [open])

  useEffect(() => {
    if (!open || !isMounted) return
    const activeElement = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    openerRef.current =
      activeElement instanceof HTMLElement && activeElement !== document.body
        ? activeElement
        : null
    ;(destructive ? cancelRef.current : confirmRef.current)?.focus()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCancelRef.current()
        return
      }
      if (e.key !== 'Tab' || !dialogRef.current) return
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => !el.hasAttribute('disabled'))
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      if (openerRef.current?.isConnected) {
        openerRef.current.focus()
      } else {
        // The opener unmounted (e.g. the row was deleted): land on the
        // page content instead of stranding focus on <body>.
        document.getElementById('app-content')?.focus({ preventScroll: true })
      }
      openerRef.current = null
    }
  }, [open, isMounted, destructive])

  if (!isMounted) return null

  return (
    <div
      className={`fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/60 px-4 py-4 ${
        open ? '' : 'pointer-events-none'
      }`}
      aria-hidden={!open}
      inert={!open}
      onClick={open ? onCancel : undefined}
    >
      <div
        ref={dialogRef}
        data-testid="confirm-modal"
        role={open ? 'dialog' : undefined}
        aria-modal={open ? 'true' : undefined}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className={`tb-surface t-modal max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl p-4 text-ink shadow-ticket-modal min-[380px]:p-5 sm:p-7 ${
          open ? (isVisible ? 'is-open' : '') : 'is-closing'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="font-display text-2xl font-bold tracking-tight [overflow-wrap:anywhere]">
          {title}
        </h2>
        {description && (
          <p id={descriptionId} className="mt-3 text-sm leading-relaxed text-muted">
            {description}
          </p>
        )}
        <div id={description ? undefined : descriptionId} className="mt-3 text-sm leading-relaxed text-muted">
          {children}
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2 sm:gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="tb-secondary"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            disabled={confirmDisabled}
            aria-disabled={confirmDisabled}
            className={`${destructive ? 'tb-danger' : 'tb-primary'} disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
