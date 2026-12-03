import { act, fireEvent, render, screen } from '@testing-library/react'
import { Splash } from './Splash'

describe('Splash', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('plays once, fades out, then removes itself', () => {
    render(<Splash />)
    const splash = screen.getByTestId('splash')
    expect(splash).toHaveAttribute('aria-hidden', 'true')
    act(() => vi.advanceTimersByTime(3400))
    expect(splash).toHaveClass('leaving')
    act(() => vi.advanceTimersByTime(450))
    expect(screen.queryByTestId('splash')).not.toBeInTheDocument()
  })

  it('can be skipped with a click or a key', () => {
    const { unmount } = render(<Splash />)
    fireEvent.click(screen.getByTestId('splash'))
    expect(screen.getByTestId('splash')).toHaveClass('leaving')
    unmount()
    sessionStorage.clear()
    render(<Splash />)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByTestId('splash')).toHaveClass('leaving')
  })

  it('does not show again in the same browser session', () => {
    const { unmount } = render(<Splash />)
    unmount()
    render(<Splash />)
    expect(screen.queryByTestId('splash')).not.toBeInTheDocument()
  })
})
