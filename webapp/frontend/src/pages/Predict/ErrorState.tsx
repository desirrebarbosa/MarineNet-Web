import { useEffect, useRef } from 'react'
import type { PredictError } from '../../lib/api'

interface ErrorStateProps {
  error: PredictError
  name: string
  onRetry: () => void
  onExplore: () => void
}

function message(error: PredictError, name: string) {
  const file = <span className="mono">{name}</span>
  switch (error.kind) {
    case 'config':
      return <>This site has no model server address yet, so {file} was not sent. The site owner needs to set VITE_API_URL.</>
    case 'timeout':
      return (
        <>
          The request for {file} got no answer within 30 seconds. Try again, or explore the curated set.
        </>
      )
    case 'network':
      return (
        <>
          The browser could not connect to the model server, so {file} was not processed. Check your connection and
          try again, or explore the curated set.
        </>
      )
    default:
      return (
        <>
          The model server could not process {file}
          {error.detail ? `: ${error.detail}` : '.'} Try again, or explore the curated set.
        </>
      )
  }
}

export function ErrorState({ error, name, onRetry, onExplore }: ErrorStateProps) {
  const retryRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    retryRef.current?.focus()
  }, [])
  return (
    <div className="state in" role="alert">
      <div className="state-inner">
        <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3 2 20h20L12 3z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M12 10v4.5M12 17.2v.1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <p className="state-title">{error.kind === 'config' ? 'No model server configured' : "Couldn't reach the model server"}</p>
        <p>{message(error, name)}</p>
        <div className="actions">
          <button ref={retryRef} type="button" className="btn btn-primary btn-s" onClick={onRetry}>
            Try again
          </button>
          <button type="button" className="btn btn-ghost btn-s" onClick={onExplore}>
            Explore the curated set
          </button>
        </div>
      </div>
    </div>
  )
}
