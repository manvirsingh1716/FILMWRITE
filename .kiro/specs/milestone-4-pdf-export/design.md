# Design Document: milestone-4-pdf-export

Milestone 4 — Physical page geometry, pagination engine, title page, page numbering, print preview, and PDF export for FRAMEWRIGHT.

## Overview

Milestones 0–3 delivered a working keyboard-first screenplay editor whose content persists as ProseMirror JSON (the canonical `ScreenplayDocument`) in SQLite. Milestone 4 adds the print pipeline: a physical-unit layout engine, a deterministic pagination algorithm with keep-together and dialogue-continuation rules, a title page, page numbering, a print preview that shares the same pagination engine, and PDF export with atomic writes.

The core architectural decision is that **pagination lives in Rust, not CSS**. A single Rust pipeline converts the serialized `ScreenplayDocument` into a `Vec<Page>` of absolutely-positioned text lines in points. The PDF renderer consumes those pages, and a `preview_pages` Tauri command returns the same pages to the frontend for the print preview. The editor page view and the PDF therefore cannot disagree, because they are two renderers over one pagination result. This satisfies section 10 of `06_FORMATTING_PAGINATION_EXPORT.md` (editor DOM is not the PDF source; shared constants, separate renderers).

All code in this design is Rust (backend) and TypeScript/React (frontend), the project's languages.

## Components and Interfaces

### Component 1: parse.rs (JSON → LayoutDoc)

**Purpose**: Deserialize the frontend-serialized `ScreenplayDocument`, flatten inline text/marks into styled `Span`s, filter `section_heading` (outline-only), collect warnings for unknown node types.

**Interface**:
```rust
pub fn parse_screenplay(content_json: &str) -> Result<LayoutDoc, AppError>
```

**Responsibilities**: defensive JSON handling with serde; no mutation of source; character-name capture for dialogue composites.

### Component 2: layout.rs (LayoutDoc → line stream)

**Purpose**: Word-wrap every element at its column width in character units; assemble the flat `Vec<LayoutLine>` with blank-line spacing and dialogue-composite grouping.

**Interface**:
```rust
pub fn build(doc: &LayoutDoc) -> (Vec<LayoutLine>, Vec<String>)
```

**Responsibilities**: greedy styled-span wrapping, hyphen-break overflow, render-time uppercasing, right-alignment of transitions.

### Component 3: paginate.rs (line stream → Vec<Page>)

**Purpose**: Deterministic 55-line page filling with keep-together, widow control, and `(MORE)`/`(CONT'D)` insertion.

**Interface**:
```rust
pub fn paginate(stream: Vec<LayoutLine>, geom: &PageGeometry) -> PaginationResult
```

**Responsibilities**: all pagination rules from §4 of the requirements doc; pure function.

### Component 4: title_page.rs

**Purpose**: Build the unnumbered title `Page` from `TitlePageData`.

**Interface**:
```rust
pub fn render(data: &TitlePageData, geom: &PageGeometry) -> Option<Page>
```

**Responsibilities**: centered title/author block, bottom contact/draft band; `None` when all fields empty.

### Component 5: render.rs (Pages → PDF bytes)

**Purpose**: Emit PDF via printpdf from embedded Courier Prime fonts; page numbers; underline for the title.

**Interface**:
```rust
pub fn render(pages: &[Page], title: Option<&Page>, geom: &PageGeometry)
    -> Result<Vec<u8>, AppError>
```

**Responsibilities**: geometry-only placement (no layout logic); `Pt`-unit coordinate conversion (bottom-left origin).

### Component 6: commands/export.rs (Tauri boundary)

**Purpose**: `export_pdf`, `count_pages`, `preview_pages` commands with typed request/response contracts and atomic file writes.

**Responsibilities**: orchestration only; temp-file + fsync + rename; page-count update; error mapping to `AppError`.

### Component 7: ExportDialog.tsx / PrintPreviewPanel.tsx (frontend)

**Purpose**: Export form with native save dialog and post-export summary; read-only paginated preview over `preview_pages` output.

**Responsibilities**: no layout computation in the frontend — coordinates come from Rust; accessible modal per docs/08.

## Architecture

```mermaid
graph TD
    FE[React Editor<br/>Tiptap] -->|serializeToScreenplay| SD[ScreenplayDocument JSON]
    ED[ExportDialog.tsx<br/>title page fields] --> IPC
    PP[PrintPreviewPanel.tsx] --> IPC
    subgraph IPC[Tauri IPC - typed contracts]
        EXP[export_pdf]
        CNT[count_pages]
        PRV[preview_pages]
    end
    IPC --> PAR[parse.rs<br/>JSON -> LayoutDoc]
    PAR --> LAY[layout.rs<br/>LayoutDoc -> LineStream]
    LAY --> PAG[paginate.rs<br/>LineStream -> Vec of Page]
    PAG --> REN[render.rs<br/>printpdf]
    PAG --> TIT[title_page.rs]
    REN --> FS[atomic write<br/>tmp + rename]
    PAR --> LOG[layout_report.rs<br/>warnings e.g. unicode]
    subgraph Domain[pure - no Tauri/I/O]
        PAR
        LAY
        PAG
        LOG
    end
    FS --> RES[ExportResult<br/>pages, path, warnings]
    PRV -->|same Vec of Page| PAG
```

