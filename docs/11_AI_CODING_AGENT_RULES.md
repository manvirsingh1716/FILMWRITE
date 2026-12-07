# 11 — Instructions for AI Coding Agents

You are implementing FRAMEWRIGHT, a professional local-first desktop screenplay writer. Read all relevant files in `docs/` before making architectural or data-model changes.

## 1. Work from specifications

- Treat `docs/` as the product source of truth.
- Do not invent major features or silently change requirements.
- If two documents conflict, flag the conflict and propose an ADR.
- If a requirement is ambiguous and affects persistence, document schema, screenplay semantics, or export compatibility, ask before implementing.
- Do not broaden Phase 1 into the full production-management suite.

## 2. Implement in bounded tasks

Before coding:
1. State the task and acceptance criteria.
2. Identify the files/modules likely to change.
3. Explain the intended design briefly.
4. Identify tests.
5. Check existing code and conventions.

Then implement only the requested task. Do not generate the entire product in one pass.

## 3. Architecture rules

- Preserve modular boundaries.
- Keep business rules out of React components.
- Keep domain logic independent of Tauri, SQLite, and UI frameworks.
- Frontend must not issue arbitrary SQL.
- Use typed contracts across Tauri IPC.
- Do not create duplicate sources of truth for screenplay content.
- Do not persist editor HTML as the canonical document.
- Use stable IDs.
- Use versioned migrations.
- Avoid premature abstractions and unnecessary dependencies.

## 4. Code quality rules

- TypeScript strict mode.
- Avoid `any`; justify unavoidable use.
- Prefer small cohesive modules.
- Handle errors explicitly.
- Avoid silent fallback behavior that hides data loss.
- No dead code, fake buttons, placeholder screens presented as finished features, or TODO-only implementations in a release milestone.
- Do not change dependency versions without a reason.
- Do not use deprecated APIs when a maintained supported API exists.
- Follow formatting and lint rules.

## 5. User-data protection rules

- Never overwrite user content without an explicit, safe workflow.
- Never report a save/export as successful before persistence/write succeeds.
- Preserve unsaved in-memory content after a save failure.
- Validate imported data.
- Make destructive operations confirmable and recoverable where possible.
- Test migration and backup/restore behavior.
- Do not make network requests with project content in Phase 1.

## 6. UI rules

- Match `08_UI_UX_ACCESSIBILITY.md`.
- Prefer reusable design-system components.
- Keep the screenplay page central and uncluttered.
- All controls need real behavior, accessible names and keyboard support.
- Do not use placeholder data in production workflows.
- Test light and dark themes.
- Do not copy another product's exact UI.

## 7. Test rules

- Add tests with each feature.
- Run relevant tests after each bounded change.
- Run typecheck/lint/Rust checks before declaring completion.
- Report tests actually run and their results.
- Never claim tests passed if they were not executed.
- Include regression tests for bugs.

## 8. Communication format for each task

Report:
- What changed.
- Important design decisions.
- Files created/modified.
- Tests run and results.
- Known limitations.
- Next smallest task.

Do not start the next milestone automatically. Wait for the user/developer workflow to authorize it.
