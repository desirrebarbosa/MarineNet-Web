
export interface GtBox {
  label: number
  box: [number, number, number, number]
}

export interface CuratedImage {
  id: string
  file: string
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

export function curatedUrl(file: string): string {
  return `${import.meta.env.BASE_URL}data/curated/${file}`
}

let manifestPromise: Promise<CuratedManifest> | undefined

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