Domain modules (`parse`, `layout`, `paginate`, `title_page` as a pure data transform) have no I/O and no Tauri dependency; they are unit-testable in `cargo test`. `render.rs` and `commands/export.rs` are the only I/O-touching modules.

### Export sequence

```mermaid
sequenceDiagram
    participant U as User
    participant D as ExportDialog.tsx
    participant R as Rust export_pdf
    participant L as layout/paginate
    participant P as printpdf
    U->>D: fill title fields, choose path
    D->>R: {project_id, doc_id, content_json, title_page, output_path}
    R->>L: ScreenplayDocument
    L-->>R: Vec<Page> + warnings
    R->>P: pages + fonts (include_bytes!)
    P-->>R: PDF bytes
    R->>R: write path.tmp-uuid, fsync, rename
    R-->>D: {pages, path, warnings, duration_ms}
    D->>U: success toast (page count + path)
```

## Page geometry (constants, points)

US Letter: 612 × 792 pt (8.5 × 11 in). Courier Prime 12 pt monospace: one character = 7.2 pt wide; the action column is 60 chars = 432 pt = 6.0 in.

```rust
/// Single source of truth for print geometry. Shared by PDF renderer and
/// the preview page renderer (frontend receives these values in the
/// preview payload so both renderers agree).
pub struct PageGeometry {
    pub paper_w_pt: f32,        // 612.0
    pub paper_h_pt: f32,        // 792.0
    pub margin_left_pt: f32,    // 108.0 (1.5 in)
    pub margin_right_pt: f32,   // 72.0  (1.0 in from right edge)
    pub margin_top_pt: f32,     // 72.0  (first text baseline 1.0 in from top)
    pub margin_bottom_pt: f32,  // see LINES_PER_PAGE note below
    pub line_height_pt: f32,     // 12.0 (single-spaced 12 pt)
    pub char_width_pt: f32,     // 7.2 (Courier 12 pt)
    pub lines_per_page: usize,  // 55
    pub page_number_y_pt: f32,  // 36.0 (0.5 in from top)
    pub page_number_right_pt: f32, // 576.0 (0.5 in from right)
}
```

**Line-budget derivation (design decision).** Baseline of line *n* (0-indexed) sits at `72.0 + n * 12.0` pt from the top. Line 54's baseline is at 720 pt (10 in), leaving exactly 1 in below the last baseline. This yields 55 lines of exactly 12 pt each without compressing line height — the value 55 is honored and geometry stays integral. The naive `9 in / 12 pt = 54` computation undercounts because the text block is measured baseline-to-baseline, not box-to-box. A `geometry.rs` unit test asserts `72.0 + 54.0 * 12.0 + 72.0 == 792.0`.

### Per-element layout table

| Element | X (pt from paper left) | Max chars | Alignment | Notes |
|---|---|---|---|---|
| scene_heading | 108.0 | 60 | left | uppercase output, 1 blank line before (2 if first on page) |
| action | 108.0 | 60 | left | 1 blank line before |
| character | 266.4 (3.7 in) | 32 | left | uppercase output |
| dialogue | 180.0 (2.5 in) | 35 | left | 3.5 in wide |
| parenthetical | 216.0 (3.0 in) | 20 | left | 2.0 in wide |
| transition | 540.0 (right edge 7.5 in) | 60 | right | uppercase output |
| shot | 108.0 | 60 | left | uppercase output |
| section_heading | 108.0 | 60 | left | **not printed by default** (outline only) |
| (MORE) | 180.0 (dialogue column) | — | left | page-bottom continuation marker |
| (CONT'D) cue | 266.4 (character column) | 32 | left | `NAME (CONT'D)` at page top |

Uppercasing is a **render-time transformation only**; the user's source text in the ProseMirror document is never mutated (docs requirement: no destructive changes).

## Data models

### Rust: parsed intermediate (parse.rs)

```rust
pub enum ElementType {
    SceneHeading, Action, Character, Dialogue, Parenthetical,
    Transition, Shot, SectionHeading,
}

pub enum FontVariant { Regular, Bold, Italic, BoldItalic }

/// A styled run of text within a line.
pub struct Span {
    pub text: String,
    pub variant: FontVariant,   // from ProseMirror marks (bold/italic)
}

