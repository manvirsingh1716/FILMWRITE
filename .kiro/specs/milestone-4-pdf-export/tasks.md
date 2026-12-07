# Implementation Plan: milestone-4-pdf-export

## Overview

Milestone 4 adds the print pipeline to FRAMEWRIGHT: physical page geometry, a Rust pagination engine (parse → layout → paginate), title page, page numbering, PDF rendering via printpdf, Tauri export/count/preview commands with atomic writes, and the frontend Export dialog and Print preview. All layout lives in Rust pure-domain modules; the frontend only renders coordinates returned by `preview_pages`.

## Tasks

- [x] 1. Set up PDF module structure, geometry, and font resources
  - [x] 1.1 Create `src-tauri/src/infrastructure/pdf/` module with `mod.rs` re-exports and empty submodule files (parse, geometry, layout, paginate, title_page, render)
    - Add `pub mod pdf;` wiring in `infrastructure/mod.rs`
    - _Requirements: Design §Components 1–5_
  - [x] 1.2 Implement `geometry.rs` with `PageGeometry` constants (612×792 pt, margins, 7.2 pt char width, 55 lines, page-number coordinates) and the per-element X/column-width table accessor
    - Unit test: line-budget arithmetic `72.0 + 54.0 * 12.0 + 72.0 == 792.0`
    - Unit test: element column widths sum correctly within paper width
    - _Requirements: Design §Page geometry, §Per-element layout table; Properties 1, 2_
  - [x] 1.3 Copy Courier Prime TTFs (Regular, Bold, Italic, BoldItalic) plus `OFL.txt` from `apps/desktop/public/fonts/` to `src-tauri/resources/fonts/` and add a build-script byte-identity check against the public copies
    - Add `build.rs` step (or extend existing) verifying identity; test fails on divergence
    - _Requirements: Design §PDF renderer (fonts), §Dependencies_

- [x] 2. Parse ScreenplayDocument JSON into LayoutDoc
  - [x] 2.1 Implement `parse.rs`: `parse_screenplay(&str) -> Result<LayoutDoc, AppError>`, `ElementType`, `Span`, `FontVariant` (mark mapping bold/italic), `character_name` capture, `section_heading` filtering, defensive unknown-node warnings
    - Serialization input is the same shape as `packages/screenplay-model`; never mutate input
    - _Requirements: Design §Component 1, §Data models (parse); Property 7_
  - [x] 2.2 Unit tests for parse: valid document, malformed JSON (AppError::Validation with node path), unknown node types warn, section_heading dropped silently, mark combinations map to all four FontVariants
    - _Requirements: Design §Error handling (malformed contentJson)_
  - [ ]* 2.3 Property test: for any well-formed ScreenplayDocument JSON, parse never mutates input bytes and every non-section content node appears in `LayoutDoc` (Property 7)
    - **Property 7: Pipeline never mutates input document**
    - **Validates: Design §Data models, §Correctness Properties 7**

- [x] 3. Layout engine: wrapping and stream assembly
  - [x] 3.1 Implement `layout.rs`: `wrap_element` (greedy styled-span wrap, space-boundary tokens, hyphen-break overflow with warning), `build`/`build_stream` with blank-line spacing rules, dialogue-composite grouping via `block_id`, transition right-alignment, render-time uppercasing, `LayoutLine`/`LineKind` emission
    - _Requirements: Design §Layout algorithm; Properties 2, 7_
  - [x] 3.2 Unit tests: 60-char action wraps at exactly 60; dialogue at 35; single over-long word hyphen-breaks with warning; line concatenation equals input text; first element has no leading blank; composite spacing 0-blank rules
    - _Requirements: Design §Layout algorithm (wrap invariants)_
  - [ ]* 3.3 Property test: wrap invariants — for all generated span inputs, no line exceeds `max_chars` except single-word overflow, and concatenation of wrapped lines equals the input text (Property 2, 7)
    - **Property 2: Text fits column width (chars × 7.2 ≤ column width)**
    - **Validates: Design §Correctness Properties 2, §Layout algorithm**

