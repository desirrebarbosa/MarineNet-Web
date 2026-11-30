import { BACKGROUND } from './classes'
import { classMapFromRGBA, clearMaskCache, maskLayer, maskPixels, pixelShares } from './classmap'

/** Build RGBA bytes like canvas.getImageData would return for a gray class-map PNG. */
function rgbaOf(values: number[]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(values.length * 4)
  values.forEach((v, i) => {
    data[i * 4] = v
    data[i * 4 + 1] = v
    data[i * 4 + 2] = v
    data[i * 4 + 3] = 255
  })
  return data
}

describe('classMapFromRGBA', () => {
  it('reads the red channel of each pixel', () => {
    const map = classMapFromRGBA(rgbaOf([0, 5, 19, BACKGROUND]), 2, 2)
    expect(Array.from(map)).toEqual([0, 5, 19, 255])
  })
})

describe('pixelShares', () => {
  it('returns percent of all pixels per class, largest first, background excluded', () => {
    // 10 pixels: 5 of class 3, 2 of class 1, 3 background
    const map = Uint8Array.from([3, 3, 3, 3, 3, 1, 1, 255, 255, 255])
    const shares = pixelShares(map)
    expect(shares).toEqual([
      { label: 3, percent: 50 },
      { label: 1, percent: 20 },
    ])
  })

  it('is empty when there are no organism pixels', () => {
    expect(pixelShares(Uint8Array.from([255, 255, 255]))).toEqual([])
    expect(pixelShares(new Uint8Array(0))).toEqual([])
  })
})

describe('maskPixels', () => {
  // 3 x 3: a class-5 block in the middle row/col, edge detection against background
  const W = 3
  const H = 3
  const map = Uint8Array.from([255, 255, 255, 255, 5, 255, 255, 255, 255])
  const alphaAt = (px: Uint8ClampedArray, x: number, y: number) => px[(y * W + x) * 4 + 3]

  it('leaves background transparent and colors class pixels', () => {
    const px = maskPixels(map, W, H, 0.4)
    expect(alphaAt(px, 0, 0)).toBe(0)
    expect(alphaAt(px, 1, 1)).toBeGreaterThan(0)
    // class 5 is #7FE3F0
    const o = (1 * W + 1) * 4
    expect([px[o], px[o + 1], px[o + 2]]).toEqual([0x7f, 0xe3, 0xf0])
  })

  it('draws edge pixels (a 4-neighbour differs) at alpha * 0.5 + 0.5', () => {
    const px = maskPixels(map, W, H, 0.4)
    expect(alphaAt(px, 1, 1)).toBe(Math.round(0.7 * 255))
  })

  it('uses the plain alpha for interior pixels', () => {
    const big = new Uint8Array(25).fill(5)
    const px = maskPixels(big, 5, 5, 0.4)
    const at = (x: number, y: number) => px[(y * 5 + x) * 4 + 3]
    expect(at(2, 2)).toBe(Math.round(0.4 * 255))
    // the image border has no neighbour beyond it, so it is not an edge
    expect(at(0, 0)).toBe(Math.round(0.4 * 255))
  })

  it('keeps only the isolated class', () => {
    const two = Uint8Array.from([1, 1, 2, 2])
    const px = maskPixels(two, 2, 2, 0.5, 2)
    expect(px[3]).toBe(0)
    expect(px[2 * 4 + 3]).toBeGreaterThan(0)
  })
})

describe('maskLayer cache', () => {
  function stubCanvas() {
    let made = 0
    const orig = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string, o?: ElementCreationOptions) => {
      if (tag !== 'canvas') return orig(tag, o)
      made++
      return {
        width: 0,
        height: 0,
        getContext: () => ({
          createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: () => {},
        }),
      } as unknown as HTMLCanvasElement
    })
    return () => made
  }

  afterEach(() => {
    vi.restoreAllMocks()
    clearMaskCache()
  })

  it('returns the same canvas for the same map, alpha and class', () => {
    const made = stubCanvas()
    const map = new Uint8Array(4).fill(1)
    const a = maskLayer(map, 2, 2, 0.45)
    const b = maskLayer(map, 2, 2, 0.45)
    expect(b).toBe(a)
    expect(made()).toBe(1)
    expect(maskLayer(map, 2, 2, 0.5)).not.toBe(a)
    expect(maskLayer(map, 2, 2, 0.45, 1)).not.toBe(a)
    expect(maskLayer(new Uint8Array(4).fill(1), 2, 2, 0.45)).not.toBe(a)
  })

  it('keeps about 40 layers, dropping the least recently used', () => {
    stubCanvas()
    const map = new Uint8Array(4).fill(1)
    const first = maskLayer(map, 2, 2, 0)
    for (let i = 1; i <= 40; i++) maskLayer(map, 2, 2, i / 255)
    expect(maskLayer(map, 2, 2, 0)).not.toBe(first) // evicted and rebuilt
  })
})
