import { lazy } from 'react'
import type { ComponentType, LazyExoticComponent } from 'react'

export interface RetryablePage {
  /** The lazy component for the current attempt. */
  get: () => LazyExoticComponent<ComponentType>
  /** Drops the cached component, including a rejected import, so the next `get` tries again. */
  reset: () => void
}

/**
 * React.lazy keeps a rejected import forever. This wraps the factory so a failed
 * attempt can be thrown away and the import tried again.
 */
export function lazyWithRetry(factory: () => Promise<{ default: ComponentType }>): RetryablePage {
  let current: LazyExoticComponent<ComponentType> | null = null
  return {
    get: () => (current ??= lazy(factory)),
    reset: () => {
      current = null
    },
  }
}
