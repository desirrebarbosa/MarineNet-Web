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

export type Phase = 'idle' | 'ready' | 'loading' | 'reveal' | 'done' | 'error'

export type RunRequest = { kind: 'curated'; image: CuratedImage } | { kind: 'upload'; file: File }

export interface GroundTruth {
  map: Uint8Array | null
  boxes: RenderBox[]
}

export interface Photo {
  id: string
  name: string
  width: number
  height: number
  image: HTMLImageElement | null
  gt: GroundTruth | null
}

export interface RunResult {
  response: PredictResponse
  map: Uint8Array | null
  names: readonly string[]
  boxes: RenderBox[]
}

export interface RunState {
  phase: Phase
  request: RunRequest | null
  photo: Photo | null
  result: RunResult | null
  error: PredictError | null
  rejection: string | null
}

export interface Clock {
  phase: 'idle' | 'loading' | 'reveal' | 'done'
  scan: number
  r: number
  elapsedMs: number
}

export interface RunApi {
  state: RunState
  clockRef: { readonly current: Clock }
  subscribe: (fn: () => void) => () => void
  load: (request: RunRequest) => void
  start: (request: RunRequest) => void
  retry: () => void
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
  const loadTokenRef = useRef(0)
  const loadAbortRef = useRef<AbortController | null>(null)
  const preparedRef = useRef<{ request: RunRequest; blob: Promise<Blob>; failed: boolean } | null>(null)

  const notify = useCallback(() => {
    listeners.current.forEach((fn) => fn())
  }, [])

  const subscribe = useCallback((fn: () => void) => {
    listeners.current.add(fn)
    return () => {
      listeners.current.delete(fn)
    }
  }, [])

  const invalidate = useCallback(() => {
    tokenRef.current++
    abortRef.current?.abort()
    abortRef.current = null
    cancelAnimationFrame(rafRef.current)
  }, [])

  const load = useCallback(
    (request: RunRequest) => {
      invalidate()
      loadTokenRef.current++
      loadAbortRef.current?.abort()
      const loadToken = loadTokenRef.current
      const controller = new AbortController()
      loadAbortRef.current = controller
      requestRef.current = request
      clockRef.current.phase = 'idle'

      const curated = request.kind === 'curated' ? request.image : null
      const name = curated ? curated.id : request.kind === 'upload' ? request.file.name : ''
      const photo: Photo = {
        id: curated ? curated.id : fileStem(name),
        name,
        width: curated?.width ?? 0,
        height: curated?.height ?? 0,
        image: null,
        gt: null,
      }
      setState({ ...IDLE, phase: 'ready', request, photo })

      const patchPhoto = (patch: Partial<Photo>) => {
        if (loadTokenRef.current !== loadToken) return
        setState((s) => (s.photo ? { ...s, photo: { ...s.photo, ...patch } } : s))
      }

      const blob = (async () => {
        const data =
          request.kind === 'curated' ? await fetchBlob(curatedUrl(request.image.file), controller.signal) : request.file
        if (loadTokenRef.current === loadToken) {
          loadImageFromBlob(data).then(
            (image) =>
              patchPhoto({
                image,
                ...(photo.width ? {} : { width: image.naturalWidth, height: image.naturalHeight }),
              }),
            () => {
            },
          )
          if (curated) void loadGroundTruth(curated).then((gt) => patchPhoto({ gt }))
        }
        return data
      })()
      const prepared = { request, blob, failed: false }
      blob.catch(() => {
        prepared.failed = true
      })
      preparedRef.current = prepared
      notify()
    },
    [invalidate, notify],
  )

  const start = useCallback(
    (request: RunRequest) => {
      const prepared = preparedRef.current
      if (!prepared || prepared.request !== request || prepared.failed) load(request)
      const blobPromise = preparedRef.current!.blob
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

      const name = request.kind === 'curated' ? request.image.id : request.file.name
      const filename = request.kind === 'curated' ? request.image.file : request.file.name
      setState((s) => ({ ...s, phase: 'loading', request, result: null, error: null, rejection: null }))

      let pending: RunResult | null = null
      let revealStart = 0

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
          const blob = await blobPromise
          if (!alive()) return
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
    [invalidate, load, notify],
  )

  const retry = useCallback(() => {
    if (requestRef.current) start(requestRef.current)
  }, [start])

  const cancel = useCallback(() => {
    invalidate()
    loadTokenRef.current++
    loadAbortRef.current?.abort()
    preparedRef.current = null
    requestRef.current = null
    clockRef.current.phase = 'idle'
    setState(IDLE)
    notify()
  }, [invalidate, notify])

  useEffect(
    () => () => {
      tokenRef.current++
      loadTokenRef.current++
      abortRef.current?.abort()
      loadAbortRef.current?.abort()
      cancelAnimationFrame(rafRef.current)
    },
    [],
  )

  return { state, clockRef, subscribe, load, start, retry, cancel }
}
