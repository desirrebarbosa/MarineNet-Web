// Small, self-contained drawing code for the Home demo figure. Spec 05 owns the full renderer.
import { BACKGROUND, CLASSES, CLASS_COLORS } from './classes'
import { curatedUrl, type CuratedImage } from './curated'

export const SCAN_MS = 1150 // one sweep of the scan line
export const REVEAL_MS = 850 // results sweep in behind the line
export const CYCLE_MS = 2800 // time each view is shown while cycling

export type DemoView = 'combined' | 'det' | 'seg'
export const DEMO_VIEWS: readonly DemoView[] = ['combined', 'det', 'seg']

export const VIEW_LABELS: Record<DemoView, string> = { combined: 'Both', det: 'Boxes', seg: 'Masks' }
export const VIEW_DESCRIPTIONS: Record<DemoView, string> = {
  combined: 'boxes and masks',
  det: 'detection boxes',
  seg: 'segmentation masks',
}

export interface DemoBox {
  /** 0-based class index */
  label: number
  /** [x0, y0, x1, y1] in original image pixels */
  box: [number, number, number, number]
}

export interface DemoScene {
  id: string
  image: CanvasImageSource
  width: number
  height: number
  /** width * height class indices, BACKGROUND (255) where nothing is labelled */
  classMap: Uint8Array
  boxes: DemoBox[]
}

export interface DrawOptions {
  masks: boolean
  boxes: boolean
  /** mask opacity, 0..1 */
  alpha: number
  /** dim the photo under the masks */
  dimImage?: boolean
  phase?: 'loading' | 'reveal' | 'done'
  /** scan position for 'loading', 0..1 */
  scan?: number
  /** reveal progress for 'reveal', 0..1 */
  reveal?: number
}

const CLASS_RGB: [number, number, number][] = CLASS_COLORS.map((hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
])

export const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v))
export const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3)

/** The options each view is drawn with. */
export function viewOptions(view: DemoView): DrawOptions {
  return {
    masks: view !== 'det',
    boxes: view !== 'seg',
    alpha: view === 'seg' ? 0.6 : 0.42,
    dimImage: view === 'seg',
  }
}

/** The view after `view` in the Both, Boxes, Masks cycle. */
export function nextView(view: DemoView): DemoView {
  return DEMO_VIEWS[(DEMO_VIEWS.indexOf(view) + 1) % DEMO_VIEWS.length]
}

/** The accessible name of the canvas for one view. */
export function viewLabel(id: string, view: DemoView): string {
  return `Sample ${id} showing ${VIEW_DESCRIPTIONS[view]}`
}

/** Class map from decoded PNG pixels: the red channel of each RGBA pixel. */
export function decodeClassMap(img: { data: ArrayLike<number>; width: number; height: number }): Uint8Array {
  const n = img.width * img.height
  const map = new Uint8Array(n)
  for (let i = 0; i < n; i++) map[i] = img.data[i * 4]
  return map
}

/**
 * How far a box has been traced while the reveal line passes (0..1).
 * `edgeY` is the line position in the same units as the box; the trace starts when the line reaches the top edge.
 */
export function boxTraceFraction(edgeY: number, y0: number, y1: number): number {
  return clamp((edgeY - y0) / Math.max(60, (y1 - y0) * 0.9))
}

/** Position of the reveal line (canvas pixels from the top) for reveal progress 0..1. */
export function revealEdge(progress: number, height: number): number {
  return easeOut(clamp(progress)) * height
}

/** Corner points of a box outline traced clockwise from the top-left, p in 0..1 of the perimeter. */
export function tracePoints(x0: number, y0: number, x1: number, y1: number, p: number): [number, number][] {
  const w = x1 - x0
  const h = y1 - y0
  let left = 2 * (w + h) * clamp(p)
  const pts: [number, number][] = [[x0, y0]]
  let cx = x0
  let cy = y0
  const sides: [number, number, number][] = [
    [x1, y0, w],
    [x1, y1, h],
    [x0, y1, w],
    [x0, y0, h],
  ]
  for (const [tx, ty, len] of sides) {
    if (left <= 0) break
    const f = len > 0 ? Math.min(1, left / len) : 1
    cx = cx + (tx - cx) * f
    cy = cy + (ty - cy) * f
    pts.push([cx, cy])
    left -= len
    cx = tx
    cy = ty
    if (f < 1) break
  }
  return pts
}