- [ ] 4. Pagination engine
  - [~] 4.1 Implement `paginate.rs`: 55-line page filling, `min_follow_lines`, `start_keep`, unsplittable blocks (scene heading/shot/transition), dialogue composite splitting with `(MORE)`/`NAME (CONT'D)`, action widow control, page-start blank dropping, `assign_page_numbers` (page 1 unnumbered, `"{n}."` for n ≥ 2), `PaginationResult`
    - Ensure termination: rollback per composite at most once (liveness check)
    - _Requirements: Design §Pagination algorithm, §Dialogue continuation details, §Scene heading spacing; Properties 1, 3, 4, 5, 8_
  - [~] 4.2 Golden unit tests: heading at line 54 moves to next page (leading blank dropped); character cue near bottom moves; dialogue split at line 53 inserts `(MORE)` + `(CONT'D)` with ≥2 lines each side; exact 55-line fill; no page starts with blank; determinism (same stream → identical pages); adversarial 100-line dialogue and 200-line action terminate
    - _Requirements: Design §Testing strategy (paginate golden tests)_
  - [ ]* 4.3 Property test: page capacity — every page's content lines ≤ 55 and every stream line placed exactly once except dropped page-boundary blanks (Property 1)
    - **Property 1: Page capacity ≤ 55 lines, no dropped lines**
    - **Validates: Design §Correctness Properties 1, §Testing (total-height invariant)**
  - [ ]* 4.4 Property test: page-bottom safety — no page ends with a scene heading, character cue, or unterminated parenthetical; every dialogue split has exactly one `(MORE)` and one `(CONT'D)` pair with ≥2 dialogue lines on each side (Property 3, 4)
    - **Property 3/4: Block-start keep-together and dialogue continuation markers**
    - **Validates: Design §Correctness Properties 3, 4**
  - [ ]* 4.5 Property test: pagination determinism — `paginate(s) == paginate(s)` under structural equality for generated streams (Property 5)
    - **Property 5: Pagination is deterministic**
    - **Validates: Design §Correctness Properties 5_

- [ ] 5. Title page renderer
  - [ ] 5.1 Implement `title_page.rs`: `render(&TitlePageData, &PageGeometry) -> Option<Page>` with centered uppercase underlined title (wraps at 60 chars, baselines shift), "Written by"/author block 2 lines below last title line, bottom-anchored contact (left, x=108) and draft/date (right, x=540) band; `None` when all fields empty; `number: 0`, unnumbered
    - _Requirements: Design §Title page; Property 8_
  - [~] 5.2 Unit tests: all-empty fields → `None`; long title wrapping pushes baselines; each optional field renders only when non-empty; baseline arithmetic
    - _Requirements: Design §Testing strategy (title_page)_

- [ ] 6. PDF renderer
  - [~] 6.1 Add `printpdf = "0.7"` and dev-dependency `lopdf = "0.35"` to `src-tauri/Cargo.toml`; embed fonts via `include_bytes!`
    - _Requirements: Design §Dependencies_
  - [~] 6.2 Implement `render.rs`: `render(pages, title, geom) -> Result<Vec<u8>, AppError>` — bottom-left origin conversion (`y_pdf = paper_h - y_from_top`), per-span x offsets (chars-before × 7.2), 12 pt Courier, page numbers, 0.5 pt underline for the title, geometry-only placement (no layout logic)
    - _Requirements: Design §PDF renderer; Properties 2, 8_
  - [~] 6.3 Integration test: parse→paginate→render emits bytes starting with `%PDF`; `lopdf` asserts page count equals screenplay pages + title page when present; empty document yields a single blank page
    - _Requirements: Design §Testing strategy (integration)_
  - [ ]* 6.4 Property test: exported bytes always start with `%PDF` and page count equals `pages.len() + title_count` (Property 8 partially, render postcondition)
    - **Property 8: Page numbering — pages 2..N carry "{n}."; page 1 and title page none**
    - **Validates: Design §Correctness Properties 8, §PDF renderer postconditions**

- [ ] 7. Export command with atomic write
  - [~] 7.1 Create `commands/export.rs`: `export_pdf` (orchestrating parse→layout→paginate→render, temp file `{path}.tmp-{uuid}` + fsync + rename, Drop-guard cleanup on failure, `update_document_page_count`, `durationMs`), plus `count_pages` and `preview_pages` sharing the pure pipeline (preview returns `PlacedLine`s + geometry constants)
    - Register all three commands in `lib.rs`
    - _Requirements: Design §Component 6, §Atomic write and export command; Property 6_
  - [~] 7.2 Integration tests (tempdir): successful export writes valid PDF; injected write failure leaves no `.tmp-*` residue and original file untouched; unwritable path maps to `AppError::Io`
    - _Requirements: Design §Error handling table_
  - [ ]* 7.3 Property test: no `.tmp-*` file remains after any `export_pdf` return path (success or failure) (Property 6)
    - **Property 6: Atomic write — success reported only after rename**
    - **Validates: Design §Correctness Properties 6_

