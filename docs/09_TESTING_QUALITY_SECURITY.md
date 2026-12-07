# 09 — Testing, Quality and Security

## 1. Quality philosophy

User screenplay data is valuable. Data integrity, predictable editing, and correct exports outrank rapid feature count.

Every feature must include acceptance criteria and tests. Do not merge code merely because it compiles or looks correct in a screenshot.

## 2. Test layers

### Domain/unit tests
- Document schema validation.
- Stable ID preservation.
- Scene extraction.
- Character extraction.
- Heading parsing.
- Element conversion rules.
- Serialization and migration.

### Editor tests
- Enter/Tab behavior for each element.
- Splitting and merging blocks.
- Undo/redo.
- Autocomplete.
- Paste and multi-block paste.
- Selection across node types.
- Unicode and IME input.
- Find/replace.

### Persistence integration tests
- Create/open/close project.
- Save/load document.
- Transaction rollback.
- Migration from each supported schema version.
- Read-only directory.
- Disk/write failure simulation.
- Recovery after interrupted session.
- Backup and restore.

### Import/export tests
- Fountain fixtures and round trips.
- FDX fixtures and compatibility cases.
- PDF visual regression fixtures.
- Plain-text conversion.
- Malformed/oversized import inputs.

### E2E tests
- Create project -> create screenplay -> write -> close -> reopen.
- Export PDF and verify output exists and has expected pages.
- Import Fountain -> edit -> export.
- Recover after simulated abnormal termination.
- Complete core workflow using keyboard only.

## 3. Test fixtures

Maintain a version-controlled fixture collection:
- Empty screenplay.
- Short screenplay.
- Long feature-length screenplay.
- Many scenes.
- Repeated and aliased character names.
- Dialogue spanning pages.
- Dual dialogue if supported.
- Long action paragraphs.
- Parentheticals.
- Transitions.
- Unicode names and punctuation.
- Unusual scene headings.
- Fountain files with supported and unsupported syntax.
- FDX samples from multiple versions where legally available.

Do not commit copyrighted screenplay samples without permission. Use original synthetic fixtures or appropriately licensed examples.

## 4. Performance

Set a reference development machine and measure:
- Cold application startup.
- Project open time.
- Time to render first editor view.
- Typing latency in a long document.
- Scene navigation.
- Save latency.
- PDF export time.

Avoid invented performance claims. Record baseline measurements and regressions.

## 5. Security

- Follow Tauri least-privilege capabilities.
- Do not expose arbitrary shell commands to the frontend.
- Restrict filesystem operations to user-selected paths and approved project roots.
- Validate all imported file structures and sizes.
- Disable unsafe XML external entity processing for FDX.
- Prevent archive path traversal.
- Sanitize any rendered imported HTML; preferably do not accept arbitrary HTML as canonical content.
- Keep secrets out of source control.
- No remote code execution or plugin loading in Phase 1.
- No network requirement for core workflows.

## 6. CI quality gates

At minimum, CI should run:
- TypeScript typecheck.
- ESLint.
- Prettier check.
- Frontend unit tests.
- Rust tests.
- Clippy.
- Rust formatting check.
- Build/package smoke test on supported CI runners.

E2E and PDF visual tests may run in a dedicated workflow if system dependencies make the main CI job too heavy.

## 7. Definition of done for a task

A task is complete only when:
- Acceptance criteria are met.
- Tests are added/updated.
- Errors are handled.
- Accessibility has been considered.
- No unrelated files or dependencies were changed without reason.
- Documentation is updated if behavior or contracts changed.
- The app builds and relevant tests pass.
