import type { PredictResponse } from '../../lib/api'
import { drawScene } from '../../lib/render'
import type { View } from '../../lib/render'
import type { Mode } from './panes'
import { buildScene } from './scenes'
import type { Photo, RunResult } from './useRun'

export type ResultsSource = 'curated' | 'upload'

export function resultsJson(response: PredictResponse, source: ResultsSource, threshold: number) {
  return {
    ...response,
    segmentation: { pixel_share: response.segmentation?.pixel_share ?? [] },
    source,
    threshold,
  }
}

function save(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadJson(
  photo: Photo,
  result: RunResult,
  source: ResultsSource,
  threshold: number,
): string {
  const filename = `${photo.id}_marinenet.json`
  const text = JSON.stringify(resultsJson(result.response, source, threshold), null, 2)
  save(new Blob([text], { type: 'application/json' }), filename)
  return filename
}

export function downloadOverlay(
  photo: Photo,
  result: RunResult,
  opts: { mode: Mode; threshold: number; opacity: number; only: number | null },
): Promise<string> {
  const filename = `${photo.id}_marinenet.png`
  const view: View = opts.mode === 'split' ? 'combined' : opts.mode
  const canvas = document.createElement('canvas')
  drawScene(canvas, buildScene(photo, result, false), {
    view,
    opacity: opts.opacity,
    threshold: opts.threshold,
    only: opts.only,
    phase: 'done',
    scale: 1,
  })
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not create the PNG.'))
        return
      }
      save(blob, filename)
      resolve(filename)
    }, 'image/png')
  })
}
