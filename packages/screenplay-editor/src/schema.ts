import { Schema } from 'prosemirror-model'

export const screenplaySchema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    scene_heading: {
      group: 'block',
      content: 'inline*',
      attrs: {
        id: { default: null },
        sceneId: { default: null },
      },
      parseDOM: [{ tag: 'div[data-type="scene_heading"]' }],
      toDOM() {
        return ['div', { 'data-type': 'scene_heading' }, 0] as const
      },
    },
    action: {
      group: 'block',
      content: 'inline*',
      parseDOM: [{ tag: 'div[data-type="action"]' }],
      toDOM() {
        return ['div', { 'data-type': 'action' }, 0] as const
      },
    },
    character: {
      group: 'block',
      content: 'inline*',
      attrs: { characterId: { default: null } },
      parseDOM: [{ tag: 'div[data-type="character"]' }],
      toDOM() {
        return ['div', { 'data-type': 'character' }, 0] as const
      },
    },
    dialogue: {
      group: 'block',
      content: 'inline*',
      parseDOM: [{ tag: 'div[data-type="dialogue"]' }],
      toDOM() {
        return ['div', { 'data-type': 'dialogue' }, 0] as const
      },
    },
    parenthetical: {
      group: 'block',
      content: 'inline*',
      parseDOM: [{ tag: 'div[data-type="parenthetical"]' }],
      toDOM() {
        return ['div', { 'data-type': 'parenthetical' }, 0] as const
      },
    },
    transition: {
      group: 'block',
      content: 'inline*',
      parseDOM: [{ tag: 'div[data-type="transition"]' }],
      toDOM() {
        return ['div', { 'data-type': 'transition' }, 0] as const
      },
    },
    shot: {
      group: 'block',
      content: 'inline*',
      parseDOM: [{ tag: 'div[data-type="shot"]' }],
      toDOM() {
        return ['div', { 'data-type': 'shot' }, 0] as const
      },
    },
    section_heading: {
      group: 'block',
      content: 'inline*',
      attrs: { level: { default: 1 } },
      parseDOM: [{ tag: 'div[data-type="section_heading"]' }],
      toDOM() {
        return ['div', { 'data-type': 'section_heading' }, 0] as const
      },
    },
    text: { group: 'inline' },
  },
  marks: {
    bold: {
      parseDOM: [{ tag: 'strong' }, { tag: 'b' }],
      toDOM() {
        return ['strong', 0] as const
      },
    },
    italic: {
      parseDOM: [{ tag: 'em' }, { tag: 'i' }],
      toDOM() {
        return ['em', 0] as const
      },
    },
    underline: {
      parseDOM: [{ tag: 'u' }],
      toDOM() {
        return ['u', 0] as const
      },
    },
  },
})
