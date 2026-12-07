/**
 * screenplay-model — Domain types for FRAMEWRIGHT screenplay documents.
 *
 * These types define the canonical ProseMirror JSON structure for screenplay documents.
 * They are shared between the editor (TypeScript) and form the contract for
 * serialization to/from SQLite.
 */

export const SCREENPLAY_SCHEMA_VERSION = 1

export type ScreenplayElementType =
  | 'scene_heading'
  | 'action'
  | 'character'
  | 'dialogue'
  | 'parenthetical'
  | 'transition'
  | 'shot'
  | 'section_heading'

export interface TextMark {
  type: 'bold' | 'italic' | 'underline'
}

export interface TextNode {
  type: 'text'
  text: string
  marks?: TextMark[]
}

export interface ScreenplayNode {
  type: ScreenplayElementType
  attrs?: Record<string, string | number | null>
  content?: TextNode[]
}

export interface ScreenplayDocument {
  type: 'doc'
  schemaVersion: number
  content: ScreenplayNode[]
}

/** Create an empty screenplay document with one empty action node. */
export function createEmptyScreenplay(): ScreenplayDocument {
  return {
    type: 'doc',
    schemaVersion: SCREENPLAY_SCHEMA_VERSION,
    content: [
      {
        type: 'action',
        content: [],
      },
    ],
  }
}

/** Count words in a screenplay document. */
export function wordCount(doc: ScreenplayDocument): number {
  let count = 0
  for (const node of doc.content) {
    for (const textNode of node.content ?? []) {
      count += textNode.text
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 0).length
    }
  }
  return count
}
