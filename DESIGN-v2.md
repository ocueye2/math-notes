# Math Notes v2 — Design Doc

**Status:** Implemented v2.0 (M1–M4) — 2026-11-30. M5 (handwriting recognition) implemented in v2.1 — 2026-11-30: unified text+ink page, on-device TrOCR math model (`Youn-Sung/latex-finetuned-onnx`, verified end-to-end on test images), auto-read after a 1.2s pause, drawn lines feed the solver. M6 (linear-equation solving) is still not implemented; see README “Not yet”.
**Repo:** https://github.com/ocueye2/math-notes (v1, commit `35d867c`)
**Goal:** Turn the v1 web Math Notes app into an Obsidian-style workspace where you can write *and* draw on a canvas, have your text convert to LaTeX, get it solved, see the solution highlighted in a different colour, and manage files like Obsidian does.

**One-sentence version:** Obsidian's vault + file tree on the outside, Apple Math Notes' live solving on the inside, with a handwriting canvas that turns ink into LaTeX.

---

## 1. What v1 already does (don't break it)

- Type math, it solves live: `2 + 3 * 4 =` shows the answer after the `=`.
- Variables, top-to-bottom: `price = 24.99`, then `total = price * 1.08 =`.
- Notes autosave to `localStorage`; sidebar list, search, duplicate, rename, delete, export.
- **Insert answers** writes answers permanently into the note.
- Hand-written parser in `math.js` (no `eval()`): `+ - * / % ^`, parentheses, implicit multiplication (`2x`, `2(3+1)`), `sqrt/sin/cos/log/ln/abs/min/max/exp/floor/ceil/round`, constants `pi/e/tau/phi`, `%` as `/100`, Deg/Rad toggle (degrees by default).
- Drawing (added 2026-11-30): freehand sketch pad per note — mouse / finger / stylus, pressure, colours, eraser, undo, PNG export, strokes saved with the note.
- Graphing: plot `y = f(x)` from x = −10 to 10, or plot a `y = …` line from the note.
- Tests: `node tests/test-math.js` passes.

**What v1 does&#32;*not*&#32;do yet:** no handwriting-to-math recognition, no LaTeX rendering, no Obsidian-style file system (notes are opaque `localStorage` blobs, not files), no folders / links / backlinks / graph.

V2 keeps v1's behaviour as the baseline. Every v1 note must open in v2, with its text, variables, drawing, and graph intact.

---

## 2. Goals and non-goals

### Goals

1. **Look and feel like Obsidian.** Dark, quiet, dense, keyboard-first. Left file-tree sidebar, tabs, command palette, status bar. No bright "app" chrome.
2. **Type and draw on a canvas.** One surface per note that mixes typed text and freehand ink, not two separate boxes (the v1 editor + a drawing box below it).
3. **Text converts to LaTeX.** Both directions that matter:

- Typed math (`2+2`, `sqrt(144)`, `x^2`) renders as typeset LaTeX.
- Handwritten math on the canvas is recognised and converted to LaTeX (see §6 — this is the hard part, and it is phased).

4. **It gets solved.** The existing solver is extended to understand LaTeX, not just plain text.
5. **The solution is highlighted in a different colour.** Unmistakable, in both themes, and not just colour alone (see §7).
6. **File management like Obsidian.** A vault of plain `.md` files in folders, with `[[links]]`, backlinks, search, rename/move that updates links, and a graph view.

### Non-goals (for v2)

- No accounts, no cloud sync, no collaboration. Local-first, like Obsidian.
- No full LaTeX document compilation (`\documentclass`, TikZ, PDF). This is math-mode rendering only.
- No symbolic algebra system (no factoring, no step-by-step proofs). V2 solves *values* and simple equations; see §7.3 for the exact scope.
- No plugin system. Keep the core tight; a plugin API is a v3 question.
- No replacing the v1 parser. Extend it — `math.js` stays the single source of truth for solving.

---

## 3. User stories

- "I'm in class, I write `∫` — I mean, I write an integral by hand on my iPad, it turns into LaTeX, and the answer appears in green next to it."
- "I type `total = price * 1.08 =` and I can *see* it as a proper fraction / typeset equation, not just ASCII."
- "I have a folder for MTH 125, a folder for CSE 174, and I can link `[[MTH 125 - Final Review]]` from my daily note and find it again from Backlinks."
- "I rename `Untitled.md` to `Trig identities.md` and every link to it updates. Nothing breaks."
- "I open the vault folder in any text editor / GitHub and my notes are just readable `.md` files. My drawings are files too, not a database blob."

