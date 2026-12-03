import {
  REVEAL_MS,
  SCAN_MS,
  atSweepBoundary,
  boxProgress,
  classAt,
  drawScene,
  easeOut,
  maskAlpha,
  perimeter,
  perimeterTrace,
  visibleBoxes,
} from './render'
import type { RenderBox, Scene } from './render'

describe('easeOut', () => {
  it('runs 0 to 1 and is fastest at the start', () => {
    expect(easeOut(0)).toBe(0)
    expect(easeOut(1)).toBe(1)
    expect(easeOut(0.5)).toBeCloseTo(0.875)
    expect(easeOut(2)).toBe(1)
  })
})

describe('perimeterTrace', () => {
  it('starts at the top-left corner and goes clockwise', () => {
    const pts = perimeterTrace(10, 20, 110, 70, 0.1)
    expect(pts).toEqual([
      [10, 20],
      [40, 20],
    ])
  })

  it('turns corners at the right fractions', () => {
    expect(perimeter(0, 0, 100, 50)).toBe(300)
    expect(perimeterTrace(0, 0, 100, 50, 1 / 3)).toEqual([
      [0, 0],
      [100, 0],
    ])
    const afterRight = perimeterTrace(0, 0, 100, 50, 0.5)
    expect(afterRight).toEqual([
      [0, 0],
      [100, 0],
      [100, 50],
    ])
    const bottom = perimeterTrace(0, 0, 100, 50, 0.6)
    expect(bottom[bottom.length - 1][0]).toBeCloseTo(70)
    expect(bottom[bottom.length - 1][1]).toBe(50)
  })

  it('closes the outline at p = 1', () => {
    const pts = perimeterTrace(0, 0, 100, 50, 1)
    expect(pts).toEqual([
      [0, 0],
      [100, 0],
      [100, 50],
      [0, 50],
      [0, 0],
    ])
  })

  it('is just the corner at p = 0', () => {
    expect(perimeterTrace(5, 5, 20, 20, 0)).toEqual([[5, 5]])
  })
})

describe('boxProgress', () => {
  it('is 0 above the box and grows as the edge passes', () => {
    expect(boxProgress(50, 100, 300)).toBe(0)
    expect(boxProgress(100, 100, 300)).toBe(0)
    expect(boxProgress(190, 100, 300)).toBeCloseTo(0.5)
    expect(boxProgress(280, 100, 300)).toBe(1)
    expect(boxProgress(900, 100, 300)).toBe(1)
  })

  it('uses a minimum span of 60 px for small boxes', () => {
    expect(boxProgress(130, 100, 110)).toBeCloseTo(0.5)
  })
})

describe('sweep timing', () => {
  it('starts the reveal only in the last 10% of a sweep or just after it wraps', () => {
    expect(atSweepBoundary(SCAN_MS * 0.5)).toBe(false)
    expect(atSweepBoundary(SCAN_MS * 0.89)).toBe(false)
    expect(atSweepBoundary(SCAN_MS * 0.95)).toBe(true)
    expect(atSweepBoundary(SCAN_MS + 10)).toBe(true)
    expect(atSweepBoundary(SCAN_MS * 2 + 200)).toBe(false)
  })

  it('has the specified durations', () => {
    expect(SCAN_MS).toBe(1150)
    expect(REVEAL_MS).toBe(850)
  })
})

describe('maskAlpha', () => {
  it('adds 0.2 in Segmentation mode, capped at 1', () => {
    expect(maskAlpha('combined', 0.45)).toBe(0.45)
    expect(maskAlpha('det', 0.45)).toBe(0.45)
    expect(maskAlpha('seg', 0.45)).toBeCloseTo(0.65)
    expect(maskAlpha('seg', 0.95)).toBe(1)
  })
})

const boxes: RenderBox[] = [
  { label: 5, box: [0, 0, 10, 10], score: 0.9 },
  { label: 5, box: [0, 0, 10, 10], score: 0.5 },
  { label: 1, box: [0, 0, 10, 10], score: 0.3 },
  { label: 1, box: [0, 0, 10, 10], score: 0.05 },
]

