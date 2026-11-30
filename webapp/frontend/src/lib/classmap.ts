// Class maps: one byte per pixel, 0..19 = class, anything else (255 = BACKGROUND) = no organism.
import { CLASSES, CLASS_COLORS } from './classes'

const NUM_CLASSES = CLASSES.length

/** Red channel of RGBA pixel data, one byte per pixel. */
export function classMapFromRGBA(data: ArrayLike<number>, w: number, h: number): Uint8Array {
  const map = new Uint8Array(w * h)
  for (let i = 0; i < map.length; i++) map[i] = data[i * 4]
  return map
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode the class map image.'))
    img.src = src
  })
}

/** Raw base64 of a PNG always starts with this; the API sends it without a data: prefix. */
const PNG_BASE64_MAGIC = 'iVBORw0KGgo'

/**
 * Decode a class-map PNG into a Uint8Array of w*h class values. Draws the image at w x h with smoothing
 * off and reads the red channel. Accepts a data URL, raw base64, a URL, a Blob or a loaded image.
 */
export async function decodeClassMap(
  png: string | Blob | HTMLImageElement,
  w: number,
  h: number,
): Promise<Uint8Array> {
  let img: HTMLImageElement
  let revoke: string | undefined
  if (typeof png === 'string') {
    img = await loadImage(png.startsWith(PNG_BASE64_MAGIC) ? `data:image/png;base64,${png}` : png)
  } else if (png instanceof Blob) {
    revoke = URL.createObjectURL(png)
    img = await loadImage(revoke)
  } else {
    img = png
  }
  try {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Canvas is not available.')
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(img, 0, 0, w, h)
    return classMapFromRGBA(ctx.getImageData(0, 0, w, h).data, w, h)
  } finally {
    if (revoke) URL.revokeObjectURL(revoke)
  }
}

export interface Share {
  label: number
  percent: number
}

/** Share of all pixels per class (background excluded), largest first. Classes with no pixels are left out. */
export function pixelShares(map: Uint8Array): Share[] {
  const counts = new Array<number>(NUM_CLASSES).fill(0)
  for (let i = 0; i < map.length; i++) {
    const v = map[i]
    if (v < NUM_CLASSES) counts[v]++
  }
  return counts
    .map((n, label) => ({ label, percent: map.length ? (100 * n) / map.length : 0 }))
    .filter((s) => s.percent > 0)
    .sort((a, b) => b.percent - a.percent)
}

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
}
const RGB = CLASS_COLORS.map(hexToRgb)

/**
 * RGBA pixels of the mask: class color at `alpha`, edge pixels (a 4-neighbour that differs) at
 * alpha * 0.5 + 0.5, background transparent. With `only`, other classes are transparent too.
 */
export function maskPixels(
  map: Uint8Array,
  w: number,
  h: number,
  alpha: number,
  only?: number | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4)
  const a = Math.round(alpha * 255)
  const edge = Math.min(255, Math.round((alpha * 0.5 + 0.5) * 255))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const v = map[i]
      if (v >= NUM_CLASSES || (only != null && v !== only)) continue
      const isEdge =
        (x > 0 && map[i - 1] !== v) ||
        (x < w - 1 && map[i + 1] !== v) ||
        (y > 0 && map[i - w] !== v) ||
        (y < h - 1 && map[i + w] !== v)
      const [r, g, b] = RGB[v]
      const o = i * 4
      out[o] = r
      out[o + 1] = g
      out[o + 2] = b
      out[o + 3] = isEdge ? edge : a
    }
  }
  return out
}

const CACHE_MAX = 40
const layerCache = new Map<string, HTMLCanvasElement>()
const mapIds = new WeakMap<Uint8Array, number>()
let nextMapId = 1

function mapId(map: Uint8Array): number {
  let id = mapIds.get(map)
  if (id === undefined) {
    id = nextMapId++
    mapIds.set(map, id)
  }
  return id
}

/** Drop every cached mask layer (tests). */
export function clearMaskCache(): void {
  layerCache.clear()
}

/**
 * A canvas holding the colored mask, w x h, ready to be drawn scaled. Cached by (map identity, alpha,
 * only) in a small LRU. Do not draw into the returned canvas.
 */
export function maskLayer(
  map: Uint8Array,
  w: number,
  h: number,
  alpha: number,
  only?: number | null,
): HTMLCanvasElement {
  const key = `${mapId(map)}|${w}x${h}|${Math.round(alpha * 255)}|${only ?? ''}`
  const hit = layerCache.get(key)
  if (hit) {
    layerCache.delete(key)
    layerCache.set(key, hit)
    return hit
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const image = ctx.createImageData(w, h)
    image.data.set(maskPixels(map, w, h, alpha, only))
    ctx.putImageData(image, 0, 0)
  }
  layerCache.set(key, canvas)
  if (layerCache.size > CACHE_MAX) {
    const oldest = layerCache.keys().next().value
    if (oldest !== undefined) layerCache.delete(oldest)
  }
  return canvas
}

