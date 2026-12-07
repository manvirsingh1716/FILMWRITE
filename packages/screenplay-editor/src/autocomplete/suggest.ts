import type { CharacterInfo } from '../docScan.js'
import { stripCharacterExtension } from '../docScan.js'

export interface CharacterSuggestion {
  /** The completion string to insert (uppercase display form) */
  label: string
  /** The base character identity (no V.O./O.S. suffix) */
  base: string
}

const SUGGESTION_EXTENSIONS = [
  '(V.O.)',
  '(O.S.)',
  "(CONT'D)",
  '(O.C.)',
  "(V.O.) (CONT'D)",
]

/**
 * Given the current typed query in a character node and the list of known
 * characters, return filtered suggestions.
 * Matching is case-insensitive on the base name.
 */
export function filterCharacterSuggestions(
  query: string,
  knownCharacters: CharacterInfo[],
): CharacterSuggestion[] {
  const q = stripCharacterExtension(query).trim()
  if (q.length === 0) return []

  const lower = q.toLowerCase()
  const seen = new Set<string>()
  const out: CharacterSuggestion[] = []

  for (const ch of knownCharacters) {
    if (ch.normalized === lower) continue // exact match — don't suggest self
    if (ch.name.toLowerCase().startsWith(lower) && !seen.has(ch.normalized)) {
      seen.add(ch.normalized)
      out.push({ label: ch.name, base: ch.name })
    }
  }

  // If the raw query ends with an extension hint like "V.O" offer base+ext completions
  const rawUpper = query.trim().toUpperCase()
  for (const ext of SUGGESTION_EXTENSIONS) {
    const bare = ext.replace(/[()]/g, '')
    if (rawUpper.endsWith(bare) || rawUpper.includes(bare)) {
      // query includes an extension — suggest full forms of matching chars
      for (const ch of knownCharacters) {
        const full = `${ch.name} ${ext}`
        if (full.toUpperCase().startsWith(rawUpper) && !seen.has(full.toLowerCase())) {
          seen.add(full.toLowerCase())
          out.push({ label: full, base: ch.name })
        }
      }
    }
  }

  return out.slice(0, 8)
}

/** Scene heading location suggestions filtered by query */
export function filterLocationSuggestions(
  query: string,
  knownLocations: string[],
): string[] {
  const q = query.trim()
  if (q.length === 0) return knownLocations.slice(0, 8)
  const lower = q.toLowerCase()
  return knownLocations.filter((loc) => loc.toLowerCase().includes(lower)).slice(0, 8)
}

export const TIMES_OF_DAY = [
  'DAY',
  'NIGHT',
  'DUSK',
  'DAWN',
  'CONTINUOUS',
  'LATER',
  'MOMENTS LATER',
]

export function filterTimeOfDaySuggestions(query: string): string[] {
  const q = query.trim().toUpperCase()
  if (q.length === 0) return TIMES_OF_DAY
  return TIMES_OF_DAY.filter((t) => t.startsWith(q))
}