---

## 4. Look: Obsidian, not a calculator app

### 4.1 Layout

```
┌──────────────────┬───────────────────────────────────────┬──────────────┐
│ Vault name │ Tab: Trig identities.md [+] [x] │ Outline / │
│ ▾ MTH 125 │ ┌─────────────────────────────────┐ │ Backlinks │
│ ▸ Final │ │ Canvas: text + ink + LaTeX │ │ • … │
│ • Trig ident. │ │ $x^2 + 3x =$ 40 (green) │ │ • … │
│ • Integrals │ │ │ │ │
│ ▾ CSE 174 │ │ [handwritten 2+2, recognised]│ │ Variables │
│ • Project 3 │ └─────────────────────────────────┘ │ x = 5 │
│ ▾ Daily │ Cmd/Ctrl+P — command palette │ price = … │
│ Search ⌘O ├───────────────────────────────────────┤ │
│ Graph view │ status: saved · 12 words · Deg │ │
└──────────────────┴───────────────────────────────────────┴──────────────┘
```

- **Left sidebar:** vault file tree (folders collapsible), search box, Quick Switcher (`Ctrl/Cmd+O`), Graph view button, New note / New folder.
- **Centre:** tabbed editor. One tab per open note, `+` opens a new note, `×` closes. Tabs are the Obsidian habit — keep it.
- **Right sidebar (toggleable):** Outline (headings in the note), Backlinks, Variables (the v1 panel, kept), Tags.
- **Status bar (bottom):** saved state, word count, angle mode (Deg/Rad), recogniser state (offline / API key missing / ready).

### 4.2 Theme

Obsidian's look is: near-black / warm-paper surfaces, low-contrast chrome, one accent colour, system font for UI, serif or clean sans for note text, monospace for code / raw LaTeX source.