/// One element extracted from the ScreenplayDocument JSON.
/// `section_heading` is filtered out at parse time (not printed),
/// unless a later option enables it; it is dropped with no warning
/// because it is structural, not content.
pub struct Element {
    pub kind: ElementType,
    pub spans: Vec<Span>,       // inline text with marks flattened
    pub character_name: Option<String>, // captured for Character nodes
}

/// Top-level input to layout.
pub struct LayoutDoc {
    pub elements: Vec<Element>,
}
```

`parse.rs` deserializes the `ScreenplayDocument` JSON (same shape as `packages/screenplay-model`), concatenates each node's inline text nodes, and maps marks to `FontVariant`. It is defensive: unknown node types are collected as warnings, never silently dropped (docs: import/parse errors must be reported).

### Rust: line stream and pages (layout.rs, paginate.rs)

```rust
pub enum LineKind {
    Element { kind: ElementType, block_id: usize, line_idx: usize, block_len: usize },
    Blank,
    More { character_name: String },          // "(MORE)"
    Contd { character_name: String },         // "NAME (CONT'D)"
    SceneBreakSpacer,                          // 2nd blank line before a scene heading that starts a page
}

pub struct LayoutLine {
    pub spans: Vec<Span>,        // rendered text (already uppercased if required)
    pub x_pt: f32,
    pub kind: LineKind,
    /// Width constraint used when wrapping produced this line.
    pub max_chars: u8,
}

pub struct Page {
    pub number: u32,             // 1-based screenplay page number (title page excluded)
    pub lines: Vec<PlacedLine>,
    pub has_page_number: bool,   // false for page 1 and title page
}

pub struct PlacedLine {
    pub line: LayoutLine,
    pub y_pt: f32,                // baseline, from paper top
}

pub struct PaginationResult {
    pub pages: Vec<Page>,
    pub warnings: Vec<String>,    // e.g. "character cue longer than 32 chars truncated at render"
    pub total_lines: usize,
}
```

### Title page model

```rust
#[derive(Serialize, Deserialize, Default)]
pub struct TitlePageData {
    pub title: Option<String>,
    pub written_by: Option<String>,   // shown as "Written by"
    pub author: Option<String>,
    pub contact: Option<String>,      // multi-line, bottom-left block
    pub draft_date: Option<String>,   // bottom-right
}
```

Fields are optional; empty fields render nothing (fixture: empty title-page fields must produce a valid page, not an error).

### IPC contracts (shared-contracts additions)

```typescript
export interface ExportPdfRequest {
  projectId: string
  docId: string
  contentJson: string          // serialized ScreenplayDocument
  titlePage: TitlePageData
  outputPath: string           // absolute, from native save dialog
}
export interface ExportPdfResult {
  pages: number
  outputPath: string
  warnings: string[]
  durationMs: number
}
export interface CountPagesRequest { contentJson: string }
export interface CountPagesResult { pages: number }
export interface PreviewPagesResult {
  pages: PreviewPage[]         // PlacedLine data + geometry constants
}
```

## Layout algorithm (layout.rs)

The layout pass converts `LayoutDoc` into a `Vec<LayoutLine>` stream, word-wrapping each element at its `max_chars` and inserting blank lines per the spacing rules. Dialogue composites (character + optional parenthetical + dialogue) are wrapped as a unit so the paginator can split them with continuation markers.

**Preconditions:** `LayoutDoc` parsed successfully; every element has ≥0 spans.
**Postconditions:** every non-blank line's concatenated text, rendered at 7.2 pt/char, fits within its element's column; blank-line spacing follows the table in §2 of the requirements; the stream contains no embedded page numbers or MORE/CONT'D lines (those are inserted by pagination).

```rust
const WRAP_WIDTHS: fn(ElementType) -> u8 = /* table above */;

