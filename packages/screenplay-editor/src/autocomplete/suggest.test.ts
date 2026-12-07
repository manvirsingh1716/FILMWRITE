import { describe, expect, it } from 'vitest'
import type { CharacterInfo } from '../docScan.js'
import {
  filterCharacterSuggestions,
  filterLocationSuggestions,
  filterTimeOfDaySuggestions,
} from './suggest.js'

const chars = (names: string[]): CharacterInfo[] =>
  names.map((name) => ({ name, normalized: name.toLowerCase(), firstPos: 0 }))

describe('filterCharacterSuggestions', () => {
  it('returns prefix matches, case-insensitive', () => {
    const known = chars(['MARA', 'MARK', 'JOHN'])
    expect(filterCharacterSuggestions('ma', known)).toEqual([
      { label: 'MARA', base: 'MARA' },
      { label: 'MARK', base: 'MARK' },
    ])
  })

  it('does not suggest an exact match (self)', () => {
    const known = chars(['MARA', 'MARK'])
    expect(filterCharacterSuggestions('mara', known)).toEqual([])
  })

  it('strips extensions from the query before matching', () => {
    const known = chars(['MARA'])
    expect(filterCharacterSuggestions('MARA V.O.', known)).toEqual([])
  })

  it('offers base+extension completions when the query includes one', () => {
    const known = chars(['MARA', 'JOHN'])
    const out = filterCharacterSuggestions('MARA (V.O.', known)
    expect(out.map((s) => s.label)).toContain('MARA (V.O.)')
    expect(out.every((s) => s.base === 'MARA')).toBe(true)
  })

  it('returns nothing for an empty query', () => {
    expect(filterCharacterSuggestions('  ', chars(['MARA']))).toEqual([])
  })
})

describe('filterLocationSuggestions', () => {
  it('returns all locations (max 8) on an empty query', () => {
    expect(filterLocationSuggestions('', ['HOUSE', 'CAR'])).toEqual(['HOUSE', 'CAR'])
  })

  it('filters by substring, case-insensitive', () => {
    expect(filterLocationSuggestions('ho', ['HOUSE', 'CAR'])).toEqual(['HOUSE'])
  })
})

describe('filterTimeOfDaySuggestions', () => {
  it('lists all times on empty query', () => {
    expect(filterTimeOfDaySuggestions('')).toHaveLength(7)
  })

  it('filters by prefix', () => {
    expect(filterTimeOfDaySuggestions('ni')).toEqual(['NIGHT'])
  })
})
