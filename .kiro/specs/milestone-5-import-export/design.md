# Design Document: milestone-5-import-export

Milestone 5 — Fountain import/export, plain-text import/export, project backup/restore/archive, and conversion warning reporting for FRAMEWRIGHT.

## Overview

Milestones 0–4 delivered the full editing stack: the canonical ProseMirror `ScreenplayDocument` persisted in SQLite, a keyboard-first editor, and a Rust print pipeline (parse → layout → paginate → render) that produces deterministic PDFs. Milestone 5 makes projects portable. Three capability groups are added:

1. **Fountain interchange** — a line-oriented parser and emitter that maps the Fountain plain-text screenplay format onto the canonical node schema in both directions, with typed warnings for constructs the internal schema does not represent.
2. **Plain-text interchange** — export is a degenerate Fountain (no sigils); import uses conservative heuristics with an explicit user review step, because plain text carries no structural guarantees.
3. **Project backup** — whole-project snapshots via SQLite's online backup mechanism (`VACUUM INTO`) plus directory copy, an optional zip archive of the entire project, and restore-to-new-location semantics.

The core architectural rule carried over from Milestone 4 applies here: **the editor DOM is not the source, and neither is the imported file.** All conversions operate on the canonical `ScreenplayDocument` JSON. The Rust fountain module owns a pure, I/O-free transform (Fountain text ↔ node JSON + warnings) that is unit-testable in `cargo test`; Tauri commands only orchestrate file I/O, database writes, and UUID plumbing. The frontend renders import/export dialogs and a review dialog, and never performs format parsing itself.

All code in this design is Rust (backend) and TypeScript/React (frontend), the project's languages.

### In scope

- Fountain import/export for the subset the schema represents (docs/06 §7).
- Plain-text import/export with heuristic detection and a review step.
- Persistent title-page metadata (Fountain title keys must survive round-trips; today the fields only live transiently in `ExportDialog` state).
- Project backup (manual + automatic rotating), restore, and zip archive export.
- Conversion warnings surfaced to the user; nothing is silently dropped.

### Out of scope (deferred to M6 or later)

- FDX import/export (docs/10 marks it "for the documented subset, if validated" — no validated subset exists yet; deferring is an explicit milestone decision).
- Importing Fountain into an existing document (all imports create a new document).
- Cloud sync, telemetry, network features of any kind (docs/07 §9).

## Architecture

```mermaid
graph TD
    FE[React Frontend] -->|File > Import| ID[ImportDialog.tsx<br/>+ ImportReviewDialog.tsx]
    FE -->|File > Export| ED[ExportDialog.tsx<br/>extended]
    FE -->|Settings > Backups| BD[BackupPanel.tsx]

    subgraph IPC[Tauri commands - typed contracts]
        IMP_F[import_fountain_file]
        IMP_T[import_text_file]
        EXP_F[export_fountain_file]
        EXP_T[export_text_file]
        EXP_A[export_project_archive]
        BKP[backup_project]
        RST[restore_backup]
    end

    ID --> IPC
    ED --> IPC
    BD --> IPC

    subgraph Fountain[pure - no I/O]
        FP[fountain/parser.rs<br/>text -> FountainAst]
        FS[fountain/model.rs<br/>FountainAst -> node JSON]
        FE2[fountain/export.rs<br/>node JSON -> text]
    end
    subgraph Persist[infrastructure]
        PDB[project_db.rs<br/>+ title_page table]
        FSW[fs.rs<br/>safe copies]
        BKS[backup.rs<br/>VACUUM INTO, rotation]
        ZIP[archive.rs<br/>zip crate]
    end

    IMP_F --> FP --> FS --> PDB
    EXP_F --> FE2
    BKP --> BKS --> PDB
    EXP_A --> ZIP
    RST --> FSW
```

### Import sequence

```mermaid
sequenceDiagram
    participant U as User
    participant D as ImportDialog.tsx
    participant R as import_fountain_file
    participant P as fountain/parser
    participant DB as project.sqlite
    participant V as ImportReviewDialog
    U->>D: File > Import > Fountain, pick .fountain file
    D->>R: {path, project_id, document_name}
    R->>R: read file (UTF-8, BOM-stripped)
    R->>P: source text
    P-->>R: FountainAst + warnings
    R->>R: AST -> ScreenplayDocument JSON
    R->>DB: insert document row + content + title_page row
    R-->>D: {document metadata, element counts, warnings}
    D->>V: show review dialog (counts + warnings)
    U->>V: Keep (default) / Discard
    V-->>D: on confirm-keep: navigate to imported doc
    V-->>D: on discard: delete_document command, stay in workspace
```

### Backup sequence

```mermaid
sequenceDiagram
    participant U as User
    participant F as Frontend
    participant R as backup_project
    participant S as SQLite VACUUM INTO
    participant FS as fs.rs
    U->>F: Settings > Backups > Back Up Now
    F->>R: {project_id, destination_dir}
    R->>R: derive `<dest>/<name>-backup-<UTC timestamp>/`
    R->>S: VACUUM INTO `<dest>/project.sqlite` (consistent snapshot)
    R->>FS: copy project.json, assets/, exports/
    R->>FS: rotate if destination is the internal backups/ dir (keep 5)
    R-->>F: {backup path, files copied, size, sqlite integrity}
```

