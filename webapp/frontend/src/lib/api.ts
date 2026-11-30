import { CLASSES } from './classes'

export function resolveApiUrl(raw: string | undefined | null): string | null {
  const trimmed = raw?.trim().replace(/\/+$/, '')
  return trimmed || null
}

export function apiUrl(): string | null {
  return resolveApiUrl(import.meta.env.VITE_API_URL)
}

export const REQUEST_TIMEOUT_MS = 30_000

export interface Detection {
  label: number
  class: string
  score: number
  box: [number, number, number, number]
}

export interface PixelShare {
  label: number
  class: string
  percent: number
}

export interface PredictResponse {
  image: { width: number; height: number }
  classes: string[]
  detections: Detection[]
  segmentation: {
    class_map_png: string | null
    pixel_share: PixelShare[]
  }
  timing_ms: { forward: number; total: number }
  model: { checkpoint: string; device: string }
}

export type PredictErrorKind = 'config' | 'network' | 'timeout' | 'too-large' | 'bad-type' | 'server'

export class PredictError extends Error {
  readonly kind: PredictErrorKind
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

export async function predict(file: Blob, filename: string, signal: AbortSignal): Promise<PredictResponse> {
  const base = apiUrl()
  if (!base) {
    throw new PredictError('config', 'The model server address is not configured. Set VITE_API_URL and rebuild the site.')
  }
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
      res = await fetch(`${base}/predict`, {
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
