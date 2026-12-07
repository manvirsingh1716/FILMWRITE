import type { Node as ProseMirrorNode } from 'prosemirror-model'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface SceneInfo {
  /** Stable scene ID from the node's attrs.sceneId */
  sceneId: string
  /** The raw text of the scene heading */
  heading: string
  /** ProseMirror document position of the start of this node */
  pos: number
  /** Sequential 1-based index */
  index: number
}

export interface CharacterInfo {
  /** Canonical display name (uppercased text, no extensions like V.O./O.S.) */
  name: string
  /** Lowercase normalized form for deduplication */
  normalized: string
  /** First position in the document where this character appears */
  firstPos: number
}

// Known character extension suffixes to strip when building canonical names
const CHAR_EXTENSIONS = ['V.O.', 'O.S.', 'O.S', 'V.O', "CONT'D", 'CONT_D', 'O.C.']

// ─── Scene extraction ─────────────────────────────────────────────────────────

/**
 * Extract all scene headings from a ProseMirror document node.
 * Returns them in document order.
 */
export function extractScenes(doc: ProseMirrorNode): SceneInfo[] {
  const scenes: SceneInfo[] = []
  let index = 1

  doc.forEach((node, offset) => {
    if (node.type.name === 'scene_heading') {
      const heading = node.textContent.trim()
      const sceneId = (node.attrs as Record<string, unknown>)['sceneId'] as string | undefined
      scenes.push({
        sceneId: sceneId ?? `scene-${String(offset)}`,
        heading: heading.length > 0 ? heading : '(unnamed scene)',
        pos: offset,
        index: index++,
      })
    }
  })

  return scenes
}

// ─── Character extraction ──────────────────────────────────────────────────────

/**
 * Extract unique character names from all character cue nodes in the document.
 * Strips known extensions (V.O., O.S., CONT'D) and deduplicates case-insensitively.
 * Returns characters ordered by first appearance.
 */
export function extractCharacters(doc: ProseMirrorNode): CharacterInfo[] {
  const seen = new Map<string, CharacterInfo>()

  doc.forEach((node, offset) => {
    if (node.type.name === 'character') {
      const raw = node.textContent.trim()
      if (raw.length === 0) return
      const canonical = stripCharacterExtension(raw)
      const normalized = canonical.toLowerCase()
      if (!seen.has(normalized)) {
        seen.set(normalized, { name: canonical, normalized, firstPos: offset })
      }
    }
  })

  return Array.from(seen.values())
}

/**
 * Remove known extensions from a character name.
 * "MARA V.O." → "MARA"
 * "JOHN CONT'D" → "JOHN"
 */
export function stripCharacterExtension(raw: string): string {
  let result = raw.trim()
  for (const ext of CHAR_EXTENSIONS) {
    if (
      result.toUpperCase().endsWith(' ' + ext) ||
      result.toUpperCase().endsWith('(' + ext + ')')
    ) {
      result = result.slice(0, result.length - ext.length - 1).trim()
      result = result.replace(/\s*\($/, '').trim()
    }
  }
  return result.trim()
}

// ─── Location / time-of-day extraction for scene heading suggestions ──────────

export interface SceneHeadingParts {
  prefix: 'INT.' | 'EXT.' | 'INT./EXT.' | null
  location: string
  timeOfDay: string
}

const SCENE_PREFIXES = ['INT./EXT.', 'INT.', 'EXT.', 'I/E.'] as const

const KNOWN_TIMES_OF_DAY = ['DAY', 'NIGHT', 'DUSK', 'DAWN', 'CONTINUOUS', 'LATER', 'MOMENTS LATER']

/**
 * Parse a scene heading string into its component parts.
 * "INT. HOUSE - NIGHT" → { prefix: "INT.", location: "HOUSE", timeOfDay: "NIGHT" }
 * Returns best-effort parse; tolerant of unusual formats.
 */
export function parseSceneHeading(text: string): SceneHeadingParts {
  const upper = text.trim().toUpperCase()
  let prefix: SceneHeadingParts['prefix'] = null
  let rest = upper

  for (const p of SCENE_PREFIXES) {
    if (rest.startsWith(p)) {
      prefix = p as SceneHeadingParts['prefix']
      rest = rest.slice(p.length).trim()
      break
    }
  }

  // Split on last " - " to get time of day
  const dashIdx = rest.lastIndexOf(' - ')
  let location = rest
  let timeOfDay = ''

  if (dashIdx !== -1) {
    location = rest.slice(0, dashIdx).trim()
    timeOfDay = rest.slice(dashIdx + 3).trim()
  }

  return { prefix, location, timeOfDay }
}

/**
 * Extract unique location strings from all scene headings.
 */
export function extractLocations(doc: ProseMirrorNode): string[] {
  const seen = new Set<string>()
  const locations: string[] = []

  doc.forEach((node) => {
    if (node.type.name === 'scene_heading') {
      const { location } = parseSceneHeading(node.textContent)
      if (location.length > 0 && !seen.has(location)) {
        seen.add(location)
        locations.push(location)
      }
    }
  })

  return locations
}

export { KNOWN_TIMES_OF_DAY }
