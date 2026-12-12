import type { ReactNode } from 'react'
import { Ticket } from 'lucide-react'

interface AuthLayoutProps {
  title: string
  children: ReactNode
  footer: ReactNode
}

export default function AuthLayout({ title, children, footer }: AuthLayoutProps) {
  return (
    <main className="tb-page grid min-h-svh place-items-center py-4 sm:py-8">
      <section className="tb-surface grid w-full max-w-[65rem] overflow-hidden shadow-event-panel md:min-h-[35rem] md:grid-cols-[0.92fr_1fr]">
        <div className="tb-auth-plate flex min-h-32 items-start bg-stage p-5 text-white sm:min-h-40 sm:p-7 md:min-h-full lg:p-10">
          <div className="flex items-center gap-2 font-display text-xl font-extrabold tracking-tight sm:text-2xl">
            <span className="grid size-9 place-items-center rounded-xl bg-card text-primary">
              <Ticket aria-hidden="true" size={22} />
            </span>
            TicketBox
          </div>
        </div>
        <div className="flex min-w-0 items-center px-5 py-6 sm:px-9 sm:py-10 lg:px-14 lg:py-12">
          <div className="mx-auto w-full max-w-[25rem]">
            <h1 className="font-display text-[1.875rem] font-bold leading-tight tracking-[-0.035em] sm:text-[2.25rem]">
              {title}
            </h1>
            <div className="mt-6">{children}</div>
            <div className="mt-5 border-t border-line pt-3">{footer}</div>
          </div>
        </div>
      </section>
    </main>
  )
}