## Element ↔ Fountain mapping

This is the normative mapping table. "Import" is Fountain → internal node; "Export" is internal node → Fountain. Both directions are total over the supported subset; anything outside the subset produces a warning, never a silent drop.

### Block elements

| Internal node type | Fountain syntax (import) | Import rule | Export rule | Round-trip stable |
|---|---|---|---|---|
| `scene_heading` | `INT. / EXT. / EST. / I/E.` prefix (case-insensitive), or forced `. ` prefix | Line begins with one of the four prefixes → scene_heading. `.REST` → strip leading `.`, force. Trailing `#12#` scene numbers are **not** representable → warning, number dropped | Emit text as-is; if text does not start with a recognized prefix, prefix with `. ` (forced scene heading) so re-import stays a scene heading | yes (scene numbers excluded) |
| `action` | any block not matching another element | Default fallback | Emit as-is; if the text would re-parse as another element (starts with `(`, is all-caps followed by dialogue, starts with `#`, `>`, `~`, `@`, `.`), prefix with `!` (forced action) | yes |
| `character` | ALL-CAPS line whose next line is non-blank; or forced `@` prefix | Uppercase line (letters only, `(V.O.)`/`(CONT'D)` extensions ignored for the caps test) followed by a non-blank line → character. `@BOB` → strip `@`, force | Emit text; `(CONT'D)`, `(V.O.)` etc. are already plain text in the node and pass through verbatim. If text is not all-caps, prefix `@` | yes |
| `dialogue` | any non-blank line(s) after a character/parenthetical, until blank line | All lines of the block after character/parenthetical join as one dialogue node (joined with `\n` inside text? see **Dialogue line handling**) | Emit each stored line; dialogue node text emitted verbatim | yes |
| `parenthetical` | line starting with `(` inside a dialogue block | Starts with `(` (and not `((` note syntax) within dialogue context → parenthetical | Emit as-is (already starts with `(`); forced form `(` + ` ` not needed | yes |
| `transition` | ALL-CAPS ending in `TO:`; or forced `>` prefix | Uppercase line ending in `TO:` → transition; `>CUT TO:` (single `>`, not `>text<`) → strip `>`, force | Emit text; if not ending in `TO:`, prefix with `>` | yes |
| `shot` | no native Fountain element; heuristically `ANGLE ON`, `CLOSE ON`, etc. | Recognized uppercase shot keywords (table below) → shot node; otherwise such a line is action | Emit with `. ` forced-scene-heading prefix? **No** — emit as forced action (`!`) because Fountain has no shot element; the keyword survives as text and re-imports via the shot keyword list | yes (via keyword list) |
| `section_heading` | `#` × level + space + text | Level = number of leading `#` (clamped 1–6, stored in `attrs.level`); text after the first space | `#` × level + space + text | yes |

**Shot keyword list** (uppercase, line-start match, followed by whitespace or end): `ANGLE ON`, `ANGLE ON:`, `CLOSE ON`, `CLOSEUP`, `CLOSE ON`, `INSERT`, `INSERT -`, `POV`, `POV:`, `AERIAL`, `AERIAL SHOT`. A line matching a keyword is imported as `shot`; on export, `shot` is emitted as forced action with the keyword text intact, so round-trips preserve it.

