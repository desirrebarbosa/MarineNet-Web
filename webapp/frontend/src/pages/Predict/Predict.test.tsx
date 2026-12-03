import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { CLASSES } from '../../lib/classes'
import { PredictError, predict } from '../../lib/api'
import type { PredictResponse } from '../../lib/api'
import { loadManifest } from '../../lib/curated'
import type { CuratedImage, CuratedManifest } from '../../lib/curated'
import { drawScene } from '../../lib/render'
import type { DrawOptions } from '../../lib/render'
import { prefersReducedMotion } from './media'
import Predict from './index'

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  predict: vi.fn(),
}))
vi.mock('../../lib/curated', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/curated')>()),
  loadManifest: vi.fn(),
}))
vi.mock('../../lib/classmap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/classmap')>()),
  decodeClassMap: vi.fn(async (_png: unknown, w: number, h: number) => new Uint8Array(w * h).fill(255)),
}))
vi.mock('../../lib/render', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/render')>()),
  drawScene: vi.fn(),
}))
vi.mock('./media', () => ({
  fetchBlob: vi.fn(async () => new Blob(['jpeg'], { type: 'image/jpeg' })),
  loadImageFromBlob: vi.fn(async () => ({ naturalWidth: 480, naturalHeight: 360 })),
  prefersReducedMotion: vi.fn(() => true),
}))

const image = (id: string): CuratedImage => ({
  id,
  file: `${id}.jpg`,
  gt_map: `${id}_gt.png`,
  width: 480,
  height: 360,
  gt_boxes: [{ label: 5, box: [10, 10, 100, 100] }],
})
const MANIFEST: CuratedManifest = {
  version: 1,
  source: 'test',
  classes: [...CLASSES],
  images: [image('a'), image('b'), image('c')],
}

function response(cls: number, score: number): PredictResponse {
  return {
    image: { width: 480, height: 360 },
    classes: [...CLASSES],
    detections: [
      { label: cls, class: CLASSES[cls], score, box: [12.3, 40, 210.7, 155.2] },
      { label: 1, class: CLASSES[1], score: 0.2, box: [1, 2, 30, 40] },
    ],
    segmentation: { class_map_png: 'iVBORw0KGgo=', pixel_share: [{ label: cls, class: CLASSES[cls], percent: 12.41 }] },
    timing_ms: { forward: 41.2, total: 63.8 },
    model: { checkpoint: 'best.pth', device: 'cpu' },
  }
}

interface Call {
  blob: Blob
  name: string
  signal: AbortSignal
  resolve: (r: PredictResponse) => void
  reject: (e: unknown) => void
}
let calls: Call[]