/** RGBA pixels for the masks: class colour at `alpha`, slightly stronger on region edges. */
export function maskPixels(map: Uint8Array, w: number, h: number, alpha: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(w * h * 4)
  const a = Math.round(alpha * 255)
  const edge = Math.min(255, Math.round((alpha * 0.5 + 0.5) * 255))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const v = map[i]
      if (v === BACKGROUND || v >= CLASS_RGB.length) continue
      const isEdge =
        (x > 0 && map[i - 1] !== v) ||
        (x < w - 1 && map[i + 1] !== v) ||
        (y > 0 && map[i - w] !== v) ||
        (y < h - 1 && map[i + w] !== v)
      const [r, g, b] = CLASS_RGB[v]
      const o = i * 4
      out[o] = r
      out[o + 1] = g
      out[o + 2] = b
      out[o + 3] = isEdge ? edge : a
    }
  }
  return out
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Could not load ${src}`))
    img.src = src
  })
}

function newCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

/** Load the photo and decode its GT class map (drawn to an offscreen canvas, red channel read). */
export async function loadDemoScene(entry: CuratedImage): Promise<DemoScene> {
  const [image, mapImage] = await Promise.all([
    loadImage(curatedUrl(entry.file)),
    loadImage(curatedUrl(entry.gt_map)),
  ])
  const { width, height } = entry
  const ctx = newCanvas(width, height).getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is not available')
  ctx.drawImage(mapImage, 0, 0, width, height)
  return {
    id: entry.id,
    image,
    width,
    height,
    classMap: decodeClassMap(ctx.getImageData(0, 0, width, height)),
    boxes: entry.gt_boxes,
  }
}

const maskCache = new WeakMap<DemoScene, Map<number, HTMLCanvasElement>>()

function maskCanvas(scene: DemoScene, alpha: number): HTMLCanvasElement | null {
  let byAlpha = maskCache.get(scene)
  if (!byAlpha) {
    byAlpha = new Map()
    maskCache.set(scene, byAlpha)
  }
  const cached = byAlpha.get(alpha)
  if (cached) return cached
  const c = newCanvas(scene.width, scene.height)
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.putImageData(new ImageData(maskPixels(scene.classMap, scene.width, scene.height, alpha), scene.width, scene.height), 0, 0)
  byAlpha.set(alpha, c)
  return c
}

function scanBand(ctx: CanvasRenderingContext2D, W: number, H: number, y: number, strength: number): void {
  const tail = H * 0.22
  const g = ctx.createLinearGradient(0, y - tail, 0, y)
  g.addColorStop(0, 'rgba(69,216,229,0)')
  g.addColorStop(1, `rgba(69,216,229,${0.28 * strength})`)
  ctx.fillStyle = g
  ctx.fillRect(0, y - tail, W, tail)
  ctx.fillStyle = `rgba(160,245,252,${0.95 * strength})`
  ctx.shadowColor = 'rgba(69,216,229,.9)'
  ctx.shadowBlur = 18
  ctx.fillRect(0, y - 1.5, W, 3)
  ctx.shadowBlur = 0
}

function strokeTrace(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, p: number): void {
  const pts = tracePoints(x0, y0, x1, y1, p)
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.stroke()
}

/** Canvas pixels per image pixel: 2x for sharpness, capped so a large photo stays under 1440px wide. */
export function demoScale(width: number): number {
  return Math.min(2, 1440 / width)
}

/** Draw one frame of the demo: photo, masks, boxes with labels, scan band and reveal. */
export function drawDemo(canvas: HTMLCanvasElement, scene: DemoScene, o: DrawOptions): void {
  const S = demoScale(scene.width)
  const W = Math.round(scene.width * S)
  const H = Math.round(scene.height * S)
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W
    canvas.height = H
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const phase = o.phase ?? 'done'
  ctx.clearRect(0, 0, W, H)
  ctx.drawImage(scene.image, 0, 0, W, H)

  if (phase === 'loading') {
    ctx.fillStyle = 'rgba(7,26,42,.42)'
    ctx.fillRect(0, 0, W, H)
    scanBand(ctx, W, H, easeOut(o.scan ?? 0) * H, 1)
    return
  }

  const reveal = o.reveal ?? 1
  const edgeY = phase === 'reveal' ? revealEdge(reveal, H) : H
  if (phase === 'reveal') {
    ctx.fillStyle = 'rgba(7,26,42,.42)'
    ctx.fillRect(0, edgeY, W, H - edgeY)
  }

  if (o.masks) {
    const masks = maskCanvas(scene, o.alpha)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, W, edgeY)
    ctx.clip()
    if (o.dimImage) {
      ctx.fillStyle = 'rgba(7,26,42,.35)'
      ctx.fillRect(0, 0, W, H)
    }
    if (masks) {
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(masks, 0, 0, W, H)
    }
    ctx.restore()
  }

  if (o.boxes) {
    const fs = Math.max(20, Math.round(W / 40))
    ctx.font = `600 ${fs}px "Atkinson Hyperlegible Next", system-ui, sans-serif`
    ctx.textBaseline = 'top'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const b of scene.boxes) {
      const [x0, y0, x1, y1] = b.box.map((v) => v * S)
      const p = phase === 'reveal' ? boxTraceFraction(edgeY, y0, y1) : 1
      if (p <= 0) continue
      ctx.lineWidth = 3.5
      ctx.strokeStyle = CLASS_COLORS[b.label]
      ctx.shadowColor = 'rgba(0,0,0,.45)'
      ctx.shadowBlur = 6
      ctx.shadowOffsetY = 1
      if (p < 1) strokeTrace(ctx, x0, y0, x1, y1, easeOut(p))
      else ctx.strokeRect(x0, y0, x1 - x0, y1 - y0)
      ctx.shadowBlur = 0
      ctx.shadowOffsetY = 0
      const labelAlpha = clamp((p - 0.55) / 0.45)
      if (labelAlpha > 0) {
        const text = CLASSES[b.label]
        const tw = ctx.measureText(text).width + 14
        const th = fs + 10
        let ty = y0 - th
        if (ty < 0) ty = y0
        const tx = Math.max(0, Math.min(x0, W - tw))
        ctx.globalAlpha = labelAlpha
        ctx.fillStyle = CLASS_COLORS[b.label]
        ctx.beginPath()
        if (ctx.roundRect) ctx.roundRect(tx, ty, tw, th, 5)
        else ctx.rect(tx, ty, tw, th)
        ctx.fill()
        ctx.fillStyle = '#071A2A'
        ctx.fillText(text, tx + 7, ty + 5)
        ctx.globalAlpha = 1
      }
    }
  }

  if (phase === 'reveal') scanBand(ctx, W, H, edgeY, 1 - reveal * 0.6)
}
