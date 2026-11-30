import { parseHash } from './router'

describe('parseHash', () => {
  it.each([
    ['#home', 'home'],
    ['#predict', 'predict'],
    ['#performance', 'performance'],
    ['#about', 'about'],
    ['#/about', 'about'],
    ['#ABOUT', 'about'],
  ])('maps %s to %s', (hash, route) => {
    expect(parseHash(hash)).toBe(route)
  })

  it('maps an empty hash to home', () => {
    expect(parseHash('')).toBe('home')
    expect(parseHash('#')).toBe('home')
  })

  it('maps an unknown hash to home', () => {
    expect(parseHash('#nope')).toBe('home')
    expect(parseHash('#predict/extra')).toBe('home')
  })
})
