/** Loading skeletons for the event grid — never a blank page. */
export default function Skeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      data-testid="event-grid-skeleton"
      role="status"
      aria-live="polite"
      aria-label="Loading events"
      className="grid grid-cols-1 gap-6 md:grid-cols-2 wide:grid-cols-3"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="h-48 motion-safe:animate-pulse rounded-xl border border-line bg-card"
        />
      ))}
    </div>
  )
}
