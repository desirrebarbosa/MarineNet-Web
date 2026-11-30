import { render, screen } from '@testing-library/react'
import { Header } from './Header'

describe('Header', () => {
  it('marks only the current page link with aria-current="page"', () => {
    render(<Header route="predict" />)
    expect(screen.getByRole('link', { name: 'Predict' })).toHaveAttribute('aria-current', 'page')
    for (const name of ['Home', 'Performance', 'About']) {
      expect(screen.getByRole('link', { name })).not.toHaveAttribute('aria-current')
    }
  })

  it('links to the four hash routes', () => {
    render(<Header route="home" />)
    expect(screen.getByRole('link', { name: 'About' })).toHaveAttribute('href', '#about')
    expect(screen.getByRole('link', { name: 'MarineNet home' })).toHaveAttribute('href', '#home')
  })
})
