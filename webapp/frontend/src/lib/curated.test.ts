/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CLASSES } from './classes'
import { curatedUrl, loadManifest, type CuratedManifest } from './curated'

const dir = resolve(__dirname, '../../public/data/curated')
const manifest = JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf-8')) as CuratedManifest

describe('committed curated manifest', () => {
  it('is version 1 with the 20 classes in CLASSES order', () => {
    expect(manifest.version).toBe(1)
    expect(manifest.classes).toHaveLength(20)
    expect(manifest.classes).toEqual([...CLASSES])
  })

  it('lists about 20 images with unique ids', () => {
    expect(manifest.images.length).toBeGreaterThanOrEqual(10)
    expect(manifest.images.length).toBeLessThanOrEqual(20)
    expect(new Set(manifest.images.map((i) => i.id)).size).toBe(manifest.images.length)
  })

  it('has every referenced file on disk', () => {
    for (const img of manifest.images) {
      expect(existsSync(resolve(dir, img.file)), img.file).toBe(true)
      expect(existsSync(resolve(dir, img.gt_map)), img.gt_map).toBe(true)
    }
  })

  it('has GT PNGs that are 8-bit grayscale at the image size', () => {
    for (const img of manifest.images) {
      const png = readFileSync(resolve(dir, img.gt_map))
      expect(png.subarray(1, 4).toString('ascii')).toBe('PNG')
      expect(png.readUInt32BE(16), img.id).toBe(img.width)
      expect(png.readUInt32BE(20), img.id).toBe(img.height)
      expect(png[24], 'bit depth').toBe(8)
      expect(png[25], 'colour type (grayscale)').toBe(0)
    }
  })

  it('keeps boxes inside the image with valid labels', () => {
    for (const img of manifest.images) {
      expect(img.width).toBeGreaterThan(0)
      expect(img.height).toBeGreaterThan(0)
      for (const { label, box } of img.gt_boxes) {
        const [x0, y0, x1, y1] = box
        expect(Number.isInteger(label) && label >= 0 && label < CLASSES.length, `${img.id} label`).toBe(true)
        expect(x0, img.id).toBeGreaterThanOrEqual(0)
        expect(y0, img.id).toBeGreaterThanOrEqual(0)
        expect(x1, img.id).toBeGreaterThan(x0)
        expect(y1, img.id).toBeGreaterThan(y0)
        expect(x1, img.id).toBeLessThanOrEqual(img.width)
        expect(y1, img.id).toBeLessThanOrEqual(img.height)
      }
    }
  })

  it('covers every class at least once', () => {
    const seen = new Set(manifest.images.flatMap((i) => i.gt_boxes.map((b) => b.label)))
    expect(seen.size).toBe(CLASSES.length)
  })
})

describe('curatedUrl / loadManifest', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('resolves files under the base URL', () => {
    expect(curatedUrl('a.jpg')).toBe(`${import.meta.env.BASE_URL}data/curated/a.jpg`)
  })

  it('fetches the manifest once and memoizes it', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(manifest)))
    vi.stubGlobal('fetch', fetchMock)
    const [a, b] = await Promise.all([loadManifest(), loadManifest()])
    expect(a).toBe(b)
    expect(await loadManifest()).toBe(a)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(curatedUrl('manifest.json'))
  })
})
