import { lazy, Suspense, useEffect, useState } from 'react'
import type { ComponentType, LazyExoticComponent } from 'react'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { useHashRoute } from './lib/router'
import type { Route } from './lib/router'

const PAGES: Record<Route, LazyExoticComponent<ComponentType>> = {
  home: lazy(() => import('./pages/Home')),
  predict: lazy(() => import('./pages/Predict/index')),
  performance: lazy(() => import('./pages/Performance')),
  about: lazy(() => import('./pages/About')),
}

/** Renders an empty block for the first 200ms so fast loads do not flash a placeholder. */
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

export function App() {
  const route = useHashRoute()
  const Page = PAGES[route]
  return (
    <div className="app">
      <Header route={route} />
      <main>
        <Suspense fallback={<QuietFallback />}>
          <Page />
        </Suspense>
      </main>
      <Footer />
    </div>
  )
}
