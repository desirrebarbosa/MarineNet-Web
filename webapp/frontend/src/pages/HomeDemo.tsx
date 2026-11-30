import { useEffect, useRef, useState } from 'react'
import { loadManifest } from '../lib/curated'
import {
  CYCLE_MS,
  DEMO_VIEWS,
  REVEAL_MS,
  SCAN_MS,
  VIEW_LABELS,
  drawDemo,
  loadDemoScene,
  nextView,
  viewLabel,
  viewOptions,
  type DemoScene,
  type DemoView,
} from '../lib/demo'

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * The hero figure: the first curated photo with its ground truth, drawn in three views.
 * Plays one scan-and-reveal on "Both", then cycles Both, Boxes, Masks. If the data fails to load it stays a quiet dark panel.
 */
export function HomeDemo() {
  const [scene, setScene] = useState<DemoScene | null>(null)
  const [view, setView] = useState<DemoView>('combined')
  const canvases = useRef<Partial<Record<DemoView, HTMLCanvasElement | null>>>({})
  const stopMotion = useRef<() => void>(() => {})

  useEffect(() => {
    let cancelled = false
    loadManifest()
      .then((m) => (m.images[0] ? loadDemoScene(m.images[0]) : null))
      .then((s) => {
        if (!cancelled && s) setScene(s)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!scene) return
    const draw = (v: DemoView) => {
      const c = canvases.current[v]
      if (c) drawDemo(c, scene, viewOptions(v))
    }
    DEMO_VIEWS.forEach(draw)
    if (prefersReducedMotion()) return

    let frame = 0
    let timer: number | undefined
    let introDone = false
    let cycling = true

    const startCycle = () => {
      if (cycling && introDone && timer === undefined && !document.hidden) {
        timer = window.setInterval(() => setView((v) => nextView(v)), CYCLE_MS)
      }
    }
    const stopCycle = () => {
      window.clearInterval(timer)
      timer = undefined
    }
    const onVisibility = () => (document.hidden ? stopCycle() : startCycle())

    const combined = canvases.current.combined
    const t0 = performance.now()
    const load = SCAN_MS * 1.3
    const tick = (now: number) => {
      const t = now - t0
      if (!combined) return
      if (t < load) {
        drawDemo(combined, scene, { ...viewOptions('combined'), phase: 'loading', scan: (t % SCAN_MS) / SCAN_MS })
      } else if (t < load + REVEAL_MS) {
        drawDemo(combined, scene, { ...viewOptions('combined'), phase: 'reveal', reveal: (t - load) / REVEAL_MS })
      } else {
        draw('combined')
        introDone = true
        startCycle()
        return
      }
      frame = requestAnimationFrame(tick)
    }
    if (combined) {
      drawDemo(combined, scene, { ...viewOptions('combined'), phase: 'loading', scan: 0 })
      frame = requestAnimationFrame(tick)
    }

    document.addEventListener('visibilitychange', onVisibility)
    stopMotion.current = () => {
      cycling = false
      cancelAnimationFrame(frame)
      stopCycle()
      draw('combined')
    }
    return () => {
      cancelAnimationFrame(frame)
      stopCycle()
      document.removeEventListener('visibilitychange', onVisibility)
      stopMotion.current = () => {}
    }
  }, [scene])

  const choose = (v: DemoView) => {
    stopMotion.current()
    setView(v)
  }

  return (
    <figure className="demo">
      <div className="demo-stage" style={{ aspectRatio: scene ? `${scene.width} / ${scene.height}` : '4 / 3' }}>
        {scene &&
          DEMO_VIEWS.map((v) => (
            <canvas
              key={v}
              ref={(el) => {
                canvases.current[v] = el
              }}
              role="img"
              aria-label={viewLabel(scene.id, v)}
              aria-hidden={v !== view}
              style={{ opacity: v === view ? 1 : 0 }}
            />
          ))}
      </div>
      {scene && (
        <figcaption className="demo-bar">
          <span>{scene.id} · annotations</span>
          <span className="demo-modes" role="group" aria-label="Demo view">
            {DEMO_VIEWS.map((v) => (
              <button key={v} type="button" aria-pressed={v === view} onClick={() => choose(v)}>
                {VIEW_LABELS[v]}
              </button>
            ))}
          </span>
        </figcaption>
      )}
    </figure>
  )
}
