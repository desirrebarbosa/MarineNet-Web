import { BACKGROUND, CLASSES, CLASS_COLORS } from './classes'
import { maskLayer } from './classmap'

export const SCAN_MS = 1150
export const REVEAL_MS = 850

export type View = 'combined' | 'det' | 'seg'
export type DrawPhase = 'loading' | 'reveal' | 'done'
export type Box = readonly [number, number, number, number]

export interface RenderBox {
  label: number
  box: Box
  score: number | null
}

export interface Scene {
  image: CanvasImageSource | null
  width: number
  height: number
  map: Uint8Array | null
  boxes: readonly RenderBox[]
  names?: readonly string[]
}

export interface DrawOptions {
  view: View
  opacity: number
  threshold: number
  hot?: number | null
  only?: number | null
  phase?: DrawPhase
  scan?: number
  r?: number
  scale?: number
}

export const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v))
export const easeOut = (t: number): number => 1 - Math.pow(1 - clamp(t), 3)

export function maskAlpha(view: View, opacity: number): number {
  return view === 'seg' ? Math.min(1, opacity + 0.2) : opacity
}

export function scanY(scan: number): number {
  return easeOut(scan)
}

export function atSweepBoundary(elapsedMs: number): boolean {
  const into = elapsedMs % SCAN_MS
  return into > SCAN_MS * 0.9 || into < 40
}

export function perimeter(x0: number, y0: number, x1: number, y1: number): number {
  return 2 * (x1 - x0 + (y1 - y0))
}

export function perimeterTrace(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  p: number,
): [number, number][] {
  const w = x1 - x0
  const h = y1 - y0
  const corners: [number, number][] = [
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ]
  const lens = [w, h, w, h]
  const pts: [number, number][] = [[x0, y0]]
  let left = perimeter(x0, y0, x1, y1) * clamp(p)
  let cx = x0
  let cy = y0
  for (let i = 0; i < 4 && left > 0; i++) {
    const [tx, ty] = corners[i]
    const f = lens[i] > 0 ? Math.min(1, left / lens[i]) : 1
    cx += (tx - cx) * f
    cy += (ty - cy) * f
    pts.push([cx, cy])
    if (f < 1) break
    left -= lens[i]
  }
  return pts
}

export function boxProgress(edgeY: number, y0: number, y1: number): number {
  return clamp((edgeY - y0) / Math.max(60, (y1 - y0) * 0.9))
}

export interface VisibleBox {
  box: RenderBox
  index: number
}

export function visibleBoxes(
  boxes: readonly RenderBox[],
  opts: { threshold: number; only?: number | null; hot?: number | null },
): VisibleBox[] {
  const out: VisibleBox[] = []
  boxes.forEach((box, index) => {
    if (opts.only != null && box.label !== opts.only) return
    const passes = box.score === null || box.score >= opts.threshold || opts.hot === index
    if (passes) out.push({ box, index })
  })
  return out
}

export function classAt(
  scene: Scene,
  x: number,
  y: number,
  opts: { view: View; threshold: number; only?: number | null },
): number | null {
  const only = opts.only ?? null
  if (x < 0 || y < 0 || x >= scene.width || y >= scene.height) return null
  if (opts.view !== 'det' && scene.map) {
    const label = scene.map[Math.floor(y) * scene.width + Math.floor(x)]
    if (label !== undefined && label !== BACKGROUND && (only === null || label === only)) return label
  }
  if (opts.view !== 'seg') {
    let best: RenderBox | null = null
    let bestArea = Infinity
    for (const { box } of visibleBoxes(scene.boxes, { threshold: opts.threshold, only })) {
      const [x0, y0, x1, y1] = box.box
      if (x < x0 || x > x1 || y < y0 || y > y1) continue
      const area = (x1 - x0) * (y1 - y0)
      if (area < bestArea) {
        best = box
        bestArea = area
      }
    }
    if (best) return best.label
  }
  return null
}

function scanBand(ctx: CanvasRenderingContext2D, W: number, H: number, y: number, strength: number): void {
  const tail = H * 0.22
  const g = ctx.createLinearGradient(0, y - tail, 0, y)
  g.addColorStop(0, 'rgba(69,216,229,0)')
  g.addColorStop(1, `rgba(69,216,229,${0.28 * strength})`)
  ctx.fillStyle = g
  ctx.fillRect(0, y - tail, W, tail)
  ctx.save()
  ctx.fillStyle = `rgba(160,245,252,${0.95 * strength})`
  ctx.shadowColor = 'rgba(69,216,229,.9)'
  ctx.shadowBlur = 18
  ctx.fillRect(0, y - 1.5, W, 3)
  ctx.restore()
}

