import { act, render, screen, waitFor } from '@testing-library/react'
import { App } from './App'

function go(hash: string) {
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

// The lazy page chunks can take a couple of seconds to load under jsdom.
const LAZY = { timeout: 10000 }

describe('App', () => {
  beforeAll(() => {
    window.scrollTo = () => {}
  })

  it('shows the page for the current hash and updates the tab title', async () => {
    window.location.hash = '#predict'
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Predict' }, LAZY)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Predict' })).toHaveAttribute('aria-current', 'page')
    expect(document.title).toBe('Predict · MarineNet')

    go('#about')
    expect(await screen.findByRole('heading', { level: 1, name: 'About' }, LAZY)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page')
    await waitFor(() => expect(document.title).toBe('About · MarineNet'), LAZY)

    go('#home')
    await waitFor(() => expect(document.title).toBe('MarineNet'), LAZY)
  })

  it('falls back to home for an unknown hash', async () => {
    window.location.hash = '#nope'
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1 }, LAZY)).toHaveTextContent('Detect and segment life in the deep sea.')
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  })
})
