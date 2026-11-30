import { lazy } from 'react'
import type { ComponentType, LazyExoticComponent } from 'react'

export interface RetryablePage {
  get: () => LazyExoticComponent<ComponentType>
  reset: () => void
}

export function lazyWithRetry(factory: () => Promise<{ default: ComponentType }>): RetryablePage {
  let current: LazyExoticComponent<ComponentType> | null = null
  return {
    get: () => (current ??= lazy(factory)),
    reset: () => {
      current = null
    },
  }
}
