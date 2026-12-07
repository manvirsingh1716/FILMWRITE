# FRAMEWRIGHT — Phase 1 Documentation

**Purpose:** Build a polished, dependable, local-first desktop screenplay-writing application.

This documentation is the initial product and engineering source of truth for Phase 1. It deliberately limits implementation scope to the writer experience while establishing foundations that will support future production modules.

## Read these documents in order

1. `01_PRODUCT_BRIEF.md` — product vision, users, outcomes and non-goals.
2. `02_PHASE1_REQUIREMENTS.md` — functional requirements and acceptance criteria.
3. `03_TECHNICAL_ARCHITECTURE.md` — stack, boundaries and application structure.
4. `04_SCREENPLAY_DOCUMENT_MODEL.md` — canonical document model and editor schema.
5. `05_SCREENPLAY_EDITING_BEHAVIOR.md` — element behavior, keyboard navigation and shortcuts.
6. `06_FORMATTING_PAGINATION_EXPORT.md` — page geometry, typography, pagination and exports.
7. `07_LOCAL_STORAGE_AUTOSAVE_RECOVERY.md` — project format, persistence and recovery.
8. `08_UI_UX_ACCESSIBILITY.md` — visual system, layouts and accessibility.
9. `09_TESTING_QUALITY_SECURITY.md` — test strategy, quality gates and security.
10. `10_IMPLEMENTATION_PLAN.md` — implementation sequence and milestone gates.
11. `11_AI_CODING_AGENT_RULES.md` — mandatory instructions for AI-assisted implementation.
12. `12_DECISIONS_AND_OPEN_QUESTIONS.md` — decisions made and items requiring validation.

## Product boundary

Phase 1 is a professional screenplay writer. It is not the full StudioBinder production-management suite. Do not implement breakdowns, stripboards, scheduling, call sheets, contacts, storyboards, shot lists, cloud collaboration, or AI screenplay generation in Phase 1.

The architecture must not prevent those future capabilities, but future-proofing must not delay or complicate the writer.

## Authority and conflict resolution

- These documents are the intended requirements, not permission to invent unspecified behavior.
- If requirements conflict, prioritize: data integrity and user work > screenplay correctness and interoperability > editing usability > visual polish > implementation convenience.
- Record material architectural changes as ADRs in `docs/decisions/`.
- Ask for clarification when an ambiguity changes the data model, file format, or user-visible screenplay behavior. For small UI details, choose a consistent, accessible default and document it.
- Never silently discard, rewrite, or normalize user screenplay content.

## Definition of Phase 1 done

A user can create a project, create and edit a screenplay with professional screenplay formatting and keyboard behavior, save it locally, close and reopen it without data loss, import/export supported formats, and generate a correctly formatted screenplay PDF. All critical workflows pass automated tests.
