# 01 — Product Brief

## 1. Product

**Working name:** FRAMEWRIGHT  
**Product type:** Local-first desktop application  
**Phase 1 product:** Professional screenplay-writing environment  
**Initial development platform:** Linux/Ubuntu, with cross-platform architecture for Windows and macOS.

## 2. Vision

Give screenwriters a beautiful, dependable place to develop and write screenplays, with professional formatting and reliable local ownership of their work.

The experience should feel calm and focused rather than like a complicated production dashboard. It should be fast to open, easy to understand, keyboard-friendly, and trustworthy with important creative work.

## 3. Product principles

1. **Writing first:** The editor is the primary experience. Navigation and tools must not compete with the page.
2. **Local-first:** Projects work without an account, network connection, or hosted backend.
3. **Professional output:** Screenplay PDFs and interchange files must preserve structure and formatting.
4. **User ownership:** Projects and assets are accessible as ordinary local files in a documented project format.
5. **Reliable by design:** Autosave, recovery, backups, and clear save status are core functionality.
6. **Structured content:** Screenplay elements are semantic document nodes, not merely paragraphs styled to look different.
7. **Progressive complexity:** Common writing tasks are simple; advanced controls are available without cluttering the default interface.
8. **Extensible, not over-engineered:** Keep clear module boundaries for future product domains, but implement only what Phase 1 needs.

## 4. Primary users

- Screenwriters writing short films, features, pilots, and episodic work.
- Independent filmmakers who write and direct their own projects.
- Film students learning professional screenplay conventions.
- Writers who need standard screenplay PDF and exchange formats.

## 5. Core user outcomes

A user must be able to:

- Create and name a project.
- Create one or more screenplay documents in a project.
- Write using screenplay element formatting.
- Navigate between elements using keyboard-first controls.
- Move around a screenplay using scene and character navigation.
- Review page count and estimated running time.
- Save automatically and see whether work is saved.
- Reopen projects later with formatting and content intact.
- Export a professional PDF.
- Import and export Fountain and Final Draft FDX where supported.
- Back up and restore project work.

## 6. Experience goals

- A new user can create a project and begin writing within one minute.
- The editor remains responsive during long scripts.
- The page is visually close to a conventional screenplay page.
- Toolbars and side panels are secondary and collapsible.
- The user can write for long sessions without fighting formatting.
- The application communicates save failures clearly and never pretends unsaved work is safe.

## 7. Phase 1 non-goals

Do not build these in Phase 1:

- Script breakdown and production element tagging.
- Shot lists and storyboards.
- Stripboards and shooting schedules.
- Call sheets, crew contacts, locations, calendars, task boards.
- Team accounts, online collaboration, cloud synchronization.
- AI writing, AI analysis, RAG, model integrations.
- Mobile or web versions.
- Plugin marketplace.
- Billing, subscriptions, analytics, telemetry requiring network access.

The data model should allow future modules to reference stable screenplay, scene, and character identifiers. Do not implement future modules prematurely.

## 8. Product quality bar

Do not call the product complete merely because a demo script looks good. It must handle long documents, edge cases, import/export round trips, interrupted saves, malformed input, and real keyboard workflows. The exported PDF is a first-class product output.
