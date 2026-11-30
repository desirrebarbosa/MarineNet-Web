import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import { App } from '../App'
import type { Pages } from '../App'
import { lazyWithRetry } from '../lib/lazyWithRetry'

const CHUNK_MESSAGE = 'Failed to fetch dynamically imported module: http://localhost/assets/Home-abc123.js'
const LAZY = { timeout: 10000 }

function go(hash: string) {
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

const Named = (text: string): ComponentType => () => <h1>{text}</h1>

function pagesWith(overrides: Partial<Record<keyof Pages, () => Promise<{ default: ComponentType }>>>): Pages {
  const ok = (name: string) => () => Promise.resolve({ default: Named(name) })
  return {
    home: lazyWithRetry(overrides.home ?? ok('Home page')),
    predict: lazyWithRetry(overrides.predict ?? ok('Predict page')),
    performance: lazyWithRetry(overrides.performance ?? ok('Performance page')),
    about: lazyWithRetry(overrides.about ?? ok('About page')),
  }
}

describe('route load errors', () => {
  beforeAll(() => {
    window.scrollTo = () => {}
  })
  beforeEach(() => {
    sessionStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the fallback and keeps the header usable when a page fails to load', async () => {
    window.location.hash = '#about'
    const pages = pagesWith({ about: () => Promise.reject(new Error('boom')) })
    render(<App pages={pages} reload={() => {}} />)

    const heading = await screen.findByRole('heading', { name: "This page didn't load" }, LAZY)
    expect(screen.getByText('Check your connection, then try again.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload the site' })).toBeInTheDocument()
    expect(heading).toHaveFocus()
    expect(screen.getByRole('link', { name: 'Predict' })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
  })

  it('renders another page after a failed one when a nav link is used', async () => {
    window.location.hash = '#about'
    const pages = pagesWith({ about: () => Promise.reject(new Error('boom')) })
    render(<App pages={pages} reload={() => {}} />)
    await screen.findByRole('heading', { name: "This page didn't load" }, LAZY)

    fireEvent.click(screen.getByRole('link', { name: 'Predict' }))
    go('#predict')
    expect(await screen.findByRole('heading', { name: 'Predict page' }, LAZY)).toBeInTheDocument()
    expect(screen.queryByText("This page didn't load")).not.toBeInTheDocument()
  })

  it('Try again re-imports the page and succeeds when the second attempt resolves', async () => {
    window.location.hash = '#about'
    const factory = vi
      .fn<() => Promise<{ default: ComponentType }>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ default: Named('About page') })
    render(<App pages={pagesWith({ about: factory })} reload={() => {}} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }, LAZY))
    expect(await screen.findByRole('heading', { name: 'About page' }, LAZY)).toBeInTheDocument()
    expect(factory).toHaveBeenCalledTimes(2)
  })

  it('Reload the site calls reload', async () => {
    window.location.hash = '#about'
    const reload = vi.fn()
    render(<App pages={pagesWith({ about: () => Promise.reject(new Error('boom')) })} reload={reload} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reload the site' }, LAZY))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads automatically once for a chunk load failure, then not again', async () => {
    window.location.hash = '#about'
    const reload = vi.fn()
    const failing = () => Promise.reject(new TypeError(CHUNK_MESSAGE))

    const first = render(<App pages={pagesWith({ about: failing })} reload={reload} />)
    await screen.findByRole('heading', { name: "This page didn't load" }, LAZY)
    expect(reload).toHaveBeenCalledTimes(1)
    first.unmount()

    // Simulates the page after the reload: the flag is still set, so it must not reload again.
    render(<App pages={pagesWith({ about: failing })} reload={reload} />)
    await screen.findByRole('heading', { name: "This page didn't load" }, LAZY)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload automatically for other errors, or when storage throws', async () => {
    window.location.hash = '#about'
    const reload = vi.fn()
    const first = render(<App pages={pagesWith({ about: () => Promise.reject(new Error('boom')) })} reload={reload} />)
    await screen.findByRole('heading', { name: "This page didn't load" }, LAZY)
    first.unmount()

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    render(<App pages={pagesWith({ about: () => Promise.reject(new TypeError(CHUNK_MESSAGE)) })} reload={reload} />)
    await screen.findByRole('heading', { name: "This page didn't load" }, LAZY)
    expect(reload).not.toHaveBeenCalled()
  })

  it('clears the reload flag after a page renders', async () => {
    window.location.hash = '#home'
    sessionStorage.setItem('marinenet:chunk-reload', '1')
    render(<App pages={pagesWith({})} reload={() => {}} />)
    await screen.findByRole('heading', { name: 'Home page' }, LAZY)
    expect(sessionStorage.getItem('marinenet:chunk-reload')).toBeNull()
  })
})
