import { Component, useEffect, useRef } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Button } from './Button'

const CHUNK_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i
const RELOAD_FLAG = 'marinenet:chunk-reload'

export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return CHUNK_ERROR.test(message)
}

/** Marks that an automatic reload was tried. Returns false when one was already tried or storage is unavailable. */
function claimAutoReload(): boolean {
  try {
    if (sessionStorage.getItem(RELOAD_FLAG)) return false
    sessionStorage.setItem(RELOAD_FLAG, '1')
    return true
  } catch {
    return false
  }
}

/** Call after a page renders successfully so a later deploy can use the one-time reload again. */
export function clearAutoReloadFlag(): void {
  try {
    sessionStorage.removeItem(RELOAD_FLAG)
  } catch {
    // Storage is unavailable; nothing to clear.
  }
}

/** Renders nothing. Placed beside a page, it clears the reload flag once that page has rendered. */
export function PageLoaded() {
  useEffect(clearAutoReloadFlag, [])
  return null
}

function Fallback({ onRetry, onReload }: { onRetry: () => void; onReload: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [])
  return (
    <div className="wrap">
      <div className="route-error" role="alert">
        <h1 ref={heading} tabIndex={-1}>
          This page didn't load
        </h1>
        <p>Check your connection, then try again.</p>
        <div className="route-error-actions">
          <Button onClick={onRetry}>Try again</Button>
          <Button variant="ghost" onClick={onReload}>
            Reload the site
          </Button>
        </div>
      </div>
    </div>
  )
}

interface Props {
  children: ReactNode
  /** Called before the boundary re-renders its children, so the caller can recreate failed lazy components. */
  onRetry?: () => void
  /** Replaceable in tests; defaults to location.reload(). */
  reload?: () => void
}

interface State {
  failed: boolean
}

export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Page failed to load', error, info.componentStack)
    if (isChunkLoadError(error) && claimAutoReload()) this.reload()
  }

  private reload = () => (this.props.reload ?? (() => window.location.reload()))()

  private retry = () => {
    this.props.onRetry?.()
    this.setState({ failed: false })
  }

  render() {
    if (this.state.failed) return <Fallback onRetry={this.retry} onReload={this.reload} />
    return this.props.children
  }
}