- [ ] 8. PDF QA fixture suite
  - [~] 8.1 Generate synthetic fixtures in `tests/fixtures/`: short script; 120-page script; long dialogue crossing a page boundary; cue near page bottom; parenthetical near boundary; long action; many headings; Unicode/typographic punctuation; empty title-page fields — each with expected page count and expected `(MORE)` positions; tests assert both
    - Include timing assertion: pagination of the 120-page fixture < 100 ms
    - _Requirements: Design §Testing strategy (PDF QA fixture suite); Properties 1, 4_

- [~] 9. Checkpoint — backend pipeline complete
  - Ensure `cargo test` and `cargo clippy` pass, ask the user if questions arise.

- [ ] 10. IPC contracts and frontend plumbing
  - [~] 10.1 Add `shared-contracts` schemas/TS types: `TitlePageData`, `ExportPdfRequest/Result`, `CountPagesRequest/Result`, `PreviewPagesResult` (pages of placed lines + geometry constants), with Zod validation
    - _Requirements: Design §IPC contracts_
  - [~] 10.2 Extend `lib/tauri.ts` with typed wrappers `exportPdf`, `countPages`, `previewPages` invoking the new commands
    - _Requirements: Design §Component 6, §IPC contracts_
  - [ ]* 10.3 Unit tests (vitest) for contract validation: malformed payloads rejected, well-formed round-trip
    - _Requirements: Design §IPC contracts_

- [ ] 11. ExportDialog
  - [~] 11.1 Implement `ExportDialog.tsx`: `TitlePageData` form (title, written-by, author, contact, draft-date), pre-fill from project/document metadata, native save dialog via `tauri-plugin-dialog` `save()` with `.pdf` filter, `exportPdf` call, success toast (page count + path), error surface of `AppError` message, dismissible warnings list, accessible modal (labelled fields, keyboard reachable, focus trap per docs/08)
    - _Requirements: Design §Export dialog_
  - [~] 11.2 Wire "Export PDF" entry into `WorkspaceTopBar.tsx` opening the dialog
    - _Requirements: Design §Export dialog, §Milestone impact_
  - [ ]* 11.3 Vitest tests: field prefill, save-dialog path plumbing (mocked), success/error toast rendering
    - _Requirements: Design §Testing strategy (frontend)_

- [ ] 12. PrintPreviewPanel
  - [~] 12.1 Implement `PrintPreviewPanel.tsx`: read-only paginated rendering of `preview_pages` output (absolute-positioned spans at xPt/yPt, Courier Prime via `document.fonts`, page numbers), CSS-transform zoom that never alters geometry values, opened from WorkspaceTopBar
    - _Requirements: Design §Print preview (frontend)_
  - [ ]* 12.2 Vitest tests: renders correct page count, page numbers on pages ≥ 2 only, line positions match geometry-constants snapshot
    - _Requirements: Design §Testing strategy (frontend); Property 8_

- [ ] 13. Real page count in stats
  - [~] 13.1 Update `useDocumentStats.ts`: debounced (1000 ms) `countPages` after editor transactions replacing `words / 200`; on IPC failure fall back to the estimate with a visible "≈"
    - _Requirements: Design §Real page count in stats_
  - [ ]* 13.2 Vitest tests: debounce timing, count_pages success, fallback "≈" estimate on failure
    - _Requirements: Design §Testing strategy (frontend)_

- [~] 14. Final checkpoint — all tests pass
  - Ensure `cargo test`, `cargo clippy`, and `vitest --run` pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references the design document's sections and correctness properties for traceability
- The pure domain modules (parse, layout, paginate, title_page) must remain free of Tauri and I/O dependencies
- All render-time transformations (uppercasing, wrapping) must never mutate the stored document
- Out of scope for this milestone: Fountain/FDX/plain-text import-export, A4, (CONTINUED) markers, revision colors

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.3"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.1"] },
    { "id": 3, "tasks": ["3.2", "3.3", "5.1"] },
    { "id": 4, "tasks": ["4.1", "5.2"] },
    { "id": 5, "tasks": ["4.2", "4.3", "4.4", "4.5"] },
    { "id": 6, "tasks": ["6.1"] },
    { "id": 7, "tasks": ["6.2", "8.1"] },
    { "id": 8, "tasks": ["6.3", "6.4"] },
    { "id": 9, "tasks": ["7.1", "10.1"] },
    { "id": 10, "tasks": ["7.2", "7.3", "10.2"] },
    { "id": 11, "tasks": ["9", "10.3"] },
    { "id": 12, "tasks": ["11.1"] },
    { "id": 13, "tasks": ["11.2", "12.1"] },
    { "id": 14, "tasks": ["11.3", "12.2", "13.1"] },
    { "id": 15, "tasks": ["13.2"] },
    { "id": 16, "tasks": ["14"] }
  ]
}
```
