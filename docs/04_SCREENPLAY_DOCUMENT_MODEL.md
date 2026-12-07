# 04 — Screenplay Document Model

## 1. Core rule

A screenplay is a structured semantic document, not arbitrary HTML and not a collection of visually styled paragraphs.

The editor schema and persisted format must distinguish screenplay element types. The PDF renderer and interchange adapters consume the same canonical structure.

## 2. Required node types

P0 node types:

- `screenplay` — document root.
- `scene_heading`
- `action`
- `character`
- `dialogue`
- `parenthetical`
- `transition`
- `shot`
- `section_heading` — optional outline/act heading.
- `page_break` — explicit user-authored break only if supported safely.
- `title_page_field` — title page data should preferably be separate structured metadata.

Do not represent all screenplay elements as generic paragraphs with CSS classes.

## 3. Node attributes

Potential attributes:
- `id`: stable UUID for nodes that need references.
- `sceneId`: stable ID for scene headings.
- `characterId`: optional stable reference for character cues.
- `elementType`: only if required by the schema; avoid redundant attributes.
- `revisionId` or revision metadata only when revision functionality is implemented.
- `sourceMetadata`: optional import provenance, not required for ordinary editing.

Do not generate a new scene ID every time the document is parsed or saved. IDs must survive edits, serialization, reload, and reordering.

## 4. Example conceptual representation

This is illustrative JSON, not a final mandated wire format:

```json
{
  "schemaVersion": 1,
  "type": "screenplay",
  "content": [
    {
      "type": "scene_heading",
      "attrs": {
        "id": "stable-node-id",
        "sceneId": "stable-scene-id"
      },
      "content": [
        { "type": "text", "text": "INT. ABANDONED HOUSE - NIGHT" }
      ]
    },
    {
      "type": "action",
      "content": [
        { "type": "text", "text": "Manvir enters the room." }
      ]
    },
    {
      "type": "character",
      "attrs": { "characterId": "stable-character-id" },
      "content": [
        { "type": "text", "text": "MANVIR" }
      ]
    },
    {
      "type": "dialogue",
      "content": [
        { "type": "text", "text": "Is anybody here?" }
      ]
    }
  ]
}
```

The actual ProseMirror JSON schema must be validated and versioned. Never assume this example is sufficient for all screenplay semantics.

## 5. Text marks and inline content

Support normal text and basic inline formatting only where screenplay conventions and interchange formats allow it. Preserve emphasis/underline/other supported marks through import/export where possible.

Do not permit arbitrary pasted HTML to introduce scripts, unsafe attributes, or uncontrolled layout.

## 6. Scenes and characters

A scene is identified by a scene-heading node and stable `sceneId`. Scene metadata can be indexed in SQLite for fast navigation, but the document remains canonical.

A character cue can be associated with a stable character entity. Character records may include:
- Stable ID.
- Canonical display name.
- Known aliases/variants.
- First-appearance metadata (derived).
- Notes (P1).

Do not automatically merge two character names merely because they look similar. Offer suggestions and let the writer decide.

Scene metadata such as INT/EXT, location, and time of day should be parsed conservatively. Preserve the original heading text even if parsing is incomplete.

## 7. Schema versioning

- Every serialized document has a schema version.
- Migrations must be deterministic and tested with fixtures.
- Unknown future schema versions must not be overwritten.
- Keep migration code separate from ordinary editor normalization.
- Preserve unknown supported metadata where feasible.

## 8. Serialization requirements

- Round-trip serialization must preserve text, element type, stable IDs, supported marks and relevant metadata.
- Serialization must not depend on editor DOM.
- Never persist rendered HTML as the sole source of truth.
- Add fixtures for empty documents, long dialogue, dual dialogue if supported, multiline action, parentheticals, transitions, Unicode text and imported documents.
