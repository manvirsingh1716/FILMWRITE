# ADR-004: printpdf Crate for PDF Rendering

- **Status:** Accepted
- **Date:** 2024-11
- **Decision owners:** Engineering

## Context

PDF export is a P0 requirement. The exported PDF must have:
- Correct US Letter page dimensions (8.5 × 11 inches).
- Courier Prime 12pt embedded font.
- Professional screenplay margins and element indentation.
- Correct page numbering.
- Dialogue continuation across pages.
- No dependency on a browser engine, headless Chrome, or external tools.

The PDF renderer must be independent of the editor DOM. The canonical document model is the input, not rendered HTML.

## Options considered

1. **printpdf** — Pure Rust PDF generation, no external tools, font embedding, explicit coordinates.
2. **wkhtmltopdf / headless Chromium** — HTML-to-PDF conversion; requires external system binary, unreliable positioning.
3. **cairo + pango** — C library, FFI overhead, complex dependency.
4. **LaTeX** — Requires a LaTeX installation; not acceptable as a dependency.
5. **lopdf** — Low-level PDF manipulation in Rust; would require building the full layout engine from scratch on top.

## Decision

Use **printpdf** for PDF generation.

Rationale:
- Pure Rust, no external binaries required.
- Explicit page coordinates and font embedding match the requirements.
- Text is placed at absolute positions (points), which is correct for a pagination algorithm that measures line wrapping in physical units.
- Courier Prime (TTF) can be embedded via `printpdf`'s font embedding API.

The PDF renderer will implement a dedicated layout/pagination pass that:
1. Takes the canonical document as input.
2. Measures line wrapping per element type using the font metrics.
3. Places text at calculated coordinates using physical units (points).
4. Handles page breaks, dialogue continuation, and character cue orphan prevention.

## Consequences

**Benefits:**
- No runtime dependencies beyond the Rust binary.
- Full control over text placement and page geometry.
- Font embedding is deterministic and testable.

**Trade-offs:**
- The pagination algorithm must be implemented from scratch — it is the most complex single task in Phase 1.
- Font metrics for line wrapping must be computed manually or via a font metrics library.
- PDF visual regression tests are required to catch layout regressions.

## Validation

- PDF fixture suite: short script, 120-page script, dialogue crossing page boundary, character cue at page bottom, long action paragraph, Unicode text.
- Editor page view and PDF output agree on margins, font size, and line counts per page.
- PDF opens correctly in standard PDF viewers (Evince, Adobe Reader, Chrome PDF viewer).