Proposed tokens (to be tuned against Obsidian's default dark theme, not copied pixel-for-pixel):

| Token | Light | Dark |
| --- | --- | --- |
| Background | `#ffffff` | `#1e1e1e` |
| Sidebar background | `#f5f5f4` | `#252525` |
| Panel / card | `#ffffff` | `#2a2a2a` |
| Primary text | `#1c1c1e` | `#dcddde` |
| Muted text | `#6b7280` | `#8b8b8b` |
| Border / divider | `#e5e7eb` | `#3a3a3a` |
| Accent (links, active file) | `#7c3aed` (Obsidian purple) | `#a78bfa` |
| **Solution highlight** | see §7 | see §7 |
| Error | `#dc2626` | `#f87171` |

- Theme switcher: Light / Dark / System. Persist per vault.
- Density: Obsidian is dense. 14px UI, 16–17px note text, 1.6 line-height.
- No rounded "playful" cards in the editor. The v1 rounded cards go away; the canvas is a flat page on a slightly darker desk background.

### 4.3 Interaction habits to copy from Obsidian

- `Ctrl/Cmd+P` command palette (new note, toggle theme, insert answer, plot graph, convert ink to LaTeX…).
- `Ctrl/Cmd+O` quick switcher — fuzzy search note titles, `Enter` opens.
- `[[` autocomplete: type `[[`, get a filtered list of note titles, pick one, it inserts a link.
- Click a `[[link]]` to open that note; click a link to a note that doesn't exist yet to create it (Obsidian behaviour — keep it).
- `Ctrl/Cmd+S` is a no-op visually (autosave), but keep the shortcut so it doesn't trigger the browser's save dialog.
- Markdown shortcuts: `#` headings, `-` lists, `**bold**`, \`\` `code` \`\` all work in text blocks.

---

## 5. The canvas: write and draw on one surface

This is the biggest change from v1. V1 has a line editor *above* a separate drawing canvas. V2 merges them.

### 5.1 Canvas model

- **One canvas per note, paged, not infinite (v2.0).** An A4-ish page that grows vertically as you write. Infinite canvas (Obsidian Canvas / Excalidraw style, pan + zoom) is a v2.1 option — see Open Questions. Paged keeps text flow, printing, and LaTeX layout sane.
- **Two kinds of content on the same page, in order:**

1. **Text blocks** — typed lines, as in v1. Each line is still evaluated top-to-bottom for variables.
2. **Ink blocks** — freehand strokes, grouped by proximity + time into one "ink group" (one equation / one sketch). An ink group is a unit: you can move it, delete it, convert it, or leave it as a drawing.

- **Modes (toolbar + keyboard):**
- `T` Text — click to type, as now.
- `P` Pen — draw ink. Stylus / Apple Pencil preferred; mouse and finger also work. Pressure thickens the line where the device reports it (v1 already does this).
- `E` Eraser — erase whole strokes (not pixels). Tap a stroke to delete it.
- `S` Select — drag a box around ink/text to move, delete, or convert a group.
- Lasso is the same as Select for ink; keep one tool, not two.
- **Drawing tools:** pen colours (black, blue, red, green — v1 set, plus the Obsidian accent), 3 sizes (Fine / Medium / Marker), highlighter (semi-transparent, does not count as math ink).
- **Palm rejection:** on touch devices, ignore touch input while the stylus is active; a "palm rejection on" toggle in settings. This is a must-have for iPad use, not a nice-to-have.
- **Undo/redo:** per-note history stack covering text edits *and* strokes. `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z`.

### 5.2 What happens to v1's drawing?

- V1 strokes are stored as JSON point arrays per note. V2 keeps that exact format for ink blocks, so v1 drawings migrate by becoming one ink block at the end of the note (or at their original position, if we store a position — v1 has no position, so "end of note, under a `## Sketch` heading" is the honest migration).
- PNG export stays (per ink block, and per whole page).

### 5.3 Text on the canvas

- Text is still plain text in the file (see §8). The canvas *renders* it as LaTeX where it can; the source stays editable.
- A line can be in one of three states, shown in the UI:
- **Source** — what you typed: `x^2 + 3*x =`
- **Typeset** — how it renders: $x^2 + 3x =$
- **Solved** — the answer, highlighted (see §7).
- Toggle per line or per note: "Show LaTeX" vs "Show source". Default: typeset, with source on click / on hover / when the line is focused for editing. Editing always happens on the source — you never edit the rendered glyphs directly.

---

## 6. Text converts to LaTeX

Two separate conversions. Do not conflate them in the code or the UI.

### 6.1 Typed text → LaTeX (deterministic, offline, v2.0)

- Input: the v1 plain-text syntax the user already types: `2+2`, `sqrt(144)`, `x^2`, `price * 1.08`, `sin(30)`, `1/2`, `pi`.
- Output: a LaTeX string, e.g. `2+2` → `2+2`, `sqrt(144)` → `\sqrt{144}`, `x^2` → `x^{2}`, `1/2` → `\frac{1}{2}`, `pi` → `\pi`, `sin(30)` → `\sin(30)`.
- Implementation: a small, pure translator in `latex.js`, next to `math.js`. It shares the tokenizer with the solver, so the LaTeX it produces is *exactly* the expression the solver evaluated — no drift between what you see and what was solved.
- Rendering: **KaTeX** (recommended). It is fast and synchronous, renders \~1ms per equation with no layout shift, and covers the common LaTeX subset. MathJax is broader (more AMS extensions, MathML / accessibility output) but heavier and async. KaTeX's subset is the right trade for live typing; if a command is outside KaTeX, fall back to showing the source in monospace and log it, rather than silently rendering something wrong.
- Syntax in the file: inline `$…$`, display `$$…$$`, exactly as Obsidian does. A typed line `2+2 =` is stored as plain text and *rendered* as LaTeX; a user can also type raw LaTeX directly (`$\frac{1}{2}$`) and it renders as-is.
- The translator must be reversible for the common cases: LaTeX → solver input, so a pasted LaTeX expression can also be solved. That is a second function in `latex.js` (`latexToPlain`), covering `\frac{a}{b}`, `\sqrt{}`, `^{…}`, `\pi`, `\sin` etc. Anything it cannot parse is left as text and not solved, with a muted "not solvable" hint — never a wrong answer.

### 6.2 Handwritten ink → LaTeX (recognition, phased)

This is the genuinely hard part. General OCR "does not degrade gracefully on notation. It produces a confident, wrong answer" — so the design must show confidence, allow correction, and never silently solve a misread equation.

**Pipeline (all options share this shape):**

```
strokes (x, y, pressure, time, per stroke)
→ group into one expression (one ink group, §5.1)
→ send ONE expression per request (not the whole page)
→ recogniser returns LaTeX + confidence
→ show LaTeX as a preview above the ink, editable
→ user confirms (Enter / tap ✓) or edits the LaTeX
→ confirmed LaTeX becomes a text block, is rendered by KaTeX,
and is solved by math.js like any typed line
```

Sending one expression per request matters: Mathpix's own docs warn that sending a whole page makes the recogniser answer about the whole page, and recommend splitting strokes per expression on the client.

**Options (researched 2026-11-30):**

| Option | How it works | Pros | Cons | Verdict |
| --- | --- | --- | --- | --- |
| **Mathpix v3/strokes** | Send stroke coordinates directly, no image needed, lower latency; returns `latex_styled` / LaTeX, handles handwritten + printed math | Best accuracy for handwritten math; stroke-native; live recognition while writing | Paid API, needs `app_id` / `app_key`; key must not ship in client JS — needs a tiny proxy; sends strokes to a third party | **Recommended for v2.1, behind an optional API key** |
| **MyScript iink (Math)** | Cloud handwriting recognition, `type: 'MATH'`, returns `application/x-latex`; free tier reported as 2,000 calls/month | Mature, built for this; live recognition | Paid beyond free tier; needs account + keys; same proxy problem as Mathpix | **Alternative to Mathpix — pick one, not both** |
| **TrOCR fine-tuned for LaTeX (local, in-browser)** | `tjoab/latex_finetuned`, a fine-tune of `microsoft/trocr-base-handwritten` on Google's MathWriting dataset (500k+ handwritten expressions); single-expression OCR, reported CER 14.9% | No API key, no data leaves the device, free; runs via Transformers.js / ONNX in the browser | \~15% character error rate is visibly wrong often; model download is large; long expressions degrade | **Recommended as the offline fallback / v2.2 experiment, not the default** |
| **Chrome Handwriting Recognition API** | OS-level recogniser, where available | Free, on-device | Text only, not math notation; availability varies by platform/browser; no LaTeX output | Not sufficient alone — useful only for plain words, not equations |
| **No recogniser (v2.0)** | Ink stays ink; user types the LaTeX / math next to it | Zero cost, zero privacy risk, ships now | Doesn't deliver "draw it and it converts" | **This is v2.0. Ship the canvas + typed LaTeX first, then add recognition.** |

**Decision for the doc (to confirm):** v2.0 ships §6.1 only, with the ink-group UI already in place (Convert button present, showing "add an API key in Settings to enable" until a recogniser is configured). v2.1 adds **one** cloud recogniser — Mathpix first, MyScript as the alternative if pricing / keys favour it — behind a user-supplied key stored locally, with all calls going through a tiny optional proxy so the key is never embedded in the shipped JS. v2.2 evaluates the local TrOCR model as an offline mode.

**Recognition UX (applies to whichever recogniser ships):**

- While writing, nothing is sent. On pause (\~800ms after the last stroke in a group) *or* on tapping Convert, send that group only.
- Show the returned LaTeX in a preview chip above the ink, with a confidence indicator (high / low). Low confidence → the chip is amber, and the ink stays visible underneath so the user can compare.
- The user can edit the LaTeX text in the chip before confirming. Confirming replaces the ink group with a solved text block (ink kept as a faded thumbnail in the block's history / or deleted on confirm — default: keep a small "show original ink" toggle).
- If recognition fails or returns nothing, say so in plain words ("Couldn't read that — try writing it bigger, or type it") and leave the ink untouched. Never invent a LaTeX string.
- Privacy: a setting "Send ink to recognition service" (default off until a key is entered). No strokes leave the device without that.

---

## 7. Solving, and highlighting the solution in a different colour

### 7.1 Solver

- Extend `math.js`, don't replace it. Add a LaTeX input path: `latexToPlain` (§6.1) feeds the existing tokenizer / parser, so `$\frac{1}{2} + \sqrt{144}$` solves exactly like `1/2 + sqrt(144)`.
- Variables still work top-to-bottom, including variables defined in LaTeX: `$x = 5$`, then `$x^2$` solves to 25.
- Keep the v1 error behaviour: unknown variable, division by zero, bad syntax → a short inline error, in red, next to the line. No answer is shown for an error line.

### 7.2 What counts as "solved" in v2

| Input | Solved output |
| --- | --- |
| `2 + 3 * 4 =` | `14` |
| `x = 5` (assignment) | `5` (and `x` is now defined) |
| `x^2 + 3*x =` with `x = 5` above | `40` |
| `y = x^2` (no trailing `=`) | Graph it (§5, v1 graph stays); value shown only if `x` is defined |
| `2x + 3 = 7` (equation, v2.1) | `x = 2` — *only* simple linear equations in one variable; anything else is "not solvable yet", not a guessed answer |
| A line with no `=` and no assignment | Preview only (faded), as in v1 — it is not "the solution" |

Equation-solving (`2x + 3 = 7`) is **v2.1**, not v2.0. V2.0 solves values; v2.1 adds linear equations. Say this in the UI, not just the doc.

### 7.3 Highlight colour — the decision

Requirements: distinct from input text, distinct from links/accent, readable in light *and* dark themes, and not colour-alone (so colour-blind users and screenshots still read it).

**Proposed:**

| Theme | Solution text | Solution background | Marker |
| --- | --- | --- | --- |
| Light | `#047857` (emerald-700) | `#ecfdf5` (emerald-50), rounded pill behind the answer | `=&#32;` in the same green, plus a `✓`? No — use `→` is wrong, use `=` only. Keep the `=` green. |
| Dark | `#34d399` (emerald-400) | `#064e3b` at 40% opacity, rounded pill | Same |

- The *whole answer* (number + unit, if any) sits in that pill. The input stays in the normal text colour. The `=` that introduces the answer is also green, so the boundary is visible even if the pill is missed.
- Errors stay red (`#dc2626` / `#f87171`), with a `⚠` prefix — a different hue *and* a different symbol, so error vs solution can never be confused.
- Variables panel: a variable's value is shown in the same solution green, so "defined" reads the same everywhere.
- Settings: a "Solution colour" picker with 4 presets (Emerald [default], Blue, Purple, Orange) + a "high contrast" toggle that also bolds the answer. The default must pass WCAG AA contrast on both themes — verify with a contrast check in tests, not by eye.
- **Never** highlight the input in the solution colour, and never colour the whole line green. Only the answer.

Example rendering (light theme):

> $x^2 + 3x =$ <span style="color:#047857;background:#ecfdf5;border-radius:6px;padding:1px 6px;">40</span>

### 7.4 "Insert answers" in v2

- V1's Insert Answers stays, but it now inserts the *LaTeX* answer: a line `2+2 =` becomes `2+2 = 4` in source, rendered as $2+2 = 4$ with the `4` in solution green.
- Inserting an answer does not delete the ink it came from (see §6.2).

---

## 8. File management like Obsidian

### 8.1 The vault

- A **vault is a folder**. In the browser build, the user picks a folder with the File System Access API (`showDirectoryPicker`); in the no-permission fallback, the vault lives in IndexedDB and can be exported as a `.zip`.
- Everything in the vault is a plain file. No database is the source of truth — IndexedDB / `localStorage` are caches, not the vault.
- Vault layout (proposed default):

```
Math Notes Vault/
Home.md
MTH 125/
Final Review.md
Trig identities.md
Integrals.md
CSE 174/
Project 3.md
Daily/
2026-11-30.md
Attachments/
sketch-2026-11-30-01.png
drawing-*.canvas.json
Templates/
Class note.md
.obsidian-like config — see §8.4, but NOT a hidden.obsidian/ copy.
(v2 stores its own settings in vault.json at the vault root,
in plain JSON, so it is visible and editable.)
```

- V1 migration: on first open, offer "Import v1 notes" — each `localStorage` note becomes a `.md` file in the vault root (or a `Imported/` folder), its drawing becomes an ink block (§5.2), its graph becomes a `y = …` line. Nothing is deleted from v1 until the user confirms the import looks right.

### 8.2 Files

- **One note = one&#32;`.md`&#32;file.** Filename is the note title. First `#` heading is the title if the filename differs — filename wins for the file tree, heading wins inside the note (Obsidian behaviour).
- **Frontmatter (YAML) at the top of each file** — the v2 equivalent of v1's note metadata:

```markdown
---
created: 2026-11-30
updated: 2026-11-30T22:31:00-05:00
tags: [mth125, trig]
angle: deg
---

# Trig identities

$x = 5$
$x^2 + 3x =$

[[MTH 125 - Final Review]]
```

- **Ink blocks in the file:** strokes are *not* pasted as base64 into the `.md` (that would make the file unreadable). Each ink group is a sidecar file, e.g. `Trig identities.canvas.json`, referenced from the note by a block:

```markdown
![[Trig identities.canvas.json]]
```

The sidecar is plain JSON: `{ "version": 1, "strokes": [{ "color": "#1c1c1e", "size": 4, "points": [[x, y], …]}]}`. The v1 stroke format is reused verbatim. A PNG export of the same drawing can sit next to it in `Attachments/` if the user exports it — the JSON is the source, the PNG is a copy.

- **Attachments:** images / PDFs dragged into a note are copied into `Attachments/` (or a per-folder attachments folder — setting, default `Attachments/` at vault root) and linked as `![[image.png]]`. Never link to a file outside the vault.
- **Templates:** a `Templates/` folder. "New note from template" inserts the template's text, with `{{date}}` / `{{title}}` replaced.

### 8.3 Links, backlinks, tags, search

- **`[[Wiki links]]`:** `[[Note Title]]`, `[[Note Title|alias]]`, `[[Folder/Note Title]]`, `[[Note Title#Heading]]`. Typing `[[` autocompletes from the vault index. Clicking opens the note; clicking a link to a missing note creates it (empty, with that title).
- **Backlinks panel:** for the open note, list every note that links to it, with the surrounding line as context. Rebuild the index on every save; the index is in-memory + cached in IndexedDB, never a separate file the user must maintain.
- **Outgoing links panel:** links *from* this note.
- **Tags:** `#tag` in text. Tags panel / search `tag:mth125`. Tags are *not* folders — a note can have many tags and live in one folder.
- **Search:** `Ctrl/Cmd+Shift+F` or the sidebar search box. Full-text across the vault, with results showing file + matching line. Fuzzy title search in Quick Switcher (`Ctrl/Cmd+O`). Search is local and instant for a student-sized vault; no server.
- **Graph view:** nodes = notes, edges = `[[links]]`. Colour nodes by folder (or by tag — setting). Click a node to open it. Orphan notes (no links in or out) are shown dimmed. This is v2.1, not v2.0 — the link index built for Backlinks is the same index the graph needs, so v2.0 should not do extra work for it.
- **Rename / move / delete:**
- Rename a file → update every `[[link]]` to it across the vault (Obsidian's "Automatically update internal links" — on by default, with a confirm dialog listing how many files will change).
- Move a file to another folder → same link update.
- Delete → move to a vault Trash (a `Trash/` folder, or the OS trash where the API allows it), not permanent delete. Empty Trash is an explicit action.
- Duplicate → `Title copy.md`, links are *not* duplicated (the copy is a new note).

### 8.4 Settings (per vault, in plain JSON)

- `vault.json` at the vault root: theme, default folder for new notes, attachments folder, angle mode default, solution colour preset, recogniser provider + "enabled" flag (key itself is stored in the browser's local storage / OS keychain equivalent, *never* in `vault.json` — a vault is often a Git repo, and keys must not be committed).
- `.gitignore` suggestion in the README: ignore the local settings file that holds the key, if the user puts their vault in Git.

---

## 9. Architecture

### 9.1 Keep it static, keep it local

- **No build step, no server** — same as v1. `index.html` + JS + CSS, open it or serve it statically. This is a deliberate constraint: it keeps the app deployable on GitHub Pages, in the existing repo, with no backend to run.
- **New / changed files (proposed):**

| File | What it does |
| --- | --- |
| `index.html` | Obsidian shell: sidebar, tabs, canvas, right panel, status bar, command palette |
| `styles.css` (+ `theme.css`) | Obsidian-like theme tokens, light/dark |
| `app.js` | App shell: vault, tabs, palette, file tree |
| `math.js` | **Unchanged solver core**, plus LaTeX input path (§7.1) |
| `latex.js` *(new)* | Plain ⇄ LaTeX translator, KaTeX render wrapper |
| `canvas.js` *(new)* | Ink: strokes, grouping, pen/eraser/select, palm rejection, sidecar save/load |
| `vault.js` *(new)* | Vault: file tree, `[[links]]` index, backlinks, search, rename/move/delete, frontmatter |
| `recognise.js` *(new, v2.1)* | Recogniser interface + Mathpix / MyScript adapters + local TrOCR experiment |
| `graph.js` | V1 graphing, extended to plot from a LaTeX line |
| `vendor/katex/` *(new)* | Vendored KaTeX (JS + CSS + fonts) — no CDN dependency, works offline |
| `tests/test-math.js`, `tests/test-latex.js`, `tests/test-vault.js` *(new)* | Parser, LaTeX round-trip, link-index tests |

- **Libraries (vendored, not CDN):** KaTeX for rendering. Nothing else is required for v2.0. Transformers.js / ONNX is a v2.2 dependency, only if local TrOCR ships.
- **Storage layers:**

1. Vault files — source of truth (File System Access API where available).
2. IndexedDB — cache + search index + unsaved-changes buffer.
3. `localStorage` — v1 migration source + UI prefs only. New notes do *not* live in `localStorage`.

### 9.2 Recognition needs a proxy (v2.1)

- Mathpix / MyScript keys must never ship in client JS. The design is: an *optional*, tiny proxy (a 30-line Cloudflare Worker / Flask endpoint the user can self-host, same pattern as the user's other Flask projects) that holds the key server-side and forwards stroke data. If the user has no proxy and no key, recognition is off and the UI says so. The app works fully without it.
- The proxy is *not* part of the static app. It is a separate, optional repo / endpoint, documented in `README.md`.

---

## 10. Phases and milestones

| Phase | What ships | Exit criteria |
| --- | --- | --- |
| **M1 — Obsidian shell** | File tree, tabs, command palette, Quick Switcher, theme, vault as `.md` files, v1 import | V1 notes import as files; rename updates links; tests for vault index pass |
| **M2 — Canvas** | Merged text + ink canvas, pen/eraser/select, palm rejection, ink sidecars, undo/redo | Draw + type in one note; strokes survive reload; PNG export works |
| **M3 — LaTeX + solving** | `latex.js`, KaTeX rendering, typed → LaTeX, LaTeX → solver, solution highlight (§7.3), Insert Answers in LaTeX | `$\frac{1}{2} + \sqrt{144}$` renders and solves; solution colour passes contrast check in both themes |
| **M4 — File management** | `[[links]]`, backlinks, tags, search, rename/move/delete + Trash, templates | Backlinks panel correct on a 20-note test vault; rename updates all links |
| **M5 — Recognition (v2.1)** | One cloud recogniser behind a key + proxy, confidence UI, editable preview | Handwritten `2+2` converts to `2+2` and solves; low-confidence case shows amber, not a wrong answer |
| **M6 — Graph view + equations (v2.1)** | Vault graph view, linear-equation solving | Graph shows clusters; `2x + 3 = 7` solves to `x = 2` |
| **M7 — Offline recognition (v2.2, experiment)** | Local TrOCR evaluation | Decision: ship it, keep it as an option, or drop it — based on measured accuracy on the user's own handwriting |

Order matters: M1 → M2 → M3 → M4 is the v2.0 sequence. Do not start M5 before M3 is done — recognition without a working LaTeX + solver pipeline has nowhere to put its output.

---

## 11. Testing plan

- **Unit (Node, no browser):** `math.js` (existing suite, extended), `latex.js` round-trip (`plain → LaTeX → plain` for 30+ cases, including `\frac`, `\sqrt`, `^`, `\pi`, `\sin`), vault link index (rename updates links, backlinks correct, missing-note link creates a note).
- **Browser smoke (manual, checklist in the repo):** open vault, create / rename / move / delete a note, type `2+2 =`, draw a stroke, reload, confirm text + ink + answer are all still there; switch theme; Quick Switcher; command palette.
- **Recognition (M5):** a fixed set of 20 handwritten expressions (the user's own handwriting, photographed / drawn once and reused) — record accuracy per expression, not a single average. Anything below the threshold in §12 is a fail.
- **Contrast:** automated check that the solution colour passes WCAG AA against both theme backgrounds.
- **Regression:** v1's `tests/test-math.js` must keep passing unchanged throughout v2.

---

## 12. Risks and open questions

| # | Risk / question | Impact if wrong | Proposed answer / what to decide |
| --- | --- | --- | --- |
| 1 | **Handwriting accuracy.** TrOCR fine-tune reports \~14.9% character error rate; cloud APIs are better but not perfect. | A wrong LaTeX string solved confidently is worse than no recognition. | Confidence UI + editable preview + "never solve a low-confidence read" (§6.2). Measure on the user's handwriting before committing to a provider. |
| 2 | **API cost / keys.** Mathpix and MyScript are paid beyond free tiers. | Surprise bill, or a feature that stops working. | Optional, key supplied by the user, proxy holds the key, usage counter in Settings. No key = no recognition, app still works. |
| 3 | **Infinite canvas vs paged canvas.** | Infinite is better for mind-maps, worse for text flow, printing, and LaTeX layout. | **Paged for v2.0** (§5.1). Revisit after M4 if the user wants Obsidian Canvas-style boards. |
| 4 | **Solution colour.** User asked for "a different color" — which one? | Picking wrong is cheap to change, but it should be decided once and used everywhere. | Emerald by default (§7.3), with presets in Settings. **Needs a yes from the user** (or "pick emerald, I'll change it"). |
| 5 | **Vault location.** Browser folder picker vs a hosted vault? | File System Access API is Chrome/Edge-first; Safari/Firefox support differs. | File picker where available, IndexedDB + `.zip` export/import as fallback. No server vault in v2. |
| 6 | **Obsidian compatibility.** Should the vault *actually open in Obsidian*? | If yes, the file format must be strict Obsidian Markdown; if no, we can invent syntax. | **Yes — aim for it.** Plain `.md`, `[[links]]`, frontmatter, `Attachments/` are all Obsidian-native. That is the point of "like Obsidian". Verify by opening the vault in Obsidian during M1 testing. |
| 7 | **Equation solving scope.** | Solving `2x+3=7` is easy; quadratics / systems are a different project. | V2.0: values only. V2.1: linear, one variable. Anything else: "not solvable yet". |

**Decisions needed from the user before building M5 (not before M1–M4):**

1. Solution colour: emerald (proposed), or another?
2. Paged canvas (proposed) or infinite canvas?
3. Recognition provider: Mathpix or MyScript — and are you OK supplying an API key + running a tiny proxy, or should v2 stay offline-only?
4. Should the vault be a folder you pick in the browser, or should notes stay in the browser with export (v1 style) for now?

M1–M4 do not need those answers. Build can start on M1 while they are open.

---

## 13. Acceptance criteria (v2.0: M1–M4)

- [] App opens with an Obsidian-style shell: file tree, tabs, palette, status bar, light/dark.
- [] A note is a plain `.md` file in a folder I picked; I can open that folder in a text editor and read it.
- [] I can type and draw on the same canvas page; both save and survive reload.
- [] Typing `sqrt(144) =` renders as $\\sqrt{144} =$ and solves, with the answer in the solution colour (§7.3).
- [] Handwriting on the canvas stays as ink in v2.0 (Convert button explains recognition is not configured yet).
- [] `[[Link]]` creates / opens a note; Backlinks shows who links to the open note; renaming a note updates its links.
- [] Search finds text across the vault; Quick Switcher finds a note by fuzzy title.
- [] All v1 notes import, and `node tests/test-math.js` still passes.

---

## Sources

- Mathpix docs — stroke input (`v3/strokes`, one expression per request, `latex_styled`): https://docs.mathpix.com/guides/strokes
- Mathpix docs — image OCR, handwritten math: https://docs.mathpix.com/guides/image-ocr
- TrOCR fine-tuned for handwritten math → LaTeX (`tjoab/latex_finetuned`, MathWriting dataset, CER 14.9%): https://huggingface.co/tjoab/latex\_finetuned
- Obsidian vault model — plain `.md` files in a folder, `[[wiki links]]`, backlinks, graph view: https://luongnv.com/awesome-cheatsheets/cheatsheets/obsidian/
- KaTeX vs MathJax — KaTeX fast/synchronous, MathJax broader coverage: https://medium.com/@idelossantosruiz/rendering-latex-in-web-browsers-katex-vs-mathjax-0d78a817340b