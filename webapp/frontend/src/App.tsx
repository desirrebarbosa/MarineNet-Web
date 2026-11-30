import { Suspense, useEffect, useState } from 'react'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { PageLoaded, RouteErrorBoundary } from './components/RouteErrorBoundary'
import { lazyWithRetry } from './lib/lazyWithRetry'
import type { RetryablePage } from './lib/lazyWithRetry'
import { useHashRoute } from './lib/router'
import type { Route } from './lib/router'

export type Pages = Record<Route, RetryablePage>

const PAGES: Pages = {
  home: lazyWithRetry(() => import('./pages/Home')),
  predict: lazyWithRetry(() => import('./pages/Predict/index')),
  performance: lazyWithRetry(() => import('./pages/Performance')),
  about: lazyWithRetry(() => import('./pages/About')),
}

function QuietFallback() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 200)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="page-fallback wrap muted" role={show ? 'status' : undefined}>
      {show ? 'Loading' : null}
    </div>
  )
}

function PageSlot({ page }: { page: RetryablePage }) {
  const Page = page.get()
  return <Page />
}

interface AppProps {
  pages?: Pages
  reload?: () => void
}

export function App({ pages = PAGES, reload }: AppProps = {}) {
  const route = useHashRoute()
  return (
    <div className="app">
      <Header route={route} />
      <main>
        <RouteErrorBoundary key={route} onRetry={pages[route].reset} reload={reload}>
          <Suspense fallback={<QuietFallback />}>
            <PageSlot page={pages[route]} />
            <PageLoaded />
          </Suspense>
        </RouteErrorBoundary>
      </main>
      <Footer />
    </div>
  )
}
