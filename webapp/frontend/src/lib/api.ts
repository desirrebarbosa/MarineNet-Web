// Client for the MarineNet backend (contract: docs/specs/02-api.md).
import { CLASSES } from './classes'

export const DEFAULT_API_URL = 'http://localhost:8000'

/** The backend URL to use: `raw` when it has text, else the local default (an unset CI variable arrives as ''). */
export function resolveApiUrl(raw: string | undefined | null): string {
  const trimmed = raw?.trim()
  return trimmed || DEFAULT_API_URL
}

export const API_URL: string = resolveApiUrl(import.meta.env.VITE_API_URL)

/** A request that gets no answer within this time is aborted. */
export const REQUEST_TIMEOUT_MS = 30_000

export interface Detection {
  /** 0-based class index into `classes` */
  label: number
  class: string
  score: number
  /** [x0, y0, x1, y1] in original image pixels */
  box: [number, number, number, number]
}

export interface PixelShare {
  label: number
  class: string
  /** percent of all pixels, 2 decimals */
  percent: number
}

export interface PredictResponse {
  image: { width: number; height: number }
  classes: string[]
  /** every decoded detection, sorted by score descending */
  detections: Detection[]
  segmentation: {
    /** base64 of an 8-bit single-channel PNG at the original size; 0..19 = class, 255 = everything else. null when the seg head is off. */
    class_map_png: string | null
    pixel_share: PixelShare[]
  }
  timing_ms: { forward: number; total: number }
  model: { checkpoint: string; device: string }
}

export type PredictErrorKind = 'network' | 'timeout' | 'too-large' | 'bad-type' | 'server'

export class PredictError extends Error {
  readonly kind: PredictErrorKind
  /** the server's `detail`, when it sent one */
  readonly detail?: string
  readonly status?: number

  constructor(kind: PredictErrorKind, message: string, opts: { detail?: string; status?: number } = {}) {
    super(message)
    this.name = 'PredictError'
    this.kind = kind
    this.detail = opts.detail
    this.status = opts.status
  }
}

export function isAbortError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError'
}

let warnedClasses = false

/** Class names to show: the server's when they differ from the site's list, which is logged once. */
export function classNamesFor(response: Pick<PredictResponse, 'classes'>): readonly string[] {
  const same =
    response.classes.length === CLASSES.length && response.classes.every((name, i) => name === CLASSES[i])
  if (same) return CLASSES
  if (!warnedClasses) {
    warnedClasses = true
    console.warn('MarineNet: the server reports a different class list than this site. Using the server names.')
  }
  return response.classes
}

function detailOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('detail' in body)) return undefined
  const d = (body as { detail: unknown }).detail
  if (typeof d === 'string') return d
  if (d === undefined || d === null) return undefined
  return JSON.stringify(d)
}

/**
 * POST the photo to /predict. Aborts after 30 s (kind 'timeout'). If the caller's signal aborts, the
 * promise rejects with an AbortError (see isAbortError) and nothing else happens.
 */
export async function predict(file: Blob, filename: string, signal: AbortSignal): Promise<PredictResponse> {
  const controller = new AbortController()
  let timedOut = false
  const onCallerAbort = () => controller.abort()
  if (signal.aborted) controller.abort()
  else signal.addEventListener('abort', onCallerAbort, { once: true })
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, REQUEST_TIMEOUT_MS)

  try {
    const form = new FormData()
    form.append('file', file, filename)
    let res: Response
    try {
      res = await fetch(`${API_URL.replace(/\/+$/, '')}/predict`, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      })
    } catch (err) {
      if (timedOut) {
        throw new PredictError('timeout', 'The model server did not answer within 30 seconds.')
      }
      if (signal.aborted || isAbortError(err)) throw new DOMException('Aborted', 'AbortError')
      throw new PredictError('network', 'Could not reach the model server.')
    }

    let body: unknown
    try {
      body = await res.json()
    } catch (err) {
      if (timedOut) throw new PredictError('timeout', 'The model server did not answer within 30 seconds.')
      if (signal.aborted || isAbortError(err)) throw new DOMException('Aborted', 'AbortError')
      body = undefined
    }

    if (!res.ok) {
      const detail = detailOf(body)
      const status = res.status
      const kind: PredictErrorKind = status === 413 ? 'too-large' : status === 415 ? 'bad-type' : 'server'
      throw new PredictError(kind, detail ?? `The model server returned an error (HTTP ${status}).`, {
        detail,
        status,
      })
    }
    if (typeof body !== 'object' || body === null || !Array.isArray((body as PredictResponse).detections)) {
      throw new PredictError('server', 'The model server sent a response this site cannot read.', {
        status: res.status,
      })
    }
    const response = body as PredictResponse
    classNamesFor(response)
    return response
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', onCallerAbort)
  }
}
