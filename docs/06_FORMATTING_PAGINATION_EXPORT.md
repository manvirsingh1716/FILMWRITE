# 06 — Formatting, Pagination and Export

## 1. Objective

The editor's visual page and exported PDF must follow consistent, professional screenplay conventions. The application must not claim universal industry compliance without validating its output against real screenplay examples and target workflows.

## 2. Page setup

Default:
- Paper: US Letter, 8.5 × 11 inches.
- Typeface: Courier-family monospaced, 12 pt.
- Use a bundled font only after confirming its license permits redistribution in the app.
- Use physical units internally (points/inches), not screen pixels.
- Display zoom must not alter print geometry.
- A4 may be added as P1.

Common reference conventions to validate:
- Left margin approximately 1.5 inches.
- Right margin approximately 1 inch.
- Top and bottom margins approximately 1 inch.
- Scene headings/action use the action text column.
- Character cues and dialogue are indented relative to the action column.
- Dialogue has a narrower right boundary than action.
- Parentheticals are further indented than dialogue.
- Transitions are right aligned.

These are baseline conventions, not an excuse to hardcode unverified measurements. The engineering team must create a measured layout specification and compare representative output against trusted screenplay-formatting references and real-world scripts.

## 3. Typography and layout

- Use a monospaced 12-point screenplay font for standard screenplay output.
- Define line height explicitly in physical units.
- Define paragraph spacing per element type.
- Avoid browser-default paragraph margins.
- Avoid font substitution that changes line wrapping.
- Bundle and consistently use the same font in editor print preview and PDF renderer.
- Test font embedding in generated PDFs.
- Use explicit page box dimensions and text coordinates in the PDF renderer.

## 4. Pagination

Pagination must be deterministic for a given document, font version and page setup.

Requirements:
- Page numbers appear in the conventional position on screenplay pages; title page is unnumbered.
- The first screenplay page numbering convention must be documented and user-configurable if needed.
- Prevent a character cue from being stranded at the bottom of a page without dialogue.
- Keep a parenthetical with relevant dialogue where feasible.
- Support dialogue continuation across pages with appropriate continuation markers.
- Keep scene headings with following action where possible.
- Avoid orphaned single lines when practical.
- Do not insert arbitrary blank pages to force visual balance.
- Explicit page breaks, if supported, must be represented in the semantic document.
- Re-pagination after edits must not mutate the underlying screenplay text.

Do not assume that CSS `page-break` alone is sufficient. Build a dedicated layout/pagination pass that measures line wrapping and block placement in physical units.

## 5. Title page

Support structured fields:
- Title.
- Written by.
- Author name.
- Contact details (optional).
- Draft/date (optional).
- Copyright/registration text (optional).
- Custom additional text if supported.

Title page layout must be editable through a dedicated form/preview and must not be mixed into screenplay body nodes.

## 6. PDF export

P0:
- Export current screenplay to PDF.
- Match editor print preview.
- Correct page dimensions, font embedding, margins, indentation and page numbering.
- Select output path through a native save dialog.
- Report errors and never report success before the file is written and validated.
- Use a temporary file and atomic rename where supported.
- Include title page according to document settings.
- Provide a clear export summary (page count and destination).

PDF QA fixtures:
- Short script.
- 120-page script.
- Long dialogue.
- Dialogue crossing a page boundary.
- Character cue near bottom of page.
- Parenthetical near page boundary.
- Long action paragraph.
- Many scene headings.
- Unicode and typographic punctuation.
- Empty title-page fields.
- Explicit page break if supported.

## 7. Fountain

- Support import and export of the subset of Fountain syntax represented by the internal schema.
- Preserve supported screenplay elements and text.
- Maintain a documented mapping for ambiguous constructs.
- Use round-trip tests: Fountain -> internal model -> Fountain.
- Report unsupported syntax or lossy conversions.
- Preserve source text where feasible.
- Test forced scene headings, centered text, lyrics/dual dialogue only if the implementation explicitly supports them.

## 8. Final Draft FDX

- Treat FDX as an XML interchange format.
- Parse defensively and disable unsafe external entity resolution.
- Support a clearly documented subset first.
- Map paragraphs and relevant attributes to semantic nodes.
- Preserve supported metadata and formatting.
- Export valid FDX fixtures and test them with independent validators or compatible applications where available.
- Do not claim full compatibility until tested against multiple real-world FDX files and versions.
- Warn about unsupported constructs instead of silently dropping them.

## 9. Plain text

- Export readable plain text.
- Import plain text with conservative heuristics; allow the user to review/confirm detected elements.
- Never claim that plain text can preserve all screenplay structure.

## 10. Print and export separation

The editor DOM is not the PDF source. Use the canonical document model and a dedicated layout renderer. The editor renderer and PDF renderer must share typography and layout constants, but they are separate renderers with separate tests.
