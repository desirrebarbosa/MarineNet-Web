// One prediction run at a time: request lifecycle plus the scan / reveal clock.
// React state only changes on phase changes. The frame clock lives in a ref and is read by the canvas
// code, so animating never re-renders the page.
import { useCallback, useEffect, useRef, useState } from 'react'
import { classNamesFor, isAbortError, PredictError, predict } from '../../lib/api'
import type { PredictResponse } from '../../lib/api'
import { decodeClassMap } from '../../lib/classmap'
import { curatedUrl } from '../../lib/curated'
import type { CuratedImage } from '../../lib/curated'
import { REVEAL_MS, SCAN_MS, atSweepBoundary, clamp } from '../../lib/render'
import type { RenderBox } from '../../lib/render'
import { fetchBlob, loadImageFromBlob, prefersReducedMotion } from './media'
import { fileStem } from './upload'

export type Phase = 'idle' | 'loading' | 'reveal' | 'done' | 'error'

export type RunRequest = { kind: 'curated'; image: CuratedImage } | { kind: 'upload'; file: File }

export interface GroundTruth {
  map: Uint8Array | null
  boxes: RenderBox[]
}

export interface Photo {
  /** curated id, or the upload's name without extension */
  id: string
  /** shown in the HUD and in messages */
  name: string
  /** 0 until known (uploads, before the photo has decoded) */
  width: number
  height: number
  image: HTMLImageElement | null
  gt: GroundTruth | null
}

export interface RunResult {
  response: PredictResponse
  map: Uint8Array | null
  names: readonly string[]
  /** response.detections as drawable boxes, same order */
  boxes: RenderBox[]
}

export interface RunState {
  phase: Phase
  request: RunRequest | null
  photo: Photo | null
  result: RunResult | null
  error: PredictError | null
  /** set when the server refused the file (too large, wrong type); shown under the drop zone */
  rejection: string | null
}

/** Mutable frame clock, read by the canvas drawing. */
export interface Clock {
  phase: 'idle' | 'loading' | 'reveal' | 'done'
  /** loading: sweep position 0..1 */
  scan: number
  /** reveal: progress 0..1 */
  r: number
  /** ms since the run started; frozen when the reveal starts */
  elapsedMs: number
}

export interface RunApi {
  state: RunState
  clockRef: { readonly current: Clock }
  /** called after every clock update; returns an unsubscribe function */
  subscribe: (fn: () => void) => () => void
  start: (request: RunRequest) => void
  retry: () => void
  /** abort the current run and go back to idle */
  cancel: () => void
}

export const IDLE: RunState = {
  phase: 'idle',
  request: null,
  photo: null,
  result: null,
  error: null,
  rejection: null,
}

function toPredictError(err: unknown, name: string): PredictError {
  if (err instanceof PredictError) return err
  const message = err instanceof Error ? err.message : String(err)
  return new PredictError('server', message || `Could not process ${name}.`)
}

async function loadGroundTruth(img: CuratedImage): Promise<GroundTruth> {
  const boxes: RenderBox[] = img.gt_boxes.map((b) => ({ label: b.label, box: b.box, score: null }))
  try {
    const map = await decodeClassMap(curatedUrl(img.gt_map), img.width, img.height)
    return { map, boxes }
  } catch {
    return { map: null, boxes }
  }
}

