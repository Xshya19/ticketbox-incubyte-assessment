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
      <main className="tb-page">
        <div role="alert" className="tb-surface p-5 sm:p-8">
          <h1 className="font-display text-3xl font-extrabold tracking-tight">
            Couldn’t load this page.
          </h1>
          <p className="mt-2 max-w-md text-sm text-muted">
            Check your connection and try again, or return to the event list.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={this.retry}
              className="tb-primary"
            >
              Try again
            </button>
            <Link
              to="/"
              className="tb-secondary"
            >
              Browse events
            </Link>
          </div>
        </div>
      </main>
    )
  }
}