**Dialogue line handling.** A Fountain dialogue block may contain multiple parenthetical/paragraph alternations. The parser splits the block: each run of lines is either a parenthetical (starts with `(`) or a paragraph. Consecutive non-parenthetical lines merge into **one** dialogue node (its text keeps internal newlines — the schema's text node carries a single string). Parentheticals become separate `parenthetical` nodes between dialogue nodes. On export, each dialogue node's internal newlines are re-emitted as separate lines inside the block; because the dialogue node's text is the joined source, round-trip is stable.

### Inline marks

| Internal mark | Fountain | Import | Export |
|---|---|---|---|
| `bold` | `**text**` | parse into bold run | emit `**text**` |
| `italic` | `*text*` | parse into italic run | emit `*text*` |
| `underline` | `_text_` | parse into underline run | emit `_text_` |
| bold+italic | `***text***` | two marks on one run | emit `***text***` |

Mark parsing is per-line inside the tokenizer. Unbalanced `*`/`_` characters import as literal text (Fountain spec behavior). When exporting, any literal `*` or `_` in source text is escaped as `\\*` / `\\_` so re-import restores the literal.

### Title page keys

| Internal title_page column | Fountain key | Notes |
|---|---|---|
| `title` | `Title:` | multi-line values join with `\n` |
| `credit` | `Credit:` | e.g. "Written by" |
| `author` | `Author:` | may repeat; join with ` & ` |
| `source` | `Source:` | |
| `draft_date` | `Draft date:` | |
| `contact` | `Contact:` | multi-line allowed |
| `notes` | `Notes:` | |

Fountain also defines `Revision`, `Unknown` keys — imported into `notes` with a warning appended (key preserved as `Original key: value`). Unknown internal columns export to `Notes:`. Title-page keys are only recognized at the top of the file, before the first blank-line-separated body block.

### Unsupported constructs (import)

| Construct | Syntax | Handling | Warning text pattern |
|---|---|---|---|
| Centered text | `>text<` | imported as `action` node, text preserved, `><` stripped | `line N: centered text imported as action` |
| Dual dialogue | character line suffixed `^` | second column dropped; first column imported as normal dialogue/character | `line N: dual dialogue column 2 dropped` |
| Lyrics | `~ line` | imported as `action`, `~` stripped | `line N: lyric imported as action` |
| Notes | `[[ ... ]]` | **dropped** (they are non-content by definition), with warning citing line range and first 40 chars | `line N: note dropped: "[[..]]"` |
| Page break | `===` or `***` | dropped with warning (schema has no explicit break node) | `line N: page break dropped (unsupported)` |
| Scene numbers | `INT. X #12#` | number dropped, warning | `line N: scene number dropped` |
| Boneyard | `/* ... */` | dropped with warning (same as note) | `line N-N: boneyard block dropped` |
| Em-dash dialog continuation `\` | | dropped with warning | |

### Unsupported constructs (export)

- `underline` mark outside dialogue: Fountain supports `_text_` everywhere — fine. No export-side unsupported marks.
- Character text that is empty: emitted as `@` + empty and warned.
- Text containing NUL or control characters (other than `\n`): sanitized (stripped) with warning.

## Data models

### Rust: Fountain intermediate AST (fountain/model.rs)

The parser does not build ProseMirror JSON directly; it builds a flat block AST that is trivially testable and easily converted both to node JSON (import) and validated (tests).

```rust
/// One parsed Fountain block, before conversion to ScreenplayDocument nodes.
#[derive(Debug, Clone, PartialEq)]
pub enum AstBlock {
    SceneHeading { text: String, forced: bool },
    Action { text: String, forced: bool },
    Character { text: String, forced: bool },
    Dialogue { text: String },
    Parenthetical { text: String },
    Transition { text: String, forced: bool },
    Shot { text: String },
    Section { level: u8, text: String },
    /// Synthesized from unsupported constructs (centered, lyrics) so the
    /// text is never lost. Carries the reason for the warning.
    AsAction { text: String, reason: &'static str },
    /// Dropped constructs (notes, page breaks, boneyard) — never becomes
    /// a node; exists so the warning can quote the source.
    Dropped { reason: &'static str, excerpt: String },
}

#[derive(Debug, Clone, Default)]
pub struct TitlePageAst {
    pub title: Option<String>,
    pub credit: Option<String>,
    pub author: Option<String>,
    pub source: Option<String>,
    pub draft_date: Option<String>,
    pub contact: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone)]
pub struct FountainAst {
    pub title_page: TitlePageAst,
    pub blocks: Vec<PositionedBlock>,
    pub warnings: Vec<ImportWarning>,
}

#[derive(Debug, Clone)]
pub struct PositionedBlock {
    pub start_line: usize,   // 1-based, for warnings
    pub block: AstBlock,
}

/// Typed conversion warning. `line` is 1-based; 0 = file-level.
#[derive(Debug, Clone, Serialize)]
pub struct ImportWarning {
    pub line: usize,
    pub kind: WarningKind,
    pub message: String,
    /// Source excerpt (max 80 chars) for the review dialog.
    pub excerpt: String,
}

#[derive(Debug, Clone, Serialize, Copy, PartialEq, Eq)]
pub enum WarningKind {
    CenteredText, DualDialogue, Lyrics, Note, PageBreak,
    SceneNumber, Boneyard, UnknownTitleKey, UnknownNode,
    SanitizedText, HeuristicGuess, PathIssue,
}
```

### Node JSON emission (import)

The AST → `ScreenplayDocument` conversion emits exactly the shape defined in `packages/screenplay-model/src/index.ts`:

```json
{
  "type": "doc",
  "schemaVersion": 1,
  "content": [
    { "type": "scene_heading", "content": [ { "type": "text", "text": "INT. WRITER'S ROOM - NIGHT", "marks": [] } ] },
    { "type": "action", "content": [ { "type": "text", "text": "A candlelit ", "marks": [] }, { "type": "text", "text": "room", "marks": [{"type": "italic"}] } ] },
    { "type": "section_heading", "attrs": { "level": 2 }, "content": [ { "type": "text", "text": "Act Two", "marks": [] } ] }
  ]
}
```

Marks are merged into adjacent runs (no zero-length runs, no adjacent same-mark runs). Each block becomes exactly one node; the module reuses `WordCount`-compatible structure so `wordCount()` in the model package works unchanged.

### Database: title_page table (new migration)

Fountain title keys must survive save/load (docs/07 §3: "Title-page metadata" lives in SQLite). New migration in `migrations/app/` (project schema):

```sql
CREATE TABLE title_page (
    doc_id      TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    title       TEXT NOT NULL DEFAULT '',
    credit      TEXT NOT NULL DEFAULT 'Written by',
    author      TEXT NOT NULL DEFAULT '',
    source      TEXT NOT NULL DEFAULT '',
    draft_date  TEXT NOT NULL DEFAULT '',
    contact     TEXT NOT NULL DEFAULT '',
    notes       TEXT NOT NULL DEFAULT '',
    updated_at  TEXT NOT NULL
);
```

`ExportDialog` initializes its fields from this table (new `load_title_page` / `save_title_page` commands or folding into document load/save) instead of defaults, and saves on export. `export_fountain_file` reads it. `import_fountain_file` writes it from `TitlePageAst`.

### Warning transport (shared-contracts)

`ImportWarning` and `ExportWarning` (same shape) are added to `packages/shared-contracts` as TS types; the review dialog renders them with kind → icon mapping.

## Components and Interfaces

### Component 1: fountain/parser.rs (text → FountainAst)

**Purpose**: Line-oriented Fountain tokenizer + block classifier. Pure; no I/O, no Tauri.

**Interface**:
```rust
/// Parse Fountain source. `mode` disables sigil handling for plain-text
/// imports (see §Plain text).
pub fn parse_fountain(source: &str, mode: ParseMode) -> FountainAst;

pub enum ParseMode { Fountain, PlainText }
```

**Responsibilities**:
- Normalize CRLF/CR → LF, strip UTF-8 BOM.
- Split into "sections" (title page vs body) at the first blank-line gap where the first non-empty body line is not a `key:` title key.
- Tokenize body into blocks separated by blank lines; within dialogue blocks, split parenthetical runs.
- Apply inline mark parsing per line (`*`, `**`, `***`, `_`) producing `Vec<InlineRun>`; unbalanced sigils stay literal.
- Detect and warn on every unsupported construct in the table above.
- Track 1-based line numbers for every warning.
- Never fail on malformed input — the only hard error is invalid UTF-8 at the command layer.

**Loop invariant (block loop)**: every source line is consumed exactly once and classified into exactly one of: part of the current block, blank separator, or dropped-with-warning construct. The sum of consumed lines equals total lines; verified by a debug assertion and exercised by a property test.

### Component 2: fountain/mod.rs (conversion)

**Purpose**: AST ↔ node JSON both directions; the module's public surface for commands and tests.

**Interface**:
```rust
pub fn import_fountain(source: &str) -> ImportResult;   // ParseMode::Fountain
pub fn import_plain_text(source: &str) -> ImportResult; // ParseMode::PlainText

pub struct ImportResult {
    pub content_json: String,     // serialized ScreenplayDocument
    pub title_page: TitlePageAst, // empty for PlainText
    pub warnings: Vec<ImportWarning>,
    pub element_counts: ElementCounts, // for the review dialog
}

pub struct ElementCounts {
    pub scene_heading: u32, pub action: u32, pub character: u32,
    pub dialogue: u32, pub parenthetical: u32, pub transition: u32,
    pub shot: u32, pub section_heading: u32,
}

pub fn export_fountain(
    content_json: &str,
    title_page: &TitlePageAst,
) -> Result<String, Vec<ExportIssue>>;
```

**Responsibilities**: AST→node-JSON serialization with run merging; node-JSON→AST deserialization (a small walker mirroring `pdf/parse.rs::walk_node` but preserving `section_heading` and all three marks); export-side forced-prefix computation (the "would this re-parse as another element?" check reuses the classifier by construction: export calls the classifier on the candidate line before emitting).

### Component 3: fountain/export.rs (node JSON → text)

**Purpose**: Emit Fountain text from the AST.

**Responsibilities**:
- Title page block first (`Title: ...` etc., only non-empty keys).
- Blank line between every block; two blank lines before scene headings (Fountain convention).
- Forced sigils per the mapping table; escape literal `*`/`_`.
- Warn (via returned `ExportIssue`, not a hard error) on empty character text, control-character sanitization.
- Never mutate the source JSON.

### Component 4: backup.rs (SQLite snapshot, rotation, directory copy)

**Purpose**: Project-level backup primitives.

**Interface**:
```rust
pub struct BackupManifest {
    pub created_at_utc: String,       // ISO-8601, also used as timestamp slug
    pub app_version: String,
    pub project_name: String,
    pub sqlite_ok: bool,              // PRAGMA quick_check after VACUUM INTO
    pub files_copied: u32,
    pub total_bytes: u64,
}

/// Create a full backup of the open project in `dest_root`:
/// `<dest_root>/<name>-backup-<YYYYMMDD-HHMMSS>/`
/// project.json — byte copy
/// project.sqlite — VACUUM INTO (online, consistent, includes WAL state)
/// assets/ , exports/ — recursive copy (skips symlinks, warns)
/// backups/ — never copied into a backup (no recursion)
pub async fn create_backup(
    project_dir: &Path,
    pool: &sqlx::SqlitePool,
    dest_root: &Path,
) -> Result<BackupManifest, AppError>;

/// Keep the newest `keep` backups named `<name>-backup-*`
/// under `dir`; delete older ones. Returns deleted paths.
pub fn rotate_backups(dir: &Path, keep: usize) -> Result<Vec<PathBuf>, AppError>;

/// Restore a backup directory into `restore_dir` (must not exist).
/// Refuses if target exists. Copies all children; no path escapes
/// (every resolved target must stay under restore_dir).
pub fn restore_backup(
    backup_dir: &Path,
    restore_dir: &Path,
) -> Result<BackupManifest, AppError>;
```

**Responsibilities / rules**:
- **SQLite via `VACUUM INTO`** — executes on the live pool; produces a defragmented, standalone, consistent database file (WAL content folded in), which is exactly what docs/07 §8 requires over raw file copy. Path is parameterized (no string interpolation of user input into SQL).
- The internal automatic backup target is `<project>/backups/`; destination must never be inside the project's own `backups/` recursion chain — `create_backup` skips the `backups/` child when copying, and rotation only deletes within it.
- **Rotation**: `keep = 5`. Name-sort the `*-backup-*` entries (timestamp format is lexicographically ordered); delete the rest. Deletion failure of one entry is a warning, not an abort.
- **Restore never overwrites**: `restore_dir` must not exist. After copy, validate `project.json` parses before reporting success.
- **Automatic backup on open**: `project_service::open_project` calls `create_backup(dest_root = <project>/backups)` then `rotate_backups(keep = 5)` after the single-writer guard passes. A failure of the automatic backup must not block opening the project — it surfaces as a non-fatal warning through the open result.

### Component 5: archive.rs (zip export)

**Purpose**: Whole-project zip archive.

**Interface**:
```rust
/// Zip the entire project directory (excluding `backups/`) to `output_path`,
/// written via temp file + rename. Entry names are the project dir name +
/// relative path (forward slashes). Returns entry count + compressed size.
pub fn export_archive(
    project_dir: &Path,
    output_path: &Path,
) -> Result<ArchiveResult, AppError>;
```

**Responsibilities**:
- `zip` crate, `Stored`→`Deflated` compression for `.sqlite`/`.json`/text; skip `.DS_Store`-style junk and the `backups/` child.
- Skips symlinks (warning per skipped entry).
- Atomic write: write to `.<name>.tmp-<uuid>` in the same directory, fsync, rename.
- Deterministic entry order (sorted relative paths) so archives are diffable.

### Component 6: commands/import_export.rs (Tauri boundary)

**Purpose**: The seven new commands. Orchestration only.

```rust
#[derive(Deserialize)]
pub struct ImportFileRequest {
    pub path: String,          // absolute, from native open dialog
    pub project_id: String,
    pub document_name: String, // user-editable, default = file stem
}

#[derive(Serialize)]
pub struct ImportFileResult {
    pub document: Document,        // created row
    pub element_counts: ElementCounts,
    pub warnings: Vec<ImportWarning>,
}

#[tauri::command]
pub async fn import_fountain_file(
    req: ImportFileRequest, state: State<'_, AppState>,
) -> Result<ImportFileResult, AppError>;

#[tauri::command]
pub async fn import_text_file(/* same shape */) -> Result<ImportFileResult, AppError>;

#[derive(Deserialize)]
pub struct ExportFountainRequest {
    pub project_id: String,
    pub doc_id: String,
    pub output_path: String,
}
#[derive(Serialize)]
pub struct ExportTextResult {
    pub output_path: String,
    pub warnings: Vec<ImportWarning>, // same shape
}

#[tauri::command]
pub async fn export_fountain_file(req: ExportFountainRequest, state: State<'_, AppState>)
    -> Result<ExportTextResult, AppError>;

#[tauri::command]
pub async fn export_text_file(req: ExportFountainRequest, state: State<'_, AppState>)
    -> Result<ExportTextResult, AppError>;

#[derive(Deserialize)]
pub struct BackupRequest { pub project_id: String, pub destination_dir: String }

#[tauri::command]
pub async fn backup_project(req: BackupRequest, state: State<'_, AppState>)
    -> Result<BackupResult, AppError>;   // { path, manifest }

#[tauri::command]
pub async fn restore_backup(
    backup_path: String, restore_dir: String,
) -> Result<RestoreResult, AppError>;

#[tauri::command]
pub async fn export_project_archive(
    project_id: String, output_path: String, state: State<'_, AppState>,
) -> Result<ArchiveResult, AppError>;
```

**Import flow (fountain and text share it)**:
1. Read file to `String` (hard error on non-UTF-8: report bytes offset).
2. `import_fountain` / `import_plain_text` (pure).
3. Open project pool; insert document row (name, timestamps) and content (schema_version 1, content_json, word_count via shared Rust word counter), plus `title_page` row for Fountain imports.
4. Return metadata + counts + warnings. The document is already persisted; "Discard" in the review dialog calls the existing `delete_document` command.

**Export flow**: load content + title_page from the pool → pure convert → atomic write (same temp+rename pattern as `export_pdf`).

### Component 7: Frontend — ImportDialog, ImportReviewDialog, ExportDialog, BackupPanel

**ImportDialog** (`apps/desktop/src/features/screenplay/ImportDialog.tsx`): File > Import menu (Fountain `.fountain,.txt` / Plain text `.txt`); native open dialog via `dialog` plugin; name field (default file stem); calls the import command; on success opens **ImportReviewDialog**.

**ImportReviewDialog**: 
- Element summary table (counts per type) — data straight from `ElementCounts`.
- Warnings list: icon per `WarningKind`, monospace excerpt, line number.
- Actions: **Keep imported document** (navigates to it in the workspace) / **Discard** (deletes the document, stays). Discard requires a confirm step since it deletes content.
- For plain-text imports, every heuristically-guessed element additionally shows a `HeuristicGuess` badge so the user knows the structure is inferred, per docs/06 §9 ("allow the user to review/confirm detected elements").

**ExportDialog** (extended): format selector — PDF (existing) / Fountain / Plain text. Fountain and text reuse the title-page field section (now loaded from DB). Output path via native save dialog with `.fountain` / `.txt` filter. Post-export summary: element count, warning count, path.

**BackupPanel** (`apps/desktop/src/features/workspace/BackupPanel.tsx`, linked from a Settings/Project menu): Back Up Now (destination picker), Restore Backup (backup dir picker + restore-dir picker, both native), Export Project Archive (.zip save dialog), and a list of the rotating internal backups (name, timestamp, size) read via a `list_backups` query (small `list` command added to `backup.rs`'s command set). Status toasts follow the existing save-status pattern.

## Import heuristics

### Fountain block classifier (pseudocode)

```pascal
PROCEDURE classify_blocks(lines: ARRAY OF Line)
  i ← 0; expect_title_page ← true
  WHILE i < length(lines) DO
    line ← lines[i]

    IF line is blank THEN
      flush current block; i ← i+1; CONTINUE
    END IF

    IF expect_title_page AND line matches /^([A-Z][\w ]*):(.*)$/ AND key in TITLE_KEYS THEN
      consume title key (value on same line or indented following lines)
      i ← next; CONTINUE
    ELSE
      expect_title_page ← false
    END IF

    // ── dropped constructs, warn and continue ──
    IF line starts with "[[" THEN
      emit warning(Note, i, excerpt); skip to "]]"; i ← after; CONTINUE
    IF line starts with "/*" AND NOT "*/" on same line THEN
      emit warning(Boneyard, i); skip to "*/"; i ← after; CONTINUE
    IF line is "===" OR "***" THEN
      emit warning(PageBreak, i); i ← i+1; CONTINUE

    // ── section ──
    IF line starts with one-or-more "#" THEN
      level ← count of "#"; text ← rest trimmed
      push Section(min(level,6), text); i ← next block start; CONTINUE

    // ── centered text ──
    IF line starts with ">" AND ends with "<" THEN
      text ← strip ><
      push AsAction(text, reason="centered"); warn(CenteredText, i)
      i ← next; CONTINUE

    // ── forced elements ──
    IF line starts with "." AND next line non-blank AND NOT scene-prefix(line[1:]) THEN
      // ".EXT. ..." stays a scene heading (starts with recognized prefix)
      push SceneHeading(strip ".", forced=true); i ← next; CONTINUE
    IF line starts with "@" THEN
      push Character(strip "@", forced=true); i ← dialogue-consume(i+1); CONTINUE
    IF line starts with ">" AND NOT ends with "<" THEN
      push Transition(strip ">", forced=true); i ← next; CONTINUE
    IF line starts with "!" THEN
      push Action(strip "!", forced=true); i ← next; CONTINUE

    // ── heuristics (unordered list, first match wins as ordered) ──
    IF line matches scene-prefix pattern (INT./EXT./EST./I/E. case-insens) THEN
      IF line ends with "#<digits>#" THEN warn(SceneNumber, i); strip suffix
      push SceneHeading(line); i ← next; CONTINUE

    IF line is ALL-CAPS-with-optional-extension AND ends-with "TO:" THEN
      push Transition(line); i ← next; CONTINUE

    IF line matches a shot keyword THEN
      push Shot(line); i ← next; CONTINUE

    IF line is ALL-CAPS-with-optional-extension AND lines[i+1] exists AND lines[i+1] is non-blank THEN
      IF line ends with "^" THEN
        warn(DualDialogue, i)   // ^ marks dual; treat column 1 normally
      push Character(line minus trailing "^")
      i ← dialogue-consume(i+1); CONTINUE

    // ── default ──
    push Action(line); i ← next
  END WHILE
END PROCEDURE

// Consume a dialogue block: lines until blank, splitting parentheticals.
PROCEDURE dialogue-consume(start)
  j ← start
  WHILE j < length(lines) AND lines[j] is non-blank DO
    IF lines[j] starts with "(" THEN
      push Parenthetical(lines[j]); j ← j+1
    ELSE
      collect consecutive non-"(" lines into buffer
      push Dialogue(buffer joined with "\n"); j ← after buffer
    END IF
  END WHILE
  RETURN j
END PROCEDURE
```

**ALL-CAPS-with-optional-extension test** (used for character, transition, shot):
```pascal
is_caps_line(s):
  letters ← s with digits/punctuation/spaces removed
  RETURN letters non-empty AND letters is uppercase
  // "(V.O.)", "(CONT'D)", "#5" don't break the test; "Bob" does
  // a line with no letters at all (e.g. "-----") is NOT caps
```

Character detection additionally requires the *next* line to be non-blank (a lone all-caps line followed by a blank is action — the standard Fountain disambiguation, answering the "≤ 2 consecutive caps lines" heuristic: consecutive standalone caps lines are action, e.g. montages).

### Plain-text import (ParseMode::PlainText)

Same classifier with these differences:
- No sigil constructs (`.`, `@`, `>`, `!`, `#`, `~`, `[[ ]]` are literal text — a line starting with `@` is just action).
- No title page (no `key:` consumption; a `Title:` line is body text).
- Scene headings: `INT.`/`EXT.`/`EST.`/`I/E.` prefix match, case-insensitive (also `INT.`/`EXT.` merged `INT/EXT.`).
- Character: all-caps line followed by non-blank line (same rule).
- Transition: all-caps line ending in `TO:` that is *not* followed by a non-blank line (otherwise `CUT TO:` style false positives swallow dialogue; a `TO:` line followed by text is treated as action with a `HeuristicGuess` warning).
- Every element produced by a heuristic (everything except blank-line structure) carries a `HeuristicGuess` warning listing the line and inferred type, so the review dialog shows the full inference list. This implements docs/06 §9's "allow the user to review/confirm detected elements".

### Plain-text export

Node JSON → text, no sigils:
- `scene_heading`: uppercase text, blank line before (two before if not at start).
- `character`: text as stored (already uppercase by convention).
- `dialogue`, `parenthetical`: as-is, blank-line separated from the cue.
- `transition`: uppercase text.
- `shot`: uppercase text.
- `section_heading`: `ACT i — text`? **Decision:** emit as a centered-ish plain line `== text ==` to visually mark it, documented in the export summary (plain text can't preserve structure — docs/06 §9).

## Correctness properties

Universal statements the implementation must satisfy, verified by the property tests above:

- **P1 (Fountain round-trip).** For every `ScreenplayDocument` over the supported subset: `import(export(doc)) ≡ doc` and the import produces zero warnings.
- **P2 (No silent loss).** For every Fountain source: every non-blank source line either (a) appears in some node of the imported document, or (b) is covered by at least one `ImportWarning`. Same for export: every node appears in output text or is warned.
- **P3 (Line accounting).** For every parse: the number of lines consumed by block classification plus lines consumed as dropped constructs equals the total line count (debug assertion in the parser loop).
- **P4 (Plain-text safety).** For every document: `import(export_plain_text(doc))` retains all non-whitespace source text; element classification may differ, and each differing classification carries a `HeuristicGuess` warning.
- **P5 (Backup consistency).** For every successful `backup_project`: the produced `project.sqlite` passes `PRAGMA quick_check`, and the set of copied top-level entries is exactly `{project.json, project.sqlite, assets, exports}`.
- **P6 (Restore non-destructive).** For every `restore_backup` invocation that returns success: the pre-existing contents of `restore_dir` (which must have been empty/nonexistent) are unchanged, and no file is written outside `restore_dir`.
- **P7 (Rotation bound).** After any `rotate_backups(dir, 5)`, the number of `*-backup-*` entries in `dir` is ≤ 5, and the 5 newest (by timestamp slug) are retained.
- **P8 (Export atomicity).** For every export command: success is reported only after the atomic rename completes; on any failure, no partial file exists at `output_path`.
- **P9 (Deterministic archives).** For an unchanged project directory, two `export_project_archive` invocations produce byte-identical entry-name sequences and identical entry content (zip metadata timestamps normalized).

## Error handling

| Scenario | Detection | Response | Recovery |
|---|---|---|---|
| Non-UTF-8 import file | `read_to_string` fails / byte check | `AppError::Validation` with byte offset | none needed; user told to re-save as UTF-8 |
| Empty import file | 0 blocks parsed | Import proceeds: creates a doc with one empty action node, warning `file was empty` | user can discard |
| Import destination DB locked | SQLite busy | mapped `AppError::Database`, retry via existing busy timeout | retry after close of other instance |
| Output path unwritable | create temp fails | `AppError::Io`, temp cleaned up | user picks new path |
| Backup VACUUM INTO fails | SQL error | backup aborts before any file copy; partial destination dir removed | retry |
| Restore target exists | path check | hard refusal (`AppError::Validation`) | user chooses new dir |
| Zip write interrupted | io error mid-archive | temp file removed, no rename | retry |
| Path traversal in restore entries | resolved path not under `restore_dir` | skip entry + `PathIssue` warning, never an escape | — |
| Disk full | write_all error | mapped IO error, temp removed | user frees space |
| Export of empty document | 0 nodes | emits title page only (or empty file for text), warning `document had no content` | — |

All warning lists are capped at 100 entries in the UI (scrollable); the full list is returned regardless.

## Testing strategy

### Unit (cargo test, pure modules)

- `fountain/parser.rs`: one test per mapping-table row (import direction), one per unsupported construct (warning emitted, text preserved or dropped per table), CRLF/BOM normalization, unbalanced sigil literals, title-page multi-line values, dual `^` handling, consecutive-caps-lines-are-action case.
- `fountain/mod.rs`: AST→JSON→AST stability (run merging, level clamp).
- `fountain/export.rs`: forced-sigil emission (`!`/`@`/`>`/`.` cases), mark escaping, `***bold italic***`.
- `backup.rs`: rotation keeps 5, deletes oldest first, tolerates non-matching entries in the dir; restore refuses existing target; restore validates manifest.
- `archive.rs`: deterministic entry order, skips `backups/`, skips symlinks.

### Property-based round-trip tests (exit gate)

Using `proptest` on the pure conversion functions:

```pascal
PROPERTY fountain_round_trip:
  FORALL doc: ScreenplayDocument generated from the supported-subset generator
    (node types, marks, levels, text without control chars)
  LET text  = export_fountain(doc)
  LET doc2  = import_fountain(text)
  ASSERT normalize(doc) == normalize(doc2)
  ASSERT doc2.warnings == []   // supported subset exports warning-free

PROPERTY plain_text_import_never_loses_text:
  FORALL doc
  LET text = export_plain_text(doc)
  LET doc2 = import_plain_text(text)
  // every non-blank source line's text appears in doc2 node texts
  ASSERT all source text fragments present in doc2
```

`normalize` = canonical node order, merged runs, whitespace-trimmed text, uppercase scene headings/characters (render-time normalization rules). The generator excludes the unsupported constructs by construction; separate example tests cover each unsupported construct's warning.

### Fixture suite (integration, `cargo test` + `tauri::test` or direct command fns)

Files under `apps/desktop/src-tauri/tests/fixtures/` (each paired `.fountain` + expected node JSON snapshot):
- `short.fountain` (all 8 element types + marks).
- `title-page-full.fountain` (every key).
- `centered.lyrics.notes.fountain` (unsupported constructs → warnings).
- `dual-dialogue.fountain`.
- `page-break.fountain`.
- `unicode.fountain` (typographic punctuation, non-ASCII).
- `empty.fountain`, `no-title-page.fountain`, `crlf.fountain`.
- Plain-text: `plain-mixed.txt`, `plain-false-cuts.txt` (CUT TO: ambiguity case).

### Manual/QA

- Import a real-world Fountain script from the public Fountain examples repository (documented in the fixture README), review warning quality.
- Backup → restore to new location → open restored project → edit → save (full lifecycle).
- Archive export → inspect zip in a standard archiver.

## Performance considerations

- Parser is single-pass O(lines); a 120-page script (~20k lines) parses in single-digit ms. No async needed inside the pure module.
- `VACUUM INTO` rewrites the database (size-proportional I/O); acceptable on open (one-time, offline). If profiling later shows multi-second open times on large projects, M6 can move the automatic backup off the open path.
- Zip deflate of a text-heavy project is I/O bound; run on `tokio::task::spawn_blocking` inside the command (state pool access stays async).

## Security considerations

- All user-supplied paths (import path, output path, backup destination, restore dir) come from native dialogs and are used as-is after existence checks; `VACUUM INTO` path is passed as a bound parameter, never string-spliced into SQL.
- Restore copy validates every resolved destination stays under `restore_dir` (no `..` or symlink escape) — same policy as docs/07 §7 path safety.
- Archive creation never follows symlinks (`symlink_metadata` check), so a malicious project dir cannot exfiltrate files outside the project root into the zip.
- No network access anywhere in this milestone (docs/07 §9).

## Dependencies

New Rust crates (workspace `Cargo.toml`):
- `zip = "2"` — archive export (behind `deflate` default features).
- `proptest = "1"` (dev) — property tests.

Existing reused: `sqlx` (VACUUM INTO, pool), `serde`/`serde_json`, `time`, `uuid`, `printpdf`-style atomic-write helpers in `fs.rs`. Frontend: existing `@tauri-apps/plugin-dialog`, no new npm dependencies.

## File/module layout (new code)

```text
apps/desktop/src-tauri/src/
  infrastructure/
    fountain/
      mod.rs        # public surface: import_fountain, export_fountain, types
      model.rs      # AstBlock, FountainAst, TitlePageAst, ImportWarning
      parser.rs     # classifier (ParseMode::Fountain | PlainText)
      export.rs     # AST -> text (sigil / no-sigil modes)
      tests.rs      # unit + property tests, fixture loading
    backup.rs       # VACUUM INTO, rotation, copy, restore
    archive.rs      # zip
  commands/
    import_export.rs  # 7 new commands (+ list_backups)
apps/desktop/src/features/
  screenplay/
    ImportDialog.tsx
    ImportReviewDialog.tsx
    ExportDialog.tsx      # extended: format selector
  workspace/
    BackupPanel.tsx
apps/desktop/src-tauri/migrations/app/<next>/   # title_page table
apps/desktop/src-tauri/tests/fixtures/         # fountain + txt fixtures
```

Frontend menu wiring: `WorkspaceTopBar.tsx` gains File > Import / Export entries; a Settings entry opens `BackupPanel`.
