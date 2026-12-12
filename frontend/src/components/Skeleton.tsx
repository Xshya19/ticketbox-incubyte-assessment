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
  variant?: 'rows' | 'panel' | 'tickets'
  label?: string
}) {
  if (variant === 'panel') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={label}
        className="tb-surface motion-safe:animate-pulse p-6"
      >
        <div aria-hidden="true">
          <div className="mb-3 h-8 w-2/3 bg-line" />
          <div className="mb-2 h-4 w-1/2 bg-paper" />
          <div className="h-4 w-1/3 bg-paper" />
        </div>
      </div>
    )
  }

  if (variant === 'tickets') {
    return (
      <div role="status" aria-live="polite" aria-label={label} className="grid gap-3 sm:gap-4 md:grid-cols-2">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="tb-surface tb-ticket motion-safe:animate-pulse" aria-hidden="true">
            <div className="border-r border-dashed border-line bg-panel" />
            <div className="space-y-3 px-4 py-5">
              <div className="h-3 w-16 rounded-sm bg-panel" />
              <div className="h-6 w-3/4 rounded-sm bg-panel" />
              <div className="h-4 w-1/2 rounded-sm bg-panel" />
              <div className="h-11 w-28 rounded-lg bg-panel" />
            </div>
          </div>
        ))}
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
