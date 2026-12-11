/**
 * Loading skeletons shaped like the content they precede, so arrival
 * causes no layout shift: listing rows for lists/tables, and a single
 * panel for detail/form pages. Never a blank page.
 */
export default function Skeleton({
  count = 6,
  variant = 'rows',
  label = 'Loading events',
}: {
  count?: number
  variant?: 'rows' | 'panel'
  label?: string
}) {
  if (variant === 'panel') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={label}
        className="motion-safe:animate-pulse border border-line bg-card p-6"
      >
        <div aria-hidden="true">
          <div className="mb-3 h-8 w-2/3 bg-line" />
          <div className="mb-2 h-4 w-1/2 bg-paper" />
          <div className="h-4 w-1/3 bg-paper" />
        </div>
      </div>
    )
  }

  return (
    <div role="status" aria-live="polite" aria-label={label} className="flex flex-col">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="motion-safe:animate-pulse flex gap-4 border-b border-control-edge/40 py-5 sm:gap-6"
        >
          <div className="w-[68px] shrink-0 sm:w-[84px]">
            <div className="mb-2 h-8 w-12 bg-line" />
            <div className="h-3 w-10 bg-paper" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="mb-2 h-5 w-2/3 bg-line" />
            <div className="mb-2 h-3.5 w-1/2 bg-paper" />
            <div className="h-3.5 w-1/3 bg-paper" />
          </div>
          <div className="hidden h-11 w-28 shrink-0 bg-paper sm:block" />
        </div>
      ))}
    </div>
  )
}