function strokeTrace(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, p: number) {
  const pts = perimeterTrace(x0, y0, x1, y1, p)
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
  ctx.stroke()
}

export function drawScene(canvas: HTMLCanvasElement, scene: Scene, opts: DrawOptions): void {
  const S = opts.scale ?? 2
  const W = Math.max(1, Math.round(scene.width * S))
  const H = Math.max(1, Math.round(scene.height * S))
  if (canvas.width !== W) canvas.width = W
  if (canvas.height !== H) canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const phase = opts.phase ?? 'done'
  const names = scene.names ?? CLASSES

  ctx.clearRect(0, 0, W, H)
  if (scene.image) ctx.drawImage(scene.image, 0, 0, W, H)
  else {
    ctx.fillStyle = '#071A2A'
    ctx.fillRect(0, 0, W, H)
  }

  if (phase === 'loading') {
    ctx.fillStyle = 'rgba(7,26,42,.42)'
    ctx.fillRect(0, 0, W, H)
    scanBand(ctx, W, H, scanY(opts.scan ?? 0) * H, 1)
    return
  }

  const reveal = phase === 'reveal'
  const r = clamp(opts.r ?? 0)
  const edgeY = reveal ? easeOut(r) * H : H
  if (reveal) {
    ctx.fillStyle = 'rgba(7,26,42,.42)'
    ctx.fillRect(0, edgeY, W, H - edgeY)
  }

  const only = opts.only ?? null
  const showSeg = opts.view !== 'det'
  const showDet = opts.view !== 'seg'

  if (showSeg && scene.map) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, W, edgeY)
    ctx.clip()
    if (opts.view === 'seg') {
      ctx.fillStyle = 'rgba(7,26,42,.35)'
      ctx.fillRect(0, 0, W, H)
    }
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(maskLayer(scene.map, scene.width, scene.height, maskAlpha(opts.view, opts.opacity), only), 0, 0, W, H)
    ctx.restore()
  }

  if (showDet) {
    const u = S / 2
    const fs = Math.max(20, Math.round(W / 40))
    ctx.font = `600 ${fs}px "Atkinson Hyperlegible Next", system-ui, sans-serif`
    ctx.textBaseline = 'top'
    const hot = opts.hot ?? null
    for (const { box: b, index } of visibleBoxes(scene.boxes, { threshold: opts.threshold, only, hot })) {
      const [x0, y0, x1, y1] = b.box.map((v) => v * S) as [number, number, number, number]
      const p = reveal ? boxProgress(edgeY, y0, y1) : 1
      if (p <= 0) continue
      const dim = hot !== null && index !== hot
      const color = CLASS_COLORS[b.label] ?? '#B8C4CC'
      ctx.globalAlpha = dim ? 0.28 : 1
      ctx.lineWidth = (hot === index ? 6 : 3.5) * u
      ctx.strokeStyle = color
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.shadowColor = 'rgba(0,0,0,.45)'
      ctx.shadowBlur = 6 * u
      ctx.shadowOffsetY = 1 * u
      if (p < 1) strokeTrace(ctx, x0, y0, x1, y1, easeOut(p))
      else ctx.strokeRect(x0, y0, x1 - x0, y1 - y0)
      ctx.shadowBlur = 0
      ctx.shadowOffsetY = 0

      const labelAlpha = clamp((p - 0.55) / 0.45)
      if (labelAlpha > 0) {
        const text = (names[b.label] ?? String(b.label)) + (b.score !== null ? ` ${b.score.toFixed(2)}` : '')
        const tw = ctx.measureText(text).width + 14
        const th = fs + 10
        let ty = y0 - th
        if (ty < 0) ty = y0
        ty = Math.min(ty, H - th)
        const tx = Math.max(0, Math.min(x0, W - tw))
        ctx.globalAlpha = (dim ? 0.28 : 1) * labelAlpha
        ctx.fillStyle = color
        ctx.beginPath()
        if (typeof ctx.roundRect === 'function') ctx.roundRect(tx, ty, tw, th, 5)
        else ctx.rect(tx, ty, tw, th)
        ctx.fill()
        ctx.fillStyle = '#071A2A'
        ctx.fillText(text, tx + 7, ty + 5)
      }
      ctx.globalAlpha = 1
    }
  }

  if (reveal) scanBand(ctx, W, H, edgeY, 1 - r * 0.6)
}
