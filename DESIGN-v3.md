# Math Canvas — Updated Interface Design

**Status:** Implemented as v3.0 — 2026-12-01. User's brief below, plus the review fixes in §Revisions (approved by the user Dec 1), all built. R1–R8 are in, except R3's manual split/merge (grouping itself works; the menu action is not wired up yet) and `.md` export (planned, see README). v2.1 remains in the repo for reference (`app.js`, `vault.js`, `canvas.js`).

## Main Layout

The application uses a three-part layout:

1. **Left Sidebar:** File system and canvas navigation.
2. **Main Canvas:** Infinite interactive mathematical workspace.
3. **Optional Right Sidebar:** Contextual tools and properties.

```text
┌───────────────┬──────────────────────────────────────────────┐
│ MATH CANVAS   │  Untitled Canvas              ⚙    ⋯        │
│               ├──────────────────────────────────────────────┤
│ 🔍 Search     │                                              │
│               │  ✎ Draw   T Text   ∑ Math   Eraser   Select  │
│ FILES         │                                              │
│               │                                              │
│ ▼ Canvases    │       2x + 5 = 15                            │
│   📄 Algebra  │       2x = 10                                │
│   📄 Calculus │       x = 5                                  │
│   📄 Physics  │                                              │
│               │                                              │
│ ▼ Folders     │                   √(144) = 12                │
│   📁 School   │                                              │
│   📁 Personal │                                              │
│               │                                              │
│ ★ Favorites   │                                              │
│               │                                              │
│ ⚙ Settings    │                              Zoom: 100%      │
└───────────────┴──────────────────────────────────────────────┘
```

## Left Sidebar — File System

Keep the familiar Obsidian-style file explorer.

### Features
- Create and delete canvases.
- Create nested folders.
- Rename canvases.
- Drag and drop files.
- Favorites.
- Recent canvases.
- Search.
- Context menus.
- Collapsible folder trees.

Each canvas should save its own drawing, text, equations, and layout.

### File Structure

```text
MathCanvas/
├── School/
│   ├── Algebra.canvas
│   ├── Calculus.canvas
│   └── Physics.canvas
├── Personal/
│   └── Scratchpad.canvas
└── Favorites/
```

Use a native canvas file format rather than Markdown files, since the application needs to preserve free positioning, handwriting, and drawing data.

## Main Workspace — Infinite Canvas

The canvas is the primary focus of the application.

### Input Methods

- Freehand drawing with mouse, touch, or stylus.
- Typed text anywhere on the canvas.
- Mathematical expression input.
- Handwriting recognition.
- Mathematical symbol recognition.

### Live Mathematics

When the application recognizes a mathematical expression, it should calculate the answer automatically.

Example:

```text
2x + 5 = 15
2x = 10
x = 5
```

Answers should appear beside or below the expression.

Users should be able to edit the original expression and have the result update automatically.

### Canvas Controls

- Infinite scrolling.
- Zoom in and out.
- Pan around the canvas.
- Undo and redo.
- Select and move objects.
- Resize objects.
- Erase strokes.
- Clear canvas.

## Toolbar

A floating or top-mounted toolbar containing:

- Draw
- Text
- Math
- Eraser
- Selection
- Shapes
- Undo
- Redo

The toolbar should remain compact and unobtrusive.

## Right Sidebar

Optional and collapsible.

Contains contextual information for selected objects:

- Recognized mathematical expression.
- Calculated answer.
- Variables.
- Calculation settings.
- Object properties.

## Storage

Each canvas should save its contents locally, including:

- Drawing strokes.
- Text elements.
- Mathematical expressions.
- Calculated results.
- Object positions.
- Zoom and viewport position.

## Core Design Principle

The application should look and feel like Obsidian, but function like Apple Math Notes.

**The left side organizes your work. Everything else is an open mathematical workspace.**

---

## Build notes (assistant, 2026-12-01 — not part of the user's brief)

Two things in this design change v2 in ways that are hard to reverse, so they
need a decision before building:

1. **`.canvas` instead of `.md`.** v2's vault is plain Markdown so the notes
   open in Obsidian. A native JSON `.canvas` format is the right call for free
   positioning and ink, but it breaks that. Mitigation: keep `.md` export
   (serialised in reading order) and migrate v2 notes into canvases
   automatically, so nothing is lost.