beforeEach(() => {
  calls = []
  vi.mocked(loadManifest).mockResolvedValue(MANIFEST)
  vi.mocked(predict).mockImplementation((blob, name, signal) => {
    return new Promise<PredictResponse>((resolve, reject) => {
      calls.push({ blob, name, signal, resolve, reject })
    })
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

const predictButton = () => screen.getByRole('button', { name: /^Predict/ })
const clickPredict = () => fireEvent.click(predictButton())

async function open() {
  render(<Predict />)
  await screen.findByRole('button', { name: 'Test photo 1' })
  await waitFor(() => expect(predictButton()).toBeEnabled())
  clickPredict()
  await waitFor(() => expect(calls).toHaveLength(1))
}

describe('Predict', () => {
  it('shows the first curated photo without running the model until Predict is pressed', async () => {
    render(<Predict />)
    await screen.findByRole('button', { name: 'Test photo 3' })
    expect(await screen.findByText(/press Predict to run MarineNet/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Test photo 2' }))
    expect(screen.getByRole('button', { name: 'Test photo 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(predictButton()).toBeEnabled()
    expect(calls).toHaveLength(0)
    expect(screen.queryByRole('region', { name: 'Detections' })).not.toBeInTheDocument()
  })

  it('runs the selected curated photo on Predict, shows skeleton rows while it runs, then the result rows', async () => {
    const { container } = render(<Predict />)
    expect(screen.getByRole('heading', { level: 1, name: 'Predict' })).toBeInTheDocument()
    await screen.findByRole('button', { name: 'Test photo 3' })
    clickPredict()
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(predictButton()).toBeDisabled()
    expect(predictButton()).toHaveTextContent('Predicting…')
    expect(calls[0].name).toBe('a.jpg')
    expect(calls[0].blob).toBeInstanceOf(Blob)
    expect(screen.getByRole('button', { name: 'Test photo 1' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Test photo 1' })).toHaveClass('running')

    expect(screen.getByText('Waiting for the model')).toBeInTheDocument()
    expect(container.querySelectorAll('.sk')).toHaveLength(7)
    expect(screen.getByText('Running MarineNet', { selector: '.live' })).toBeInTheDocument()

    await act(async () => calls[0].resolve(response(5, 0.91)))

    const detections = await screen.findByRole('region', { name: 'Detections' })
    expect(within(detections).getByText('fish')).toBeInTheDocument()
    expect(within(detections).getByText('0.91')).toBeInTheDocument()
    expect(within(detections).getByText('[12, 40, 211, 155]')).toBeInTheDocument()
    expect(screen.getByText('1 of 2 at score ≥ 0.50')).toBeInTheDocument()
    expect(container.querySelectorAll('.sk')).toHaveLength(0)
    const seg = screen.getByRole('region', { name: 'Segmentation' })
    expect(within(seg).getByText('12.4%')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Test photo 1' })).not.toHaveClass('running')
    expect(screen.getByText('Done: 2 detections')).toBeInTheDocument()
  })

  it('aborts the previous run when another photo is picked and ignores its late response', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Test photo 2' }))
    expect(calls[0].signal.aborted).toBe(true)
    clickPredict()
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1].signal.aborted).toBe(false)
    expect(calls[1].name).toBe('b.jpg')

    await act(async () => calls[0].resolve(response(5, 0.91)))
    expect(screen.queryByText('fish')).not.toBeInTheDocument()
    expect(screen.getByText('Waiting for the model')).toBeInTheDocument()

    await act(async () => calls[1].resolve(response(6, 0.8)))
    const detections = await screen.findByRole('region', { name: 'Detections' })
    expect(within(detections).getByText('shark')).toBeInTheDocument()
    expect(screen.queryByText('fish')).not.toBeInTheDocument()
  })

  it('does not call the model again when the view, sliders, compare or isolate change', async () => {
    await open()
    await act(async () => calls[0].resolve(response(5, 0.91)))
    await screen.findByRole('region', { name: 'Detections' })

    fireEvent.click(screen.getByRole('button', { name: 'Segmentation' }))
    expect(screen.getByLabelText('Score threshold')).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Detection' }))
    expect(screen.getByLabelText('Mask opacity')).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Side by side' }))
    fireEvent.click(screen.getByLabelText('Compare with ground truth'))
    expect(document.querySelectorAll('.pane')).toHaveLength(4)
    fireEvent.change(screen.getByLabelText('Score threshold'), { target: { value: '0.15' } })
    expect(screen.getByText('2 of 2 at score ≥ 0.15')).toBeInTheDocument()
    const segRow = within(screen.getByRole('region', { name: 'Segmentation' })).getByRole('button', { name: /^fish/ })
    fireEvent.click(segRow)
    expect(segRow).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Show all classes' }))
    expect(calls).toHaveLength(1)
  })

  it('shows only the class clicked on the image, and all classes on a second click or on empty water', async () => {
    await open()
    await act(async () => calls[0].resolve(response(5, 0.91)))
    await screen.findByRole('region', { name: 'Detections' })
    const canvas = document.querySelector('.pane canvas') as HTMLCanvasElement
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 480, height: 360 }) as DOMRect
    const lastOnly = () => (vi.mocked(drawScene).mock.calls.at(-1)![2] as DrawOptions).only
    const fishRow = within(screen.getByRole('region', { name: 'Detections' })).getByRole('button', { name: /^fish/ })

    fireEvent.click(canvas, { clientX: 100, clientY: 100 })
    expect(lastOnly()).toBe(5)
    expect(fishRow).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(canvas, { clientX: 100, clientY: 100 })
    expect(lastOnly()).toBeNull()
    fireEvent.click(canvas, { clientX: 100, clientY: 100 })
    fireEvent.click(canvas, { clientX: 400, clientY: 300 })
    expect(lastOnly()).toBeNull()
    expect(calls).toHaveLength(1)
  })

  it('shows only the clicked detection class, and all classes on a second click', async () => {
    await open()
    await act(async () => calls[0].resolve(response(5, 0.91)))
    const detections = await screen.findByRole('region', { name: 'Detections' })
    const lastOnly = () => (vi.mocked(drawScene).mock.calls.at(-1)![2] as DrawOptions).only
    const fishRow = within(detections).getByRole('button', { name: /^fish/ })
    fireEvent.click(fishRow)
    expect(fishRow).toHaveAttribute('aria-pressed', 'true')
    expect(lastOnly()).toBe(5)
    fireEvent.click(fishRow)
    expect(fishRow).toHaveAttribute('aria-pressed', 'false')
    expect(lastOnly()).toBeNull()
    expect(calls).toHaveLength(1)
  })

  it('shows the error state with a working Try again when the server is unreachable', async () => {
    await open()
    await act(async () => calls[0].reject(new PredictError('network', 'Could not reach the model server.')))
    expect(await screen.findByText("Couldn't reach the model server")).toBeInTheDocument()
    const retry = screen.getByRole('button', { name: 'Try again' })
    expect(retry).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Explore the curated set' })).toBeInTheDocument()

    fireEvent.click(retry)
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1].name).toBe('a.jpg')
    await act(async () => calls[1].resolve(response(5, 0.91)))
    expect(await screen.findByRole('region', { name: 'Detections' })).toBeInTheDocument()
    expect(screen.queryByText("Couldn't reach the model server")).not.toBeInTheDocument()
  })

  it('says what happened on a timeout', async () => {
    await open()
    await act(async () => calls[0].reject(new PredictError('timeout', 'x')))
    expect(await screen.findByText(/got no answer within 30 seconds/)).toBeInTheDocument()
  })

  describe('upload', () => {
    function fileOf(name: string, type: string, bytes = 100): File {
      const f = new File(['x'], name, { type })
      Object.defineProperty(f, 'size', { value: bytes })
      return f
    }
    const chooseFile = (file: File) => {
      const input = document.querySelector('input[type="file"]') as HTMLInputElement
      fireEvent.change(input, { target: { files: [file] } })
    }

    it('rejects a gif and a 12 MB file before sending anything', async () => {
      await open()
      fireEvent.click(screen.getByRole('button', { name: 'Upload' }))
      expect(screen.getByLabelText('Compare with ground truth')).toBeDisabled()

      chooseFile(fileOf('anim.gif', 'image/gif'))
      expect(await screen.findByText('anim.gif is not a JPG or PNG.')).toBeInTheDocument()
      chooseFile(fileOf('big.png', 'image/png', 12 * 1024 * 1024))
      expect(await screen.findByText('big.png is 12.0 MB. The limit is 10 MB.')).toBeInTheDocument()
      expect(calls).toHaveLength(1)
    })

    it('sends an accepted photo to the model', async () => {
      await open()
      fireEvent.click(screen.getByRole('button', { name: 'Upload' }))
      expect(calls[0].signal.aborted).toBe(true)
      chooseFile(fileOf('reef.jpg', 'image/jpeg'))
      expect(await screen.findByText(/press Predict to run MarineNet/)).toBeInTheDocument()
      expect(calls).toHaveLength(1)
      clickPredict()
      await waitFor(() => expect(calls).toHaveLength(2))
      expect(calls[1].name).toBe('reef.jpg')
      await act(async () => calls[1].resolve(response(5, 0.91)))
      expect(await screen.findByRole('region', { name: 'Detections' })).toBeInTheDocument()
    })

    it("shows the server's own message under the drop zone when it refuses the file", async () => {
      await open()
      fireEvent.click(screen.getByRole('button', { name: 'Upload' }))
      chooseFile(fileOf('reef.jpg', 'image/jpeg'))
      clickPredict()
      await waitFor(() => expect(calls).toHaveLength(2))
      await act(async () =>
        calls[1].reject(new PredictError('too-large', 'x', { detail: 'The image is larger than 10 MB.', status: 413 })),
      )
      expect(await screen.findByText('The image is larger than 10 MB.')).toBeInTheDocument()
      expect(screen.queryByText("Couldn't reach the model server")).not.toBeInTheDocument()
    })
  })

  describe('with motion', () => {
    afterEach(() => {
      vi.useRealTimers()
      vi.mocked(prefersReducedMotion).mockReturnValue(true)
    })

    it('scans while waiting, then reveals once the sweep is nearly done, then settles', async () => {
      vi.mocked(prefersReducedMotion).mockReturnValue(false)
      vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] })
      const { container } = render(<Predict />)
      const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
      const phases = () =>
        vi.mocked(drawScene).mock.calls.map((c) => (c[2] as DrawOptions).phase).filter((p, i, a) => p !== a[i - 1])

      await advance(50)
      clickPredict()
      await advance(100)
      expect(calls).toHaveLength(1)
      await act(async () => calls[0].resolve(response(5, 0.91)))

      await advance(500)
      expect(phases()).toEqual(['done', 'loading'])
      expect(container.querySelectorAll('.sk')).toHaveLength(7)
      expect(screen.getByText('Waiting for the model')).toBeInTheDocument()

      await advance(560)
      expect(phases()).toEqual(['done', 'loading', 'reveal'])
      expect(container.querySelectorAll('.sk')).toHaveLength(7)

      await advance(900)
      expect(phases()).toEqual(['done', 'loading', 'reveal', 'done'])
      expect(screen.getByRole('region', { name: 'Detections' })).toBeInTheDocument()
      expect(container.querySelectorAll('.sk')).toHaveLength(0)
    })
  })
})
