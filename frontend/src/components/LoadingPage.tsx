import { Ticket } from 'lucide-react'

export default function LoadingPage() {
  return (
    <main className="tb-page grid min-h-[55svh] place-content-center justify-items-center gap-3">
      <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-tight">
        <Ticket size={24} aria-hidden="true" className="text-primary" />
        TicketBox
      </h1>
      <p role="status" className="text-sm text-muted">Loading…</p>
    </main>
  )
}
