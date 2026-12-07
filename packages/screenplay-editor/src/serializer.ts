import type {
  ScreenplayDocument,
  ScreenplayNode,
  TextNode,
  TextMark,
} from '@framewright/screenplay-model'
import { SCREENPLAY_SCHEMA_VERSION } from '@framewright/screenplay-model'

/**
 * Serialize a Tiptap editor JSON document to the canonical ScreenplayDocument format.
 * The editor JSON and ScreenplayDocument are structurally identical for our schema,
 * so this is primarily a validation and schema-version tagging pass.
 */
export function serializeToScreenplay(editorJson: Record<string, unknown>): ScreenplayDocument {
  const content = editorJson['content'] as unknown[] | undefined
  const nodes: ScreenplayNode[] = (content ?? []).map((node) => {
    const n = node as Record<string, unknown>
    const attrs = n['attrs'] as Record<string, string | number | null> | undefined
    const result: ScreenplayNode = {
      type: n['type'] as ScreenplayNode['type'],
      content: ((n['content'] as unknown[] | undefined) ?? []).map((t) => {
        const textNode = t as Record<string, unknown>
        return {
          type: 'text' as const,
          text: textNode['text'] as string,
          marks: ((textNode['marks'] as unknown[] | undefined) ?? []).map((m) => {
            const mark = m as Record<string, unknown>
            return { type: mark['type'] as TextMark['type'] }
          }),
        } satisfies TextNode
      }),
    }
    if (attrs !== undefined) {
      result.attrs = attrs
    }
    return result
  })
  return {
    type: 'doc',
    schemaVersion: SCREENPLAY_SCHEMA_VERSION,
    content: nodes,
  }
}

/**
 * Deserialize a ScreenplayDocument back to the format Tiptap's setContent() expects.
 */
export function deserializeFromScreenplay(doc: ScreenplayDocument): Record<string, unknown> {
  return {
    type: 'doc',
    content: doc.content.map((node) => ({
      type: node.type,
      attrs: node.attrs,
      content: (node.content ?? []).map((t) => ({
        type: 'text',
        text: t.text,
        marks: t.marks?.map((m) => ({ type: m.type })),
      })),
    })),
  }
}
