import { useEffect } from 'react'

export function usePageTitle(page?: string): void {
  useEffect(() => {
    document.title = page ? `${page} · MarineNet` : 'MarineNet'
  }, [page])
}
