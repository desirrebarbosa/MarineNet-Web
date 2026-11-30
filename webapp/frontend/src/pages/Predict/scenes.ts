import type { Scene } from '../../lib/render'
import type { Photo, RunResult } from './useRun'

const FALLBACK = { width: 480, height: 360 }

/** What a pane draws: the model's output (`gt` false) or the ground truth. */
export function buildScene(photo: Photo | null, result: RunResult | null, gt: boolean): Scene {
  const size = result?.response.image ?? (photo && photo.width ? photo : FALLBACK)
  return {
    image: photo?.image ?? null,
    width: size.width,
    height: size.height,
    map: gt ? (photo?.gt?.map ?? null) : (result?.map ?? null),
    boxes: gt ? (photo?.gt?.boxes ?? []) : (result?.boxes ?? []),
    names: gt ? undefined : result?.names,
  }
}
