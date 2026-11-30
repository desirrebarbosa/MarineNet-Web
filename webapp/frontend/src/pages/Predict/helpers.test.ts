import { panesFor } from './panes'
import { fileStem, validateUpload } from './upload'

describe('panesFor', () => {
  it('has one pane for Combined, Detection and Segmentation', () => {
    for (const mode of ['combined', 'det', 'seg'] as const) {
      const panes = panesFor(mode, false)
      expect(panes).toHaveLength(1)
      expect(panes[0].label).toBeNull()
      expect(panes[0].view).toBe(mode)
    }
  })

  it('has Detection and Segmentation panes side by side', () => {
    expect(panesFor('split', false).map((p) => p.label)).toEqual(['Detection', 'Segmentation'])
  })

  it('compares the prediction with ground truth in the current mode', () => {
    const panes = panesFor('seg', true)
    expect(panes.map((p) => [p.label, p.gt, p.view])).toEqual([
      ['Prediction', false, 'seg'],
      ['Ground truth', true, 'seg'],
    ])
  })

  it('makes a 2x2 grid for side by side with compare', () => {
    expect(panesFor('split', true).map((p) => p.label)).toEqual([
      'Prediction · Detection',
      'Prediction · Segmentation',
      'Ground truth · Detection',
      'Ground truth · Segmentation',
    ])
    expect(new Set(panesFor('split', true).map((p) => p.key)).size).toBe(4)
  })
})

describe('validateUpload', () => {
  const file = (name: string, type: string, size: number) => ({ name, type, size })
  it('accepts JPG and PNG up to 10 MB', () => {
    expect(validateUpload(file('a.jpg', 'image/jpeg', 1000))).toBeNull()
    expect(validateUpload(file('a.png', 'image/png', 10 * 1024 * 1024))).toBeNull()
  })
  it('rejects other types', () => {
    expect(validateUpload(file('a.gif', 'image/gif', 1000))).toBe('a.gif is not a JPG or PNG.')
    expect(validateUpload(file('a.pdf', 'application/pdf', 1000))).toBe('a.pdf is not a JPG or PNG.')
  })
  it('rejects files over 10 MB with their size', () => {
    expect(validateUpload(file('big.jpg', 'image/jpeg', 12 * 1024 * 1024))).toBe('big.jpg is 12.0 MB. The limit is 10 MB.')
  })
  it('falls back to the extension when the type is empty', () => {
    expect(validateUpload(file('a.JPG', '', 10))).toBeNull()
    expect(validateUpload(file('a.gif', '', 10))).toBe('a.gif is not a JPG or PNG.')
  })
})

describe('fileStem', () => {
  it('drops the extension and unsafe characters', () => {
    expect(fileStem('reef photo (1).jpg')).toBe('reef_photo_1_')
    expect(fileStem('2K0764.png')).toBe('2K0764')
  })
})
