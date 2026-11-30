import { useEffect, useSyncExternalStore } from 'react'

export type Route = 'home' | 'predict' | 'performance' | 'about'

export const ROUTES: readonly Route[] = ['home', 'predict', 'performance', 'about']

export function parseHash(hash: string): Route {
  const name = hash.replace(/^#\/?/, '').toLowerCase()
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'home'
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

const getSnapshot = (): Route => parseHash(window.location.hash)
const getServerSnapshot = (): Route => 'home'

export function useHashRoute(): Route {
  const route = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route])
  return route
}
