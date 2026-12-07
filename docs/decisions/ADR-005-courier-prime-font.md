# ADR-005: Courier Prime as the Bundled Screenplay Font

- **Status:** Accepted
- **Date:** 2024-11
- **Decision owners:** Engineering

## Context

Professional screenplay formatting requires a monospaced Courier-family 12-point font. The font must be:
- Bundled with the application (not fetched from the network).
- Licensed for redistribution in a commercial application.
- Visually appropriate for screenplay output.
- Available in Regular, Bold, Italic, and Bold Italic weights.
- Compatible with the PDF renderer's font embedding.

## Options considered

1. **Courier Prime** — Designed for screenplays by Quote-Unquote Apps, SIL OFL 1.1. Free redistribution.
2. **Liberation Mono** — System font on many Linux systems, Red Hat license (OFL compatible). Acceptable metrics but not screenplay-specific.
3. **Nimbus Mono PS** — URW OFL font, PostScript roots. Available system-wide on Ubuntu.
4. **Courier New** — System font, not redistributable. Cannot be bundled.
5. **Courier** — Similar redistribution issues.

## Decision

Use **Courier Prime** by Quote-Unquote Apps, licensed under SIL OFL 1.1.

Source: https://github.com/quoteunquoteapps/CourierPrime

Rationale:
- Specifically designed for screenplay writing.
- SIL OFL 1.1 permits embedding in applications and redistribution.
- Available in all four required weights.
- Widely used in open-source screenplay tools (Fountain apps, etc.).
- Looks correct at 12pt for US Letter screenplay output.

Font files are stored in `apps/desktop/public/fonts/` for the web renderer and will also be loaded for the PDF renderer in Milestone 4.

## Consequences

**Benefits:**
- No network request for the font.
- Consistent rendering between the editor and exported PDF.
- Professional screenplay appearance.

**Trade-offs:**
- Must verify that font metrics produce correct line wrapping at 12pt Courier Prime (approximately 10 characters per inch for a 60-character dialogue line).
- Font files add ~300 KB to the application bundle.
- If the font is updated, the pagination algorithm may need adjustment.

## Validation

- Font loads correctly in the Tauri WebView on Linux.
- `@font-face` declarations cover all 4 weights/styles.
- PDF export embeds the font correctly and text is searchable.
- Printed output matches the reference screenplay format measurements in `docs/06_FORMATTING_PAGINATION_EXPORT.md`.
