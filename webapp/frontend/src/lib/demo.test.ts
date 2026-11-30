import { BACKGROUND, CLASS_COLORS } from './classes'
import {
  boxTraceFraction,
  decodeClassMap,
  demoScale,
  maskPixels,
  nextView,
  revealEdge,
  tracePoints,
  viewLabel,
  viewOptions,
} from './demo'

describe('decodeClassMap', () => {
  it('reads the red channel of each RGBA pixel', () => {
    const data = new Uint8ClampedArray([0, 9, 9, 255, 5, 9, 9, 255, 255, 9, 9, 255, 19, 9, 9, 255])
    const map = decodeClassMap({ data, width: 2, height: 2 })
    expect([...map]).toEqual([0, 5, BACKGROUND, 19])
  })
})

describe('boxTraceFraction', () => {
  it('is 0 before the line reaches the box and 1 once it has passed', () => {
    expect(boxTraceFraction(50, 100, 200)).toBe(0)
    expect(boxTraceFraction(100, 100, 200)).toBe(0)
    expect(boxTraceFraction(400, 100, 200)).toBe(1)
  })

  it('grows with the line, over 90% of the box height (at least 60px)', () => {
    expect(boxTraceFraction(145, 100, 200)).toBeCloseTo(0.5)
    expect(boxTraceFraction(130, 100, 110)).toBeCloseTo(0.5) // short box uses the 60px floor
  })
})

describe('revealEdge', () => {
  it('sweeps from the top to the bottom, easing out', () => {
    expect(revealEdge(0, 500)).toBe(0)
    expect(revealEdge(1, 500)).toBe(500)
    expect(revealEdge(0.5, 500)).toBeGreaterThan(250)
    expect(revealEdge(2, 500)).toBe(500)
  })
})

describe('tracePoints', () => {
  it('starts at the top-left and covers the right fraction of the perimeter', () => {
    expect(tracePoints(0, 0, 10, 20, 0)).toEqual([[0, 0]])
    // perimeter 60, p = 1/6 -> 10px along the top edge
    expect(tracePoints(0, 0, 10, 20, 1 / 6)).toEqual([
      [0, 0],
      [10, 0],
    ])
    // p = 0.5 -> 30px: across the top (10) and down the right side (20)
    const half = tracePoints(0, 0, 10, 20, 0.5)
    expect(half[half.length - 1][0]).toBeCloseTo(10)
    expect(half[half.length - 1][1]).toBeCloseTo(20)
  })

  it('closes the outline at p = 1', () => {
    expect(tracePoints(2, 3, 12, 23, 1)).toEqual([
      [2, 3],
      [12, 3],
      [12, 23],
      [2, 23],
      [2, 3],
    ])
  })
})

describe('maskPixels', () => {
  it('leaves background transparent and colours labelled pixels with the class colour', () => {
    const px = maskPixels(new Uint8Array([BACKGROUND, 1, 1]), 3, 1, 0.4)
    expect(px[3]).toBe(0)
    const hex = CLASS_COLORS[1]
    expect([px[4], px[5], px[6]]).toEqual([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)))
    expect(px[7]).toBeGreaterThanOrEqual(Math.round(0.4 * 255))
  })
})

describe('views', () => {
  it('cycles Both, Boxes, Masks and back', () => {
    expect(nextView('combined')).toBe('det')
    expect(nextView('det')).toBe('seg')
    expect(nextView('seg')).toBe('combined')
  })

  it('uses 42% masks for Both and 60% on a dimmed photo for Masks', () => {
    expect(viewOptions('combined')).toMatchObject({ masks: true, boxes: true, alpha: 0.42, dimImage: false })
    expect(viewOptions('det')).toMatchObject({ masks: false, boxes: true })
    expect(viewOptions('seg')).toMatchObject({ masks: true, boxes: false, alpha: 0.6, dimImage: true })
  })

  it('names each view for assistive tech', () => {
    expect(viewLabel('abc', 'det')).toBe('Sample abc showing detection boxes')
  })

  it('caps the canvas scale for wide photos', () => {
    expect(demoScale(480)).toBe(2)
    expect(demoScale(1920)).toBe(0.75)
  })
})
