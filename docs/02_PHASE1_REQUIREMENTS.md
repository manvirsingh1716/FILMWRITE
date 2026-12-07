# 02 — Phase 1 Product Requirements

## 1. Scope and priority

Priority labels:
- **P0:** Required for Phase 1 release.
- **P1:** Strongly desired; may follow the first usable internal build.
- **P2:** Deferred unless implementation is low-risk and does not threaten P0.

## 2. Project and document management

### P0
- Create, rename, open, close, duplicate, and delete projects with confirmation.
- Create, rename, duplicate, and delete screenplay documents.
- Display recent projects and recently opened documents.
- Allow the user to choose the project storage location.
- Support multiple screenplay documents in one project.
- Show clear empty, loading, error, and recovery states.
- Project names and document names must not be used unsafely as filesystem paths.

### P1
- Project templates.
- Project archive operation.
- Recent-project pinning.
- User-configurable default project location.

## 3. Screenplay editor

### P0
- Semantic screenplay elements: scene heading, action, character, dialogue, parenthetical, transition, shot, and general text/section heading where appropriate.
- Element-specific formatting and keyboard behavior.
- Keyboard-first element navigation.
- Character autocomplete based on characters already present in the document.
- Scene heading suggestions based on prior locations/time-of-day values where practical.
- Undo and redo.
- Standard selection, copy, cut, paste, and multi-line editing.
- Find and replace within the current screenplay.
- Document word count, page count, and estimated runtime.
- Scene navigator with stable scene identifiers.
- Focus mode / distraction-free writing.
- Configurable display zoom without changing exported page geometry.
- Clear unsaved/saving/saved/save-error indicator.

### P1
- Character navigator and dialogue statistics.
- Scene outline/index-card view with reorder support.
- Notes attached to document or scene.
- Named manual snapshots/revisions.
- Revision comparison.
- Customizable keyboard shortcuts.

## 4. Screenplay formatting

### P0
- US Letter page size as the default.
- Standard screenplay typography using a bundled, licensed Courier-family 12-point monospaced font.
- Conventional screenplay margins and element indentation, specified in `06_FORMATTING_PAGINATION_EXPORT.md`.
- Consistent line height and paragraph spacing.
- Page numbers on screenplay pages, excluding title page as specified in the formatting document.
- Scene headings and character cues uppercase in standard screenplay output, without destructive changes to the user's source text.
- Dialogue and parenthetical widths and indentation.
- Professional title page.
- Print preview that matches exported PDF.
- Page breaks and continued-dialogue handling.

### P1
- Optional A4 page size.
- Configurable title-page fields.
- Revision colors and revision metadata (not full production revision workflow).

## 5. Import/export

### P0
- PDF export.
- Fountain import and export.
- Plain text import/export.
- Export the full project as a portable backup/archive.
- Import errors must be reported; do not silently omit content.
- Exported files must be written through a safe temporary-file-and-rename process where supported.

### P1
- Final Draft FDX import and export, with documented support matrix.
- DOCX export if it can preserve acceptable screenplay layout.
- Print dialog and OS-native PDF printing.

FDX is an interchange format, not the canonical internal database. Validate against real sample files and maintain compatibility fixtures. Never claim complete FDX compatibility until tested against representative files from multiple Final Draft versions.

## 6. Reliability

### P0
- Automatic local persistence.
- Save status visible to the user.
- Save failure is visible and recoverable.
- Application restart restores the last committed document state.
- Periodic recovery snapshots.
- Manual backup and restore.
- Database schema migrations.
- Project integrity checks.
- No silent overwrite of a project when importing or restoring.
- Long-document performance test.

## 7. Search and navigation

### P0
- Find text in current screenplay.
- Navigate to next/previous match.
- Scene list with scene heading and page/location context.
- Click scene to navigate to it.

### P1
- Search across all screenplay documents in the current project.
- Character list with first appearance and scene count.
- Filter scenes by location, INT/EXT, and day/night where metadata is available.

## 8. Settings

### P0
- Light and dark themes.
- Editor zoom.
- Default page size and screenplay font settings where supported.
- Default project directory.
- Autosave/recovery status and backup controls.
- Keyboard shortcut reference.

## 9. Acceptance criteria

A Phase 1 release candidate must pass all of the following:

1. A user can create a project and screenplay without internet access.
2. A user can write all supported screenplay element types using keyboard navigation.
3. Element formatting is consistent across the full document.
4. A 120-page representative screenplay can be opened and edited without unacceptable lag on the agreed reference machine.
5. Closing and reopening a project preserves content, structure, and stable identifiers.
6. A forced application termination does not corrupt the project; recovery restores the last committed state and identifies any recovered unsaved work.
7. PDF output has correct page size, margins, font, indentation, page numbering, and continuation behavior.
8. Fountain import/export round trips preserve supported semantic elements.
9. Unsupported import features are reported explicitly.
10. No P0 test failures or known data-loss defects remain.
11. Keyboard-only users can complete core writing workflows.
12. The app can be built and packaged reproducibly for the target OS.
