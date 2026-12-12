import { Ticket } from 'lucide-react'

interface EmptyStateProps {
  title: string
  message: string
  actionLabel?: string
  onAction?: () => void
}

export default function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="tb-surface flex flex-col items-start gap-2 px-5 py-8 sm:px-8">
      <span className="mb-1 grid size-11 place-items-center rounded-xl bg-panel text-stage" aria-hidden="true">
        <Ticket size={21} focusable="false" />
      </span>
      <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
      <p className="max-w-prose text-sm leading-relaxed text-muted">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="tb-primary mt-2"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
