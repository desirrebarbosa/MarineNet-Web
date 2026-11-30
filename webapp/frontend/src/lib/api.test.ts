import { CLASSES } from './classes'
import { apiUrl, classNamesFor, isAbortError, PredictError, predict, resolveApiUrl } from './api'
import type { PredictResponse } from './api'

const OK: PredictResponse = {
  image: { width: 480, height: 360 },
  classes: [...CLASSES],
  detections: [{ label: 5, class: 'fish', score: 0.912, box: [12.3, 40, 210.7, 155.2] }],
  segmentation: { class_map_png: 'iVBORw0KGgo=', pixel_share: [{ label: 5, class: 'fish', percent: 12.41 }] },
  timing_ms: { forward: 41.2, total: 63.8 },
  model: { checkpoint: 'best.pth', device: 'cuda' },
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

const blob = new Blob(['x'], { type: 'image/jpeg' })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('predict', () => {
  it('posts the photo as multipart field "file" and returns the parsed response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(OK))
    vi.stubGlobal('fetch', fetchMock)
    const res = await predict(blob, 'a.jpg', new AbortController().signal)
    expect(res).toEqual(OK)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://api.test/predict')
    expect(init.method).toBe('POST')
    const form = init.body as FormData
    expect((form.get('file') as File).name).toBe('a.jpg')
  })

  it('maps a 30 s wait to a timeout error', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        })
      }),
    )
    const pending = predict(blob, 'a.jpg', new AbortController().signal)
    const caught = pending.catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(30_000)
    const err = await caught
    expect(err).toBeInstanceOf(PredictError)
    expect((err as PredictError).kind).toBe('timeout')
  })

  it('maps 413 to too-large with the server detail', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ detail: 'The image is larger than 10 MB.' }, 413)))
    const err = await predict(blob, 'a.jpg', new AbortController().signal).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(PredictError)
    expect((err as PredictError).kind).toBe('too-large')
    expect((err as PredictError).detail).toBe('The image is larger than 10 MB.')
  })

  it('maps 415 to bad-type and other statuses to server', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ detail: 'Upload a JPG or PNG image.' }, 415)))
    const bad = await predict(blob, 'a.gif', new AbortController().signal).catch((e: unknown) => e)
    expect((bad as PredictError).kind).toBe('bad-type')

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('boom', { status: 500 })))
    const srv = await predict(blob, 'a.jpg', new AbortController().signal).catch((e: unknown) => e)
    expect((srv as PredictError).kind).toBe('server')
    expect((srv as PredictError).status).toBe(500)
  })

  it('maps a failed fetch to a network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const err = await predict(blob, 'a.jpg', new AbortController().signal).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(PredictError)
    expect((err as PredictError).kind).toBe('network')
  })

  it("rejects with an AbortError, not a PredictError, when the caller's signal aborts", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        })
      }),
    )
    const caller = new AbortController()
    const pending = predict(blob, 'a.jpg', caller.signal).catch((e: unknown) => e)
    caller.abort()
    const err = await pending
    expect(isAbortError(err)).toBe(true)
    expect(err).not.toBeInstanceOf(PredictError)
  })
})

describe('classNamesFor', () => {
  it('uses the site list when the server agrees, and warns once when it does not', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(classNamesFor({ classes: [...CLASSES] })).toBe(CLASSES)
    expect(warn).not.toHaveBeenCalled()
    const other = CLASSES.map((c) => c.toUpperCase())
    expect(classNamesFor({ classes: other })).toEqual(other)
    classNamesFor({ classes: other })
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('resolveApiUrl', () => {
  it('uses the configured URL when it has text, without a trailing slash', () => {
    expect(resolveApiUrl('https://api.example.org')).toBe('https://api.example.org')
    expect(resolveApiUrl('  https://api.example.org/  ')).toBe('https://api.example.org')
  })

  it('has no fallback when unset, empty or blank', () => {
    expect(resolveApiUrl(undefined)).toBeNull()
    expect(resolveApiUrl(null)).toBeNull()
    expect(resolveApiUrl('')).toBeNull()
    expect(resolveApiUrl('   ')).toBeNull()
  })

  it('reads VITE_API_URL', () => {
    expect(apiUrl()).toBe('http://api.test')
  })
})

describe('predict without a configured server', () => {
  it('fails with a config error and makes no request', async () => {
    vi.stubEnv('VITE_API_URL', '')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(predict(new Blob(['x']), 'a.jpg', new AbortController().signal)).rejects.toMatchObject({ kind: 'config' })
    expect(fetchMock).not.toHaveBeenCalled()
    vi.stubEnv('VITE_API_URL', 'http://api.test')
  })
})
