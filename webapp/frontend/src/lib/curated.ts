// Curated JODD-Seg test photos shipped as static files (written by scripts/export_curated.py).

export interface GtBox {
  /** 0-based class index (category id - 1), see CLASSES in classes.ts */
  label: number
  /** [x0, y0, x1, y1] in original image pixels */
  box: [number, number, number, number]
}

export interface CuratedImage {
  id: string
  /** photo file name, relative to data/curated/ */
  file: string
  /** 8-bit class map (0..19, 255 = background), relative to data/curated/ */
  gt_map: string
  width: number
  height: number
  gt_boxes: GtBox[]
}

export interface CuratedManifest {
  version: 1
  source: string
  classes: string[]
  images: CuratedImage[]
}

/** Resolve a file under the curated data folder, honoring the Vite base URL. */
export function curatedUrl(file: string): string {
  return `${import.meta.env.BASE_URL}data/curated/${file}`
}

let manifestPromise: Promise<CuratedManifest> | undefined

/** Fetch manifest.json once; later calls return the same promise. A failed fetch is retried next time. */
export function loadManifest(): Promise<CuratedManifest> {
  if (!manifestPromise) {
    manifestPromise = fetch(curatedUrl('manifest.json'))
      .then((res) => {
        if (!res.ok) throw new Error(`Could not load curated photos (${res.status})`)
        return res.json() as Promise<CuratedManifest>
      })
      .catch((err: unknown) => {
        manifestPromise = undefined
        throw err
      })
  }
  return manifestPromise
}
