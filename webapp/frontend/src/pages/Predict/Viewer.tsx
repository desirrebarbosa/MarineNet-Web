import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { MouseEvent } from 'react'
import { RangeField } from '../../components/RangeField'
import { Segmented } from '../../components/Segmented'
import { Switch } from '../../components/Switch'
import { classAt, drawScene } from '../../lib/render'
import { ErrorState } from './ErrorState'
import { prefersReducedMotion } from './media'
import { paneAriaLabel, panesFor } from './panes'
import type { Mode } from './panes'
import { buildScene } from './scenes'
import type { Source } from './SourcePanel'
import type { RunApi } from './useRun'
import './viewer.css'

export interface ViewerProps {
  run: RunApi
  source: Source
  manifestFailed: boolean
  mode: Mode
  onMode: (mode: Mode) => void
  compare: boolean
  onCompare: (on: boolean) => void
  threshold: number
  onThreshold: (value: number) => void
  opacityPct: number
  onOpacity: (value: number) => void
  only: number | null
  hot: number | null
  onPickClass: (label: number | null) => void
  onExplore: () => void
}

const MODES = [
  { value: 'combined', label: 'Combined' },
  { value: 'det', label: 'Detection' },
  { value: 'seg', label: 'Segmentation' },
  { value: 'split', label: 'Side by side' },
] as const

export function Viewer(props: ViewerProps) {
  const { run, source, mode, compare, threshold, opacityPct } = props
  const { state, clockRef, subscribe } = run
  const { photo, result } = state
  const canvases = useRef(new Map<string, HTMLCanvasElement>())
  const secondsRef = useRef<HTMLElement>(null)
  const latest = useRef({ props, state })
  const reduced = prefersReducedMotion()

  const showPanes = state.phase !== 'idle' && state.phase !== 'error' && photo !== null
  const panes = panesFor(mode, compare && source === 'curated')

  const drawAll = useCallback(() => {
    const { props: p, state: s } = latest.current
    const clock = clockRef.current
    const ph = clock.phase === 'idle' ? 'done' : clock.phase
    const list = panesFor(p.mode, p.compare && p.source === 'curated')
    for (const pane of list) {
      const canvas = canvases.current.get(pane.key)
      if (!canvas) continue
      drawScene(canvas, buildScene(s.photo, s.result, pane.gt), {
        view: pane.view,
        opacity: p.opacityPct / 100,
        threshold: p.threshold,
        hot: !pane.gt && ph === 'done' ? p.hot : null,
        only: p.only,
        phase: pane.gt ? 'done' : ph,
        scan: clock.scan,
        r: clock.r,
      })
    }
    if (secondsRef.current) secondsRef.current.textContent = `${(clock.elapsedMs / 1000).toFixed(2)} s`
  }, [clockRef])

  useLayoutEffect(() => {
    latest.current = { props, state }
    if (showPanes) drawAll()
  })
  useEffect(() => subscribe(drawAll), [subscribe, drawAll])

  const done = state.phase === 'done'
  const shown = result ? result.boxes.filter((b) => (b.score ?? 0) >= threshold).length : 0
  const total = result ? result.boxes.length : 0
  const running = state.phase === 'loading' || state.phase === 'reveal'

  const hitTest = (e: MouseEvent<HTMLCanvasElement>, pane: (typeof panes)[number]) => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const scene = buildScene(photo, result, pane.gt)
    const x = ((e.clientX - rect.left) / rect.width) * scene.width
    const y = ((e.clientY - rect.top) / rect.height) * scene.height
    return classAt(scene, x, y, { view: pane.view, threshold, only: props.only })
  }

  let monitor
  if (state.phase === 'error' && state.error) {
    monitor = (
      <ErrorState error={state.error} name={photo?.name ?? ''} onRetry={run.retry} onExplore={props.onExplore} />
    )
  } else if (!showPanes) {
    monitor = (
      <div className="state">
        <div className="state-inner">
          {source === 'curated' && !props.manifestFailed ? <div className="spinner" aria-hidden="true" /> : null}
          <p className="state-title">{source === 'curated' ? (props.manifestFailed ? 'No photo' : 'Loading') : 'No photo yet'}</p>
          <p>
            {source === 'curated'
              ? props.manifestFailed
                ? 'The test photos could not be loaded. Choose Upload to use your own photo.'
                : 'Getting the test photos.'
              : 'Drop, paste or choose a JPG or PNG. Detection and segmentation run in one pass.'}
          </p>
        </div>
      </div>
    )
  } else {
    monitor = (
      <div className={`panes${panes.length > 1 ? ' c2' : ''}`}>
        {panes.map((pane) => {
          const scene = buildScene(photo, result, pane.gt)
          const label = running && !pane.gt ? `Running MarineNet on ${photo.name}` : paneAriaLabel(pane, photo.name)
          return (
            <div className="pane" key={pane.key}>
              <canvas
                ref={(el) => {
                  if (el) canvases.current.set(pane.key, el)
                  else canvases.current.delete(pane.key)
                }}
                width={scene.width * 2}
                height={scene.height * 2}
                onClick={done ? (e) => props.onPickClass(hitTest(e, pane)) : undefined}
                onMouseMove={
                  done
                    ? (e) => {
                        e.currentTarget.style.cursor = hitTest(e, pane) === null ? '' : 'pointer'
                      }
                    : undefined
                }
                role="img"
                aria-label={label}
              />
              {pane.label ? <span className={`tag${pane.gt ? ' gt' : ''}`}>{pane.label}</span> : null}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="panel viewer">
      <div className="vbar">
        <Segmented ariaLabel="View" options={[...MODES]} value={mode} onChange={props.onMode} />
        <Switch
          label="Compare with ground truth"
          checked={compare && source === 'curated'}
          disabled={source !== 'curated'}
          onChange={props.onCompare}
        />
      </div>
      <div className="monitor">
        {monitor}
        <div className="hud" aria-live="polite">
          {running && photo ? (
            <>
              <span className="live" aria-hidden="true">
                <i />
                Running MarineNet
              </span>
              {!reduced ? (
                <span aria-hidden="true">
                  <b ref={secondsRef}>0.00 s</b>
                </span>
              ) : null}
              <span className="vh">Running MarineNet</span>
            </>
          ) : null}
          {state.phase === 'ready' && photo ? (
            <span>
              <b>{photo.name}</b> · press Predict to run MarineNet
            </span>
          ) : null}
          {done && photo && result ? (
            <>
              <span aria-hidden="true">
                <b>{photo.name}</b> · {result.response.image.width}×{result.response.image.height}
              </span>
              <span aria-hidden="true">
                forward <b>{result.response.timing_ms.forward.toFixed(1)} ms</b> · {shown}/{total} boxes ≥{' '}
                {threshold.toFixed(2)}
              </span>
              <span className="vh">
                Done: {total} {total === 1 ? 'detection' : 'detections'}
              </span>
            </>
          ) : null}
        </div>
      </div>
      <div className="ctrls">
        <RangeField
          label="Score threshold"
          value={threshold}
          min={0.05}
          max={0.95}
          step={0.05}
          format={(v) => v.toFixed(2)}
          disabled={mode === 'seg'}
          onChange={props.onThreshold}
        />
        <RangeField
          label="Mask opacity"
          value={opacityPct}
          min={0}
          max={100}
          step={5}
          format={(v) => `${v}%`}
          disabled={mode === 'det'}
          onChange={props.onOpacity}
        />
      </div>
    </div>
  )
}