export function useRun(): RunApi {
  const [state, setState] = useState<RunState>(IDLE)
  const requestRef = useRef<RunRequest | null>(null)
  const tokenRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const rafRef = useRef(0)
  const clockRef = useRef<Clock>({ phase: 'idle', scan: 0, r: 0, elapsedMs: 0 })
  const listeners = useRef(new Set<() => void>())

  const notify = useCallback(() => {
    listeners.current.forEach((fn) => fn())
  }, [])

  const subscribe = useCallback((fn: () => void) => {
    listeners.current.add(fn)
    return () => {
      listeners.current.delete(fn)
    }
  }, [])

  /** Invalidate the current run: late responses are ignored, the request is aborted, the loop stops. */
  const invalidate = useCallback(() => {
    tokenRef.current++
    abortRef.current?.abort()
    abortRef.current = null
    cancelAnimationFrame(rafRef.current)
  }, [])

  const start = useCallback(
    (request: RunRequest) => {
      invalidate()
      const token = tokenRef.current
      const controller = new AbortController()
      abortRef.current = controller
      requestRef.current = request
      const alive = () => tokenRef.current === token
      const reduce = prefersReducedMotion()
      const clock = clockRef.current
      const t0 = performance.now()
      clock.phase = 'loading'
      clock.scan = reduce ? 0.5 : 0
      clock.r = 0
      clock.elapsedMs = 0

      const curated = request.kind === 'curated' ? request.image : null
      const name = curated ? curated.id : request.kind === 'upload' ? request.file.name : ''
      const filename = curated ? curated.file : request.kind === 'upload' ? request.file.name : ''
      const photo: Photo = {
        id: curated ? curated.id : fileStem(name),
        name,
        width: curated?.width ?? 0,
        height: curated?.height ?? 0,
        image: null,
        gt: null,
      }
      setState({ phase: 'loading', request, photo, result: null, error: null, rejection: null })

      let pending: RunResult | null = null
      let revealStart = 0

      const patchPhoto = (patch: Partial<Photo>) => {
        if (!alive()) return
        setState((s) => (s.photo ? { ...s, photo: { ...s.photo, ...patch } } : s))
      }

      const finish = () => {
        clock.phase = 'done'
        clock.r = 1
        setState((s) => (alive() ? { ...s, phase: 'done' } : s))
        notify()
      }

      const tick = (now: number) => {
        if (!alive()) return
        if (clock.phase === 'loading') {
          const elapsed = Math.max(0, now - t0)
          clock.elapsedMs = elapsed
          clock.scan = (elapsed % SCAN_MS) / SCAN_MS
          // let the current sweep finish before the reveal so the motion never jumps
          if (pending && atSweepBoundary(elapsed)) {
            const result = pending
            clock.phase = 'reveal'
            clock.r = 0
            revealStart = now
            setState((s) => (alive() ? { ...s, phase: 'reveal', result } : s))
          }
        } else if (clock.phase === 'reveal') {
          clock.r = clamp((now - revealStart) / REVEAL_MS)
          if (clock.r >= 1) {
            finish()
            return
          }
        }
        notify()
        rafRef.current = requestAnimationFrame(tick)
      }
      if (!reduce) rafRef.current = requestAnimationFrame(tick)
      notify()

      void (async () => {
        try {
          const blob =
            request.kind === 'curated'
              ? await fetchBlob(curatedUrl(request.image.file), controller.signal)
              : request.file
          if (!alive()) return
          loadImageFromBlob(blob).then(
            (image) =>
              patchPhoto({
                image,
                ...(photo.width ? {} : { width: image.naturalWidth, height: image.naturalHeight }),
              }),
            () => {
              /* the server will report an undecodable photo */
            },
          )
          if (curated) void loadGroundTruth(curated).then((gt) => patchPhoto({ gt }))

          const response = await predict(blob, filename, controller.signal)
          if (!alive()) return
          const png = response.segmentation?.class_map_png
          const map = png
            ? await decodeClassMap(`data:image/png;base64,${png}`, response.image.width, response.image.height)
            : null
          if (!alive()) return
          pending = {
            response,
            map,
            names: classNamesFor(response),
            boxes: response.detections.map((d) => ({ label: d.label, box: d.box, score: d.score })),
          }
          if (reduce) {
            const result = pending
            setState((s) => (alive() ? { ...s, phase: 'done', result } : s))
            clock.phase = 'done'
            notify()
          }
        } catch (err) {
          if (!alive() || isAbortError(err)) return
          cancelAnimationFrame(rafRef.current)
          clock.phase = 'idle'
          const error = toPredictError(err, name)
          if (error.kind === 'too-large' || error.kind === 'bad-type') {
            setState({ ...IDLE, rejection: error.detail ?? error.message })
          } else {
            setState((s) => ({ ...s, phase: 'error', error, result: null }))
          }
          notify()
        }
      })()
    },
    [invalidate, notify],
  )

  const retry = useCallback(() => {
    if (requestRef.current) start(requestRef.current)
  }, [start])

  const cancel = useCallback(() => {
    invalidate()
    requestRef.current = null
    clockRef.current.phase = 'idle'
    setState(IDLE)
    notify()
  }, [invalidate, notify])

  useEffect(
    () => () => {
      tokenRef.current++
      abortRef.current?.abort()
      cancelAnimationFrame(rafRef.current)
    },
    [],
  )

  return { state, clockRef, subscribe, start, retry, cancel }
}
