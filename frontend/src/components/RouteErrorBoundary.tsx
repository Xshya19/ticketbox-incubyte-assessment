import { Component, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface RouteErrorBoundaryProps {
  children: ReactNode
  /** When the route changes, a caught error clears so the new page can render. */
  resetKey?: string
}

interface RouteErrorBoundaryState {
  hasError: boolean
}

/**
 * Recovery shell for lazy route chunks: if a chunk fails to load (stale
 * deploy, flaky connection) the user gets a retry instead of a blank
 * page. Navigating to another route also resets the boundary.
 */
export default class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true }
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps) {
    if (
      this.state.hasError &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ hasError: false })
    }
  }

  retry = () => {
    this.setState({ hasError: false })
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <main className="mx-auto max-w-[1200px] bg-paper px-6 py-16 font-sans text-ink">
        <div role="alert">
          <h1 className="font-display text-3xl font-extrabold tracking-tight">
            Couldn’t load this page.
          </h1>
          <p className="mt-2 max-w-md text-sm text-muted">
            The page code didn’t arrive. This usually means a stale tab
            after an update or a dropped connection. Try again, or head
            back to the lineup.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={this.retry}
              className="inline-flex min-h-11 items-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Try again
            </button>
            <Link
              to="/"
              className="inline-flex min-h-11 items-center border border-control-edge bg-card px-4 py-2 text-sm font-medium text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Browse events
            </Link>
          </div>
        </div>
      </main>
    )
  }
}
