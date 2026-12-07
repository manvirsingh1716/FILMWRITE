# 08 — UI/UX and Accessibility

## 1. Visual direction

Build a calm, premium, minimal creative workspace. Use the clarity and restraint of a modern writing application, with subtle film-industry character. Do not clone ChatGPT or StudioBinder screens.

Principles:
- Writing canvas is the visual priority.
- Strong typography and spacing.
- Restrained color palette.
- Subtle borders and shadows.
- Avoid decorative gradients and excessive cards.
- Consistent iconography.
- Dark and light themes.
- No clutter around the screenplay page.
- Responsive layout within desktop window sizes.

## 2. Main application shell

### Home / project library
- Product identity.
- New project action.
- Open project action.
- Recent projects.
- Clear empty state.
- Settings.

### Writing workspace
- Compact left navigation: project/document, scenes, characters, outline.
- Center: screenplay page/editor.
- Optional right contextual panel: document info, scene details, notes.
- Top bar: document name, save status, undo/redo, search, view controls, export.
- Right panel and left sidebar must be collapsible.
- Focus mode hides nonessential UI and maximizes the writing canvas.

The screenplay page should have a neutral surrounding canvas. Page dimensions and margins must remain visually clear. Do not let the editor look like a generic chat input or web form.

## 3. Core screens

P0:
1. Project library.
2. Create/open project flow.
3. Writing workspace.
4. Title page editor.
5. Export dialog.
6. Settings.
7. Recovery prompt.
8. Error/permission states.

P1:
1. Scene outline/index cards.
2. Character navigator.
3. Revision history.
4. Notes panel.

## 4. Design system

Define tokens for:
- Background and surface colors.
- Primary/secondary text.
- Muted text.
- Borders.
- Focus ring.
- Accent color.
- Semantic success/warning/error states.
- Spacing scale.
- Typography scale.
- Radius and elevation.
- Motion duration/easing.

Use CSS variables or a central token source so themes remain consistent. Do not scatter raw hex values throughout components.

Use Lucide icons consistently. Icon-only controls require accessible labels and tooltips.

## 5. Interaction

- Common actions are discoverable.
- Keyboard shortcuts have visible menu equivalents.
- Save status is always understandable.
- Destructive actions require confirmation and explain consequences.
- Dialogs have correct focus behavior.
- No important action depends on hover alone.
- Use subtle animation; respect reduced-motion preference.
- Loading states should not block unrelated writing interactions.
- Avoid unnecessary modal dialogs during writing.

## 6. Accessibility

Target WCAG 2.2 AA principles where applicable.

Requirements:
- Keyboard navigation for all core workflows.
- Visible focus indicators.
- Semantic controls and landmarks.
- Accessible names and descriptions.
- Dialog focus trapping and restoration.
- Sufficient contrast.
- Do not rely on color alone.
- Screen-reader status announcements for save/recovery and important errors.
- Respect OS reduced-motion preference.
- Support text scaling without clipping core controls.
- Menus, autocomplete and editor controls must be operable without a mouse.

Automated accessibility checks are useful but do not replace manual keyboard and screen-reader testing.

## 7. Responsive desktop behavior

The application is desktop-first, but must handle smaller laptop windows:
- Sidebars collapse.
- Context panel becomes overlay/drawer or collapses.
- Writing canvas remains usable.
- Toolbar controls move into overflow menus.
- No horizontal scrolling for the main app shell at the minimum supported window size.

Define and test a minimum supported window size before release.
