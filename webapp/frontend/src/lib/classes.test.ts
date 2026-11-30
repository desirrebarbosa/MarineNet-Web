import { BACKGROUND, CLASSES, CLASS_COLORS } from './classes'

describe('classes', () => {
  it('has 20 classes and 20 colors', () => {
    expect(CLASSES).toHaveLength(20)
    expect(CLASS_COLORS).toHaveLength(20)
  })

  it('uses valid hex colors', () => {
    for (const c of CLASS_COLORS) expect(c).toMatch(/^#[0-9A-Fa-f]{6}$/)
  })

  it('has unique class names and colors', () => {
    expect(new Set(CLASSES).size).toBe(20)
    expect(new Set(CLASS_COLORS).size).toBe(20)
  })

  it('uses 255 for background', () => {
    expect(BACKGROUND).toBe(255)
  })
})