/// Greedy word wrap over styled spans. Words are never split; a single word
/// longer than the limit is hyphen-broken at the column edge (rare; warned).
///
/// Loop invariant: for every emitted line i, the concatenation of
/// spans[0..i+1] is a prefix of the input text, and no emitted line's
/// plain-text length exceeds max_chars unless a single unbreakable word
/// exceeds it (in which case exactly one such word occupies the line
/// and a warning is recorded).
fn wrap_element(spans: &[Span], max_chars: u8, warnings: &mut Vec<String>) -> Vec<Vec<Span>> {
    let mut lines = vec![];
    let mut current: Vec<Span> = vec![];   // current line, spans carried
    let mut current_len: u8 = 0;

    for span in spans {
        // split span text into words, keeping trailing spaces attached
        // to the preceding word so wrap points are at space boundaries
        for token in split_keep_trailing_space(&span.text) {
            let w = token.chars().count();
            if current_len + w <= max_chars {
                append_token(&mut current, span, &token);
                current_len += w;
            } else {
                if current_len > 0 { lines.push(take(&mut current)); current_len = 0; }
                if w <= max_chars {
                    append_token(&mut current, span, &token);
                    current_len = w;
                } else {
                    // unbreakable word longer than the column
                    let chunks = hyphen_break(&token, max_chars);
                    for (j, chunk) in chunks.iter().enumerate() {
                        push_chunk(&mut lines, &mut current, span, chunk, j, max_chars, warnings);
                    }
                }
            }
        }
    }
    if !current.is_empty() { lines.push(current); }
    if lines.is_empty() { lines.push(vec![]); }  // empty element = one empty line
    lines
}
```

### Stream assembly

```rust
/// Builds the full line stream with spacing. `block_id` groups the lines
/// of one element (or one dialogue composite) so the paginator can apply
/// keep-together rules.
///
/// Spacing rules implemented:
///   - 1 blank line before every element, except:
///   - dialogue/parenthetical lines directly after character/parenthetical
///     inside a composite: 0 blank lines;
///   - a scene heading that will start a page gets its blank line removed
///     by the paginator (not here).
///   - first element of the document: no leading blank.
fn build_stream(doc: &LayoutDoc, warnings: &mut Vec<String>) -> Vec<LayoutLine> {
    let mut stream: Vec<LayoutLine> = vec![];
    let mut block_id = 0usize;

    for elem in &doc.elements {
        // blank separator (skip before the very first block)
        if !stream.is_empty() {
            stream.push(blank_line());
        }

        match elem.kind {
            ElementType::Character => {
                // composite: character [+ parenthetical] + dialogue
                // The parse pass must supply these as consecutive elements;
                // a Character not followed by Dialogue/Parenthetical is a
                // standalone block (warned as a formatting anomaly).
                emit_composite(&mut stream, &mut block_id, elem_group, warnings);
            }
            ElementType::Dialogue | ElementType::Parenthetical => {
                // continuation of an open composite if the parser grouped it;
                // otherwise treated as a standalone block
                ...
            }
            _ => {
                let lines = wrap_element(&elem.spans, WRAP_WIDTHS(elem.kind), warnings);
                for (i, line) in lines.iter().enumerate() {
                    stream.push(LayoutLine {
                        spans: render_case(line, elem.kind), // uppercase scene/
                                 // character/transition/shot here
                        x_pt: X_FOR(elem.kind),
                        kind: LineKind::Element { kind: elem.kind, block_id,
                                                 line_idx: i, block_len: lines.len() },
                        max_chars: WRAP_WIDTHS(elem.kind),
                    });
                }
                block_id += 1;
            }
        }
    }
    stream
}
```

Transitions are right-aligned: the x for a transition line is `540.0 - text_len * 7.2`, computed at stream-build time after wrapping.

## Pagination algorithm (paginate.rs)

The paginator consumes the line stream and emits `Vec<Page>` with a budget of 55 lines per page, honoring the keep-together constraints. This is the heart of the milestone.

**Preconditions:** stream non-empty (empty documents produce zero screenplay pages, only a title page if any field is set, else a single empty page); every non-blank line carries a valid `block_id`/`line_idx`/`block_len`; every dialogue-composite line carries its `character_name`.

**Postconditions:**
- No page exceeds 55 lines.
- No page starts with a blank line.
- No page's last line is a scene heading line, a character cue, or a parenthetical whose dialogue follows (the heading/cue always has ≥2 content lines after it on the same page, or the block moved to the next page).
- Every split dialogue block has `(MORE)` as the last content line of the page and `NAME (CONT'D)` as the first line of the next page, and ≥2 dialogue lines on each side of the split.
- Every split action paragraph leaves ≥2 lines on each side (widow control), or moves entirely to the next page if that is impossible.
- Page numbers: page 1 unnumbered; page *n* ≥ 2 shows `"{n}."`.
- Pagination is a pure function of (stream, geometry): identical input yields identical pages (testable by re-running and comparing).

```rust
/// Minimum content lines that must follow a "block starter" line on the
/// same page, or the block moves to the next page.
fn min_follow_lines(kind: ElementType) -> usize {
    match kind {
        // scene heading: heading + >= 2 lines of the next block
        SceneHeading => 2,
        // character cue: cue + >= 1 line of dialogue/parenthetical
        Character    => 1,
        // parenthetical directly under a character: + 1 dialogue line
        Parenthetical => 1,
        _ => 0,
    }
}

/// Lines of one block that must sit together at a block START before the
/// block may be split (applies to dialogue composites and action).
fn start_keep(block: &BlockInfo) -> usize {
    match block.kind {
        DialogueComposite => 2,   // cue + first line  (plus MORE slot)
        Action            => 2,   // widow control
        _ => block.len,           // scene heading, shot, transition:
                                  // never split
    }
}

fn paginate(mut stream: Vec<LayoutLine>, geom: &PageGeometry) -> PaginationResult {
    let mut pages: Vec<Page> = vec![];
    let mut page_lines: Vec<PlacedLine> = vec![];   // content lines only
    let mut i = 0usize;

    // Pending dialogue split state
    let mut open_composite: Option<CompositeState> = None;

    while i < stream.len() {
        let line = &stream[i];
        let used = page_lines.len();

        // Rule 0: never start a page with a blank line
        if line.is_blank() && used == 0 { i += 1; continue; }

        let remaining = geom.lines_per_page - used;   // 55 - used

        match classify(line) {
            // ---- blank separator: place only if content follows on this page
            Blank => {
                if look_ahead_would_break_constraint(&stream, i + 1, remaining - 1) {
                    flush_page(&mut pages, &mut page_lines);
                } else {
                    page_lines.push(place_blank(line, used));
                    i += 1;
                }
            }

            // ---- start of a block that must not be split (heading/shot/transition)
            BlockStart(kind) if !splittable(kind) => {
                let blk_len = block_len(line);
                if remaining < blk_len + min_follow_lines(kind) {
                    // whole block moves to next page; drop its preceding blank
                    drop_trailing_blank(&mut page_lines);
                    flush_page(&mut pages, &mut page_lines);
                } else {
                    page_lines.push(place(line, used)); i += 1;
                }
            }

            // ---- character cue starting a dialogue composite
            CharacterCue => {
                // need: 1 blank (already placed or first-on-page), cue,
                //       + 1 dialogue line, + reserve 1 slot for (MORE) in
                //       case the composite splits this page
                if remaining < 3 {
                    drop_trailing_blank(&mut page_lines);
                    flush_page(&mut pages, &mut page_lines);
                } else {
                    open_composite = Some(CompositeState::new(character_name(line)));
                    page_lines.push(place(line, used)); i += 1;
                }
            }

            // ---- dialogue / parenthetical inside an open composite
            DialogueLine => {
                let state = open_composite.as_mut().unwrap();
                let left_in_block = lines_remaining_in_block(&stream, i);
                if remaining >= left_in_block {
                    // whole block fits
                    place_block_tail(...); i += left_in_block;
                } else if remaining >= start_keep_min + 1 /* MORE slot */ 
                       && left_in_block - (remaining - 1) >= 2 {
                    // split: fill to (remaining - 1) lines, add (MORE)
                    let take = remaining - 1;      // reserve one slot for (MORE)
                    for _ in 0..take { page_lines.push(place(&stream[i], used)); i += 1; used += 1; }
                    page_lines.push(place_more(&state.character_name, used));
                    state.split_pending = true;
                    flush_page(&mut pages, &mut page_lines);
                    // next page: emit "NAME (CONT'D)" then continue dialogue
                } else {
                    // cannot split legally: move composite start to next
                    // page (rollback placed lines of this composite)
                    rollback_composite(&mut page_lines, &state);
                    drop_trailing_blank(&mut page_lines);
                    flush_page(&mut pages, &mut page_lines);
                }
            }

            // ---- action paragraph (splittable with widow control)
            ActionLine => {
                let left_in_block = lines_remaining_in_block(&stream, i);
                if remaining >= left_in_block { place all; }
                else if remaining >= 2 && left_in_block - remaining >= 2 {
                    place `remaining` lines; flush page;
                    // remainder continues at top of next page, NO (MORE)
                } else if left_in_block <= remaining + 55 {
                    drop_trailing_blank; flush; // move whole paragraph
                } else {
                    // paragraph longer than a full page: hard split,
                    // guaranteed >=2 on each side by the >=2 checks above
                    place `remaining` lines (>=2), flush;
                }
            }
        }

        // after a page flush caused by a dialogue split, immediately emit
        // "NAME (CONT'D)" as the first line of the new page, then continue
        // the composite's remaining dialogue lines (they carry no blank
        // separators inside a composite).
    }

    if !page_lines.is_empty() || pages.is_empty() {
        flush_page(&mut pages, &mut page_lines);
    }

    // assign numbers: pages[0] = screenplay page 1 (no number),
    // pages[n] for n >= 1 gets "{n+1}." at (right-aligned 576, y 36).
    assign_page_numbers(&mut pages);
    PaginationResult { pages, warnings, total_lines: /* count */ }
}
```

**Loop invariant (stated for verification):** at the top of each iteration, `i` is the index of the next unplaced stream line, `page_lines.len() <= 55`, every line before `i` is either placed on the current page, placed on a flushed page, or skipped as a leading blank. The algorithm terminates because every iteration either advances `i` or flushes a page, and a flush is always followed by an advance on the next iteration.

**Termination / liveness check (tested):** a dialogue composite or action block can never be rolled back more than once per composite (after rollback, the next page starts with ≥55 lines of budget, so `remaining >= 3` holds), preventing infinite rollback loops.

### Scene heading spacing at page top

When a scene heading block is moved to a new page, the blank line that preceded it is dropped (headings sit at the top of the page with no leading blank). The `SceneBreakSpacer` variant covers the "2 blank lines before a scene heading" convention: when a heading is *not* first on its page and follows an action block, one extra blank is inserted (standard double-space before scene heading). This is a `spacing: 2` attribute on the scene-heading stream entry.

### Dialogue continuation details

- `(MORE)` is placed in the dialogue column (x = 180.0), always exactly one line, as the last line of the page.
- `NAME (CONT'D)` is placed in the character column (x = 266.4), uppercase, as the first line of the next page, **not counted against any keep constraint** (it is page-internal bookkeeping: the first continued dialogue line must still be ≥1, which the ≥2-lines-each-side rule guarantees).
- If a split happens between a parenthetical and dialogue, the parenthetical stays with the character cue on the first page and `(MORE)` follows the parenthetical.

## Title page (title_page.rs)

```rust
/// Title page: always page 0 of the PDF, never numbered.
/// Layout (baselines from paper top):
///   TITLE      centered, y = 252pt (3.5in), uppercase, underlined
///   Written by centered, y = 288pt (2 lines below title)
///   Author     centered, y = 312pt
///   Contact    left block x=108pt, bottom-anchored (last line y = 684pt)
///   Draft/date right-anchored to x=540pt, same bottom band
/// Each field renders only if non-empty. Long titles wrap at 60 chars
/// and push subsequent baselines down; "Written by"/author positions
/// are computed relative to the last title line (spec: 2 lines below).
fn render_title_page(data: &TitlePageData, geom: &PageGeometry) -> Page
```

The title page is a `Page` with `number: 0`, `has_page_number: false`, prepended to the screenplay pages at render time when at least one field is non-empty. If all fields are empty the title page is omitted entirely (fixture: empty title fields).

## PDF renderer (render.rs, printpdf)

Fonts are embedded at compile time from copies placed under `src-tauri/resources/fonts/` (the build script verifies they are byte-identical to `apps/desktop/public/fonts/`; license file `OFL.txt` is copied alongside and acknowledged in the About/settings screen).

```rust
// Cargo.toml (framewright crate)
printpdf = "0.7"          // pin exact version in lockfile; upgrade deliberately
lopdf = "0.35"           // dev-dependency: page-count assertions in tests

use printpdf::{Pdf, Mm, Px};

const F_REG: &[u8] = include_bytes!("../../resources/fonts/CourierPrime-Regular.ttf");
const F_BOLD: &[u8] = include_bytes!("../../resources/fonts/CourierPrime-Bold.ttf");
const F_ITAL: &[u8] = include_bytes!("../../resources/fonts/CourierPrime-Italic.ttf");
const F_BI: &[u8] = include_bytes!("../../resources/fonts/CourierPrime-BoldItalic.ttf");

/// Renders pages to PDF bytes.
///
/// Precondition:  every PlacedLine.y_pt in (0, paper_h); every line's
///                 text fits its column at 7.2pt/char.
/// Postcondition:  returned bytes start with "%PDF"; page count equals
///                 pages.len() + (1 if title page present).
pub fn render(pages: &[Page], title: Option<&Page>, geom: &PageGeometry) -> Result<Vec<u8>, AppError> {
    let (doc, page1, _) = Pdf::new(
        Mm(215.9, 279.4),  // US Letter; internal Pt conversions use
                            // geom constants for all text placement
    );
    let fonts = load_fonts(&doc)?;  // one face per variant, subset embedding

    let mut page_refs = vec![page1];
    for _ in 1..(pages.len() + title_count) {
        page_refs.push(doc.add_page(Mm(215.9, 279.4)));
    }

    for (idx, page) in all_pages(title, pages) {
        let layer = doc.get_page(page_refs[idx]).add_layer("screenplay");
        for placed in page.lines {
            // printpdf's origin is bottom-left; convert:
            //   y_pdf = paper_h_pt - y_from_top_pt
            //   x is unchanged (both left-origin)
            for span in fragment_by_variant(&placed.line.spans) {
                layer.use_text(
                    span.text,
                    Pt(12.0),
                    Pt(placed.line.x_pt + span_x_offset),
                    Pt(geom.paper_h_pt - placed.y_pt),
                    &fonts[span.variant],
                );
            }
        }
        if page.has_page_number {
            let label = format!("{}.", page.number);
            let w = label.chars().count() as f32 * geom.char_width_pt;
            layer.use_text(&label, Pt(12.0),
                Pt(geom.page_number_right_pt - w),
                Pt(geom.paper_h_pt - geom.page_number_y_pt),
                &fonts[FontVariant::Regular]);
        }
        // Underline for title-page title: draw a 0.5pt line via
        // layer.add_line_shape at the computed baseline - 2pt.
    }

    doc.save(&mut buf)?;
    Ok(buf)
}
```

Notes:
- `Pt(12.0)` fixes font size; positions come from geometry constants so the renderer contains **no layout logic** — it only maps `PlacedLine` to text ops.
- Multi-variant spans within a line: the layout pass records each span's starting column offset (`span_x_offset` = chars before it × 7.2 pt), so bold/italic fragments inside a line align exactly.

### Atomic write and export command

```rust
#[tauri::command]
pub async fn export_pdf(request: ExportPdfRequest) -> Result<ExportPdfResult, AppError> {
    // 1. parse + layout + paginate (pure)
    let doc = parse::parse_screenplay(&request.content_json)?;
    let (stream, warnings) = layout::build(&doc);
    let result = paginate::paginate(stream, &geometry());
    let title = title_page::render(&request.title_page, &geometry());

    // 2. render (pure)
    let bytes = render::render(&result.pages, title.as_ref(), &geometry())?;

    // 3. atomic write
    let tmp = unique_temp_path(&request.output_path); // "{path}.tmp-{uuid}"
    std::fs::write(&tmp, &bytes)?;
    fsync_file(&tmp)?;                    // std::os::unix::fs::FileExt
    std::fs::rename(&tmp, &request.output_path)?;
    // Only now is success reported (never before the write completes).

    // 4. update stored page_count for the document
    update_document_page_count(request.project_id, request.doc_id, result.pages.len()).await?;

    Ok(ExportPdfResult { pages: result.pages.len() + title.map(1).unwrap_or(0),
        outputPath: request.output_path, warnings: result.warnings, durationMs: /* .. */ })
}
```

`count_pages` and `preview_pages` share steps 1–2 (and pagination), skipping render. `preview_pages` returns the `PlacedLine` list plus the geometry constants so the frontend renders identical coordinates.

## Print preview (frontend)

`PrintPreviewPanel.tsx` (opened from WorkspaceTopBar) invokes `preview_pages`, then renders read-only pages:

```tsx
{pages.map(page => (
  <div className="print-page" style={{ width: 612, height: 792, position: 'relative' }}>
    {page.hasPageNumber && (
      <span style={{ position: 'absolute', top: page_number_y, right: 36,
        fontFamily: "'Courier Prime', monospace", fontSize: 12 }}>
        {page.number}.
      </span>
    )}
    {page.lines.map((l, i) => (
      <span key={i} style={{ position: 'absolute', left: l.xPt, top: l.yPt - 12 /* baseline→box */,
        fontFamily: "'Courier Prime', monospace", fontSize: 12, whiteSpace: 'pre' }}>
        {renderSpans(l.spans)}
      </span>
    ))}
  </div>
))}
```

The panel uses `document.fonts` (Courier Prime is already in `public/fonts`) so preview typography matches the embedded PDF font. Zoom scales the container via CSS transform; it never changes the geometry values (requirement: display zoom must not alter print geometry).

### Export dialog

`ExportDialog.tsx`: form fields for `TitlePageData` (pre-filled from document/project metadata if stored), native save dialog (`tauri-plugin-dialog` `save()` with `.pdf` filter), then `exportPdf(request)`; success toast shows page count and path; failures surface the `AppError` message; warnings render as a dismissible list. The dialog is a controlled modal per `08_UI_UX_ACCESSIBILITY.md` (labelled fields, keyboard reachable, focus trap).

### Real page count in stats

`useDocumentStats` gains a debounced (1000ms) idle-time call to `countPages({contentJson})` after editor transactions, replacing `words / 200`. On IPC failure it falls back to the old estimate **with a visible "≈"** rather than silently lying.

## Error handling

| Scenario | Response | Recovery |
|---|---|---|
| Malformed `contentJson` | `AppError::Validation` with node path | Frontend shows error; editor content untouched |
| Output path not writable | `AppError::Io` with os error; temp file removed | User picks another path; no partial file remains |
| Render failure (printpdf) | `AppError::Internal`; nothing written | Retry; bug report with warnings attached |
| Character longer than 32 chars / word longer than column | wrapped or hyphen-broken + warning in result | Shown post-export; document text unchanged |
| Characters outside Courier Prime coverage | replaced with `?` + warning naming the codepoint | User edits or accepts |
| Disk full during rename | error reported before success | temp file path reported for manual recovery |
| Empty document | export succeeds: single blank page (or title page only) | — |

Never is success reported before the rename completes; the temp file is removed on any failure path (guard struct with `Drop`).

## Testing strategy

### Unit tests (Rust, pure domain)

- `geometry.rs`: line-budget arithmetic, element X/column widths sum correctly.
- `layout.rs`: wrap invariants (property: for all generated inputs, no line exceeds `max_chars` except single-word overflow; concatenation of wrapped lines equals input text). Greedy wrap reference tests: 60-char action wraps at exactly 60; dialogue at 35.
- `paginate.rs`: golden tests for each constraint — heading at line 54 moves to next page; character cue at line 54 moves; dialogue split at line 53 inserts `(MORE)` and `NAME (CONT'D)` with ≥2 lines each side; 55-line fill exactly; no page starts with blank; determinism (same stream → identical `Vec<Page>`); termination on adversarial streams (100-line dialogue, 200-line action).
- `title_page.rs`: empty fields; long title wrapping; baseline arithmetic.
- Property: **pagination total-height invariant** — sum over pages of content lines ≤ 55 × pages, and every stream line is placed exactly once (no drops) except dropped leading blanks, each of which corresponds to a page boundary (prevents silent data loss, docs §reliability).

### Integration tests (Rust, tempdir)

- `export_pdf` core path in-memory: parse→paginate→render produces `%PDF` bytes; `lopdf` (dev-dep) asserts page count equals expected.
- Atomic write: successful write, and injected failure leaves no `.tmp-*` residue and original file untouched.

### PDF QA fixture suite (docs-mandated)

Generated programmatically from synthetic `ScreenplayDocument` JSONs in `tests/fixtures/`: short script; generated 120-page script; long dialogue crossing a page boundary; character cue near page bottom; parenthetical near page boundary; long action paragraph; many scene headings; Unicode/typographic punctuation; empty title-page fields. Each fixture has an expected page count and, where meaningful, expected `(MORE)` positions; tests assert both. Visual review of rendered PDFs is part of the exit gate (manual, documented in the milestone checklist).

### Frontend tests (vitest)

- ExportDialog: field prefill, save-dialog path plumbing (mocked), success/error toasts.
- PrintPreviewPanel: renders page count and page numbers, positions match geometry constants snapshot.
- useDocumentStats: debounce + count_pages fallback to estimate with `≈`.

## Performance considerations

- Pagination is O(total lines): 120-page script ≈ 6,600 lines; wrap + paginate completes in single-digit ms in Rust — verified with a `criterion`-free simple `#[test]` timing assertion (< 100ms for the 120-page fixture).
- `count_pages` runs debounced (1000ms) off the critical typing path; the command runs on the async runtime, never blocking the UI thread.
- PDF rendering is the only heavier step (font subsetting); acceptable at explicit export time. `preview_pages` returns line data, not PDF bytes, so preview stays instant.
- Memory: pages are plain structs; a 200-page script is a few MB.

## Security considerations

- Fonts embedded via `include_bytes!` from repo resources — no network, no runtime path resolution (Phase 1 is fully offline; docs: no network requests with project content).
- Output path comes from the OS-native save dialog; Rust canonicalizes and rejects paths outside user-writable locations only insofar as the OS does; no arbitrary path construction from document names.
- No user content is logged by the pipeline; warnings carry character codepoints, not document text.

## Dependencies

New (Rust): `printpdf = "0.7"` (pin; review changelog before minor upgrades), `lopdf` (dev only). New (frontend): none — dialog plugin already registered. Font resources copied to `src-tauri/resources/fonts/` with a build-script identity check against `public/fonts`.

## Milestone impact / files touched

- New: `src-tauri/src/infrastructure/pdf/{mod,parse,geometry,layout,paginate,title_page,render}.rs`, `src-tauri/src/commands/export.rs`, `src-tauri/resources/fonts/*`, `tests/` fixtures, `shared-contracts/src/ipc/export.ts`, `ExportDialog.tsx`, `PrintPreviewPanel.tsx`.
- Modified: `lib.rs` (register commands), `Cargo.toml`, `useDocumentStats.ts`, `WorkspaceTopBar.tsx` (preview + export entries), package `screenplay-model` (title-page data type if shared).
- Out of scope (M5+): Fountain/FDX/plain-text import-export, A4 page size, (CONTINUED) markers, revision colors.

## Correctness properties

1. ∀ pages p: `content_lines(p) ≤ 55`.
2. ∀ placed lines l: `l.x_pt` and `l.y_pt` come from the geometry table; text width `chars(l) × 7.2 ≤ column_width(element(l))`.
3. No scene-heading line, character cue, or unterminated parenthetical is the last content line of any page.
4. Every dialogue split inserts exactly one `(MORE)` at the split page bottom and one `NAME (CONT'D)` at the next page top; both sides of the split carry ≥2 dialogue lines.
5. ∀ streams s: paginate(s) is deterministic — `paginate(s) == paginate(s)` under structural equality.
6. Export reports success only after temp-file rename succeeds; no `.tmp-*` file remains after any command return.
7. The serialization→pagination pipeline never mutates the input document (uppercase and wrapping are render-time only).
8. Page numbering: exactly pages 2..N carry `"{n}."`; page 1 and the title page carry none.
