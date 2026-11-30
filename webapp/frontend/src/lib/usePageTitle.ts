import { useEffect } from 'react'

/** Sets the tab title: "<Page> · MarineNet", or just "MarineNet" when no page name is given. */
export function usePageTitle(page?: string): void {
  useEffect(() => {
    document.title = page ? `${page} · MarineNet` : 'MarineNet'
  }, [page])
}
