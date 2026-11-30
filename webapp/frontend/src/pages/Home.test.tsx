import { render, screen } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import Home from './Home'

afterEach(() => vi.unstubAllGlobals())

describe('Home', () => {
  it('shows the copy and links, and stays quiet when the curated data fails to load', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const { container } = render(<Home />)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Detect and segment life in the deep sea.')
    expect(screen.getByText(/Twenty classes, from squat lobsters to comb jellies\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start' })).toHaveAttribute('href', '#predict')
    expect(screen.getByRole('link', { name: 'Read the abstract' })).toHaveAttribute('href', '#about')
    expect(screen.getByText('Pick or upload a photo')).toBeInTheDocument()
    expect(screen.getByText('One pass, two tasks')).toBeInTheDocument()
    expect(screen.getByText('Show boxes, masks, both, or side by side.')).toBeInTheDocument()

    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    const demo = container.querySelector('.demo')
    expect(demo).not.toBeNull()
    expect(demo?.textContent).toBe('')
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