describe('visibleBoxes', () => {
  it('keeps detections with score >= threshold', () => {
    expect(visibleBoxes(boxes, { threshold: 0.5 }).map((v) => v.index)).toEqual([0, 1])
    expect(visibleBoxes(boxes, { threshold: 0.05 }).map((v) => v.index)).toEqual([0, 1, 2, 3])
    expect(visibleBoxes(boxes, { threshold: 0.95 })).toEqual([])
  })

  it('ignores the threshold for ground-truth boxes (score null)', () => {
    const gt: RenderBox[] = [{ label: 2, box: [0, 0, 5, 5], score: null }]
    expect(visibleBoxes(gt, { threshold: 0.95 })).toHaveLength(1)
  })

  it('keeps only the isolated class', () => {
    expect(visibleBoxes(boxes, { threshold: 0.05, only: 1 }).map((v) => v.index)).toEqual([2, 3])
    expect(visibleBoxes(boxes, { threshold: 0.5, only: 1 })).toEqual([])
  })

  it('keeps the hovered box even below the threshold', () => {
    expect(visibleBoxes(boxes, { threshold: 0.5, hot: 2 }).map((v) => v.index)).toEqual([0, 1, 2])
  })
})

function fakeContext() {
  const calls: { fn: string; args: unknown[] }[] = []
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(target, prop: string) {
      if (prop in target) return target[prop]
      if (prop === 'measureText') return () => ({ width: 40 })
      if (prop === 'createLinearGradient') return () => ({ addColorStop() {} })
      return (...args: unknown[]) => {
        calls.push({ fn: prop, args })
      }
    },
    set(target, prop: string, value) {
      target[prop] = value
      return true
    },
  }
  return { ctx: new Proxy({} as Record<string, unknown>, handler) as unknown as CanvasRenderingContext2D, calls }
}

function sceneWith(boxList: RenderBox[]): Scene {
  return { image: null, width: 100, height: 80, map: null, boxes: boxList }
}

describe('classAt', () => {
  const map = new Uint8Array(10 * 10).fill(255)
  map[2 * 10 + 2] = 10
  const scene: Scene = {
    image: null,
    width: 10,
    height: 10,
    map,
    boxes: [
      { label: 5, box: [0, 0, 9, 9], score: 0.9 },
      { label: 2, box: [5, 5, 8, 8], score: 0.8 },
      { label: 6, box: [0, 6, 3, 9], score: 0.1 },
    ],
  }
  const opts = { view: 'combined' as const, threshold: 0.5 }

  it('prefers the mask pixel, then the smallest visible box', () => {
    expect(classAt(scene, 2.5, 2.5, opts)).toBe(10)
    expect(classAt(scene, 6, 6, opts)).toBe(2)
    expect(classAt(scene, 1, 1, opts)).toBe(5)
  })

  it('ignores boxes under the threshold and things the view hides', () => {
    expect(classAt(scene, 1, 7, opts)).toBe(5)
    expect(classAt(scene, 2.5, 2.5, { ...opts, view: 'det' })).toBe(5)
    expect(classAt(scene, 6, 6, { ...opts, view: 'seg' })).toBeNull()
  })

  it('only hits the isolated class, and nothing outside the image', () => {
    expect(classAt(scene, 2.5, 2.5, { ...opts, only: 5 })).toBe(5)
    expect(classAt(scene, 6, 6, { ...opts, only: 10 })).toBeNull()
    expect(classAt(scene, -1, 4, opts)).toBeNull()
    expect(classAt(scene, 10, 4, opts)).toBeNull()
  })
})

describe('drawScene', () => {
  function run(view: 'combined' | 'det' | 'seg', opts: { threshold: number; only?: number | null }) {
    const { ctx, calls } = fakeContext()
    const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement
    drawScene(canvas, sceneWith(boxes), { view, opacity: 0.45, ...opts })
    return { canvas, calls }
  }

  it('sizes the canvas to 2x the image', () => {
    const { canvas } = run('det', { threshold: 0.5 })
    expect(canvas.width).toBe(200)
    expect(canvas.height).toBe(160)
  })

  it('draws one outline per box that passes the threshold', () => {
    expect(run('det', { threshold: 0.5 }).calls.filter((c) => c.fn === 'strokeRect')).toHaveLength(2)
    expect(run('combined', { threshold: 0.05 }).calls.filter((c) => c.fn === 'strokeRect')).toHaveLength(4)
  })

  it('draws no boxes in Segmentation mode and only the isolated class when `only` is set', () => {
    expect(run('seg', { threshold: 0.05 }).calls.filter((c) => c.fn === 'strokeRect')).toHaveLength(0)
    expect(run('det', { threshold: 0.05, only: 1 }).calls.filter((c) => c.fn === 'strokeRect')).toHaveLength(2)
  })

  it('draws only the dimmed photo and the scan band while loading', () => {
    const { ctx, calls } = fakeContext()
    const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement
    drawScene(canvas, sceneWith(boxes), { view: 'combined', opacity: 0.45, threshold: 0.05, phase: 'loading', scan: 0.5 })
    expect(calls.filter((c) => c.fn === 'strokeRect' || c.fn === 'stroke')).toHaveLength(0)
    expect(calls.some((c) => c.fn === 'fillRect')).toBe(true)
  })
})
