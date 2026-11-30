import { render, screen, within } from '@testing-library/react'
import Performance, { MetricCards } from './Performance'
import { ROWS, formatMetric, type DatasetRow } from '../content/metrics'

describe('formatMetric', () => {
  it('renders null as an em dash', () => {
    expect(formatMetric(null, 'map50')).toEqual({ text: '—', na: false })
  })
  it('renders fractions as percentages with one decimal', () => {
    expect(formatMetric(0.6234, 'map50').text).toBe('62.3')
    expect(formatMetric(1, 'miou').text).toBe('100.0')
    expect(formatMetric(0, 'map5095').text).toBe('0.0')
  })
  it('renders n/a by column', () => {
    expect(formatMetric('n/a', 'map50')).toEqual({ text: 'no boxes', na: true })
    expect(formatMetric('n/a', 'map5095').text).toBe('no boxes')
    expect(formatMetric('n/a', 'miou').text).toBe('no masks')
  })
})

describe('MetricCards', () => {
  it('reads from the JODD-Seg row', () => {
    const rows: DatasetRow[] = [
      { ...ROWS[0], map50: 0.6234, miou: 0.7189 },
      { ...ROWS[1], map50: 0.1 },
      { ...ROWS[2], miou: 0.2 },
    ]
    render(<MetricCards rows={rows} />)
    const det = screen.getByText('Detection · JODD-Seg').parentElement!
    const seg = screen.getByText('Segmentation · JODD-Seg').parentElement!
    expect(within(det).getByText('62.3')).toBeInTheDocument()
    expect(within(seg).getByText('71.9')).toBeInTheDocument()
  })
})

describe('Performance page', () => {
  it('shows the heading, placeholder dashes, n/a cells and definitions', () => {
    render(<Performance />)
    expect(screen.getByRole('heading', { level: 1, name: 'Performance' })).toBeInTheDocument()
    expect(screen.getAllByText('—')).toHaveLength(2 + 3 + 2 + 1)
    expect(screen.getAllByText('no boxes')).toHaveLength(2)
    expect(screen.getAllByText('no masks')).toHaveLength(1)
    expect(screen.getByRole('columnheader', { name: 'mAP@0.5:0.95 (%)' })).toBeInTheDocument()
    expect(screen.getByText(/The COCO metric/)).toBeInTheDocument()
    expect(document.title).toBe('Performance · MarineNet')
  })

  it('keeps metric names in their exact casing in the column headers', () => {
    render(<Performance />)
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(['Dataset', 'mAP@0.5 (%)', 'mAP@0.5:0.95 (%)', 'mIoU (%)'])
    for (const h of screen.getAllByRole('columnheader')) {
      expect(h.className).not.toMatch(/upper/i)
    }
  })

  it('uses the shared panel class', () => {
    const { container } = render(<Performance />)
    expect(container.querySelectorAll('.panel').length).toBeGreaterThan(0)
    expect(container.querySelector('.perf-panel')).toBeNull()
  })
})