2. **Solver order on a free canvas.** v2 evaluates top-to-bottom. On an
   infinite canvas there is no "top-to-bottom" — variables have to resolve by
   position (read order: top, then left) and re-resolve when an object moves.
   That is the hardest part of this build, along with select/move/resize and
   undo/redo history.

Everything else reuses v2.1 as-is: `math.js` (parser/solver), `latex.js`
(LaTeX), `recognise.js` (on-device TrOCR handwriting model, already verified),
KaTeX, and the Obsidian shell (sidebar, tabs, palette, theme).

## Revisions (2026-12-01 — review fixes, approved by the user)

These are decisions added to the brief after the design review. The user's
original text above is unchanged.

### R1. Equation solving is a named v3 feature
The headline example (`2x + 5 = 15` → `2x = 10` → `x = 5`) requires
isolating a variable, which v2 cannot do — v2 only evaluates expressions and
assignments. So v3 scope includes linear-equation solving (the old M6):
`ax + b = c` solves to `x = (c − b) / a`, shown beside the expression, and
the solved value becomes a variable for later objects. Non-linear and
multi-variable equations are out of scope for v3.0 and show "can't solve that
yet" instead of a wrong answer.

### R2. Reading order is defined, not implied
Objects are evaluated in reading order: top-to-bottom, then left-to-right.
Two objects count as being on the same row when their vertical centres are
within 40 px of each other at 100% zoom (scaled by zoom). Moving an object
re-solves the whole canvas in the new order. A variable used before it is
defined shows "not defined yet" on the using object, not a stale value.
A circular reference (x depends on y, y depends on x) shows a ⚠ on both
objects and neither solves.

### R3. Strokes are grouped into expressions by distance and pause
One ink object = one expression. Strokes join the current expression when
they start within 60 px of its bounding box (at 100% zoom) and within 1.5 s
of the previous stroke; otherwise they start a new expression. The user can
also split one expression into two, or merge two, from the selection menu.
Recognition runs per ink object, 1.2 s after its last stroke, exactly as in
v2.1.

*Status 2026-12-01: grouping is implemented; the manual split/merge menu
action is not wired up yet.*

### R4. Storage is IndexedDB, not localStorage
localStorage caps around 5 MB; a few pages of ink exceed that. Canvas data
(objects, strokes, viewport) lives in IndexedDB; localStorage keeps only
settings and the canvas index. Export is a `.canvas` JSON file; import reads
one back. The vault JSON export from v2 still works for the old notes.

### R5. The `.canvas` format is versioned
Every `.canvas` file carries `formatVersion: 3`. The loader accepts the
current version and migrates older ones; unknown future versions refuse to
open with a clear message rather than silently mangling the canvas. v2 notes
migrate automatically on first open: each text block becomes a text object,
each ink block an ink object, stacked top-to-bottom in the original order.
`.md` export serialises objects in reading order (R2).

### R6. Favorites is a flag, not a folder
A canvas is favourited with a star; ★ Favorites in the sidebar is a virtual
collection of flagged canvases, not a folder on disk. Unfavouriting removes it
from the list without moving or deleting anything.

### R7. Touch: one finger draws, two fingers pan
One-finger / stylus draws; two-finger drag pans; pinch zooms. Mouse: drag
with the Select tool (or Space+drag) pans, wheel zooms, Ctrl+wheel zooms to
the cursor. Zoom range 25–400%, with a "fit to content" button.

### R8. The remaining details, pinned down
- **Shapes tool:** line, rectangle, ellipse, arrow. Shapes are plain drawing
  objects — they are never read as math.
- **Eraser:** stroke-level by default (tap a stroke to delete it); a
  partial-erase mode that splits a stroke is out of scope for v3.0.
- **Undo/redo:** per canvas, in-memory history of object edits (add, move,
  resize, edit, delete, clear). Text typing collapses into one step per
  editing session, not per keystroke.
- **Right sidebar "Calculation settings":** the v2 settings, reused —
  Deg/Rad and solution colour. No new settings in v3.0.
- **Keyboard:** Ctrl/Cmd+Z / Shift+Z undo/redo, Ctrl/Cmd+D duplicate
  selection, Delete removes the selection, Esc deselects.
- **Resize:** text and math objects reflow/re-render at the new width; ink
  objects scale their strokes as vectors.
