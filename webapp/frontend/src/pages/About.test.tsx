import { render, screen } from '@testing-library/react'
import About, { AbstractSection } from './About'

describe('About', () => {
  it('renders the page heading and the abstract section', () => {
    render(<About />)
    expect(screen.getByRole('heading', { level: 1, name: 'About' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: /Abstract/ })).toBeInTheDocument()
    expect(document.title).toBe('About · MarineNet')
  })

  it('shows the pill only while the abstract is a placeholder', () => {
    const { rerender } = render(<AbstractSection abstract={{ isPlaceholder: true, paragraphs: ['One.'] }} />)
    expect(screen.getByText('replace with manuscript text')).toBeInTheDocument()

    rerender(<AbstractSection abstract={{ isPlaceholder: false, paragraphs: ['One.'] }} />)
    expect(screen.queryByText('replace with manuscript text')).not.toBeInTheDocument()
  })

  it('renders each paragraph as its own <p>', () => {
    const { container } = render(
      <AbstractSection abstract={{ isPlaceholder: false, paragraphs: ['First.', 'Second.', 'Third.'] }} />,
    )
    const ps = container.querySelectorAll('p.abstract')
    expect(ps).toHaveLength(3)
    expect(Array.from(ps).map((p) => p.textContent)).toEqual(['First.', 'Second.', 'Third.'])
  })
})
