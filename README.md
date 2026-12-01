# Math Canvas

A web version of Apple Math Notes, now an infinite canvas with an Obsidian-style sidebar (v3).

Open `index.html` in a browser — no build step, no server needed.

## v3 — Math Canvas: infinite canvas, free-positioned objects

The paged note is gone. A canvas is an open workspace: put text, math, drawings, and shapes anywhere, move them around, and everything re-solves in reading order.

- **Infinite canvas.** Pan (Space+drag, or drag empty space with Select; two fingers on touch), zoom (scroll, pinch, 25–400%, Fit button). Zoom level is shown bottom-right.
- **Tools.** Draw, Text, Math, Eraser, Select, and Shapes (line, rectangle, ellipse, arrow) in a floating toolbar. Shortcuts: V / D / T / M / E. Click with Text or Math to write anywhere on the canvas.
- **Live math, in reading order.** Objects solve top-to-bottom, then left-to-right (rows grouped in a 40px band). Move an object and the whole canvas re-solves: drag `x^2 + 1 =` above the line that defines `x` and it errors with "not defined yet" instead of silently using a stale value. Circular references show an error on both objects.
- **Linear equations solve.** `2x + 5 = 15` → `x = 5`, and `x` becomes a variable for everything after it. `2x = 10` after that verifies as a true statement; a false one (`2x = 11`) errors with "does not hold". Non-linear equations (`x^2 = 16`) are not solved — they say so instead of guessing.
- **Drawn math solves itself.** Draw a problem, pause ~1.2s, and it is read and solved in place — same on-device TrOCR model as v2.1, same emerald pill. Strokes group into one expression by distance (60px) and pause (1.5s); a drawn `x = 5` counts as a variable for the objects after it. Split/merge expressions from the selection menu (planned — see Not yet).
- **Select, move, resize.** Select an object to move it (drag) or resize it (bottom-right handle). Text and math reflow; ink strokes scale as vectors; shapes resize. Undo/redo per canvas (Ctrl/Cmd+Z / Ctrl+Shift+Z), Delete removes the selection.
- **Native `.canvas` format.** Each canvas is a JSON document (`formatVersion: 3`) with objects, positions, strokes, and viewport — Markdown cannot hold free positioning or ink. Export/import `.canvas` files from the sidebar; `.md` export is not in v3 yet (see Not yet). Your v2 notes migrate automatically on first open: text and ink blocks stack top-to-bottom as objects.
- **Storage is IndexedDB.** A few pages of ink blow past localStorage's ~5MB cap, so canvas data lives in IndexedDB (localStorage is only a fallback). Settings and the canvas index stay in localStorage.
- **Sidebar, Obsidian-style.** Folders (nested), drag and drop canvases between folders, Favorites (a flag — ★ is a virtual list, not a folder), Recent, search, and a right-click menu: Rename, Duplicate, Favorite, Export .canvas, Delete. The right panel shows the selection (position, recognised expression, answer), the Variables list, and settings (Deg/Rad, solution colour).
- **Seeded example.** First run creates `School/Algebra` with the design example (`2x + 5 = 15`, `2x = 10`, `x = 5`, `sqrt(144) =`) and `Personal/Scratchpad`.

## v2.1 — one page, and drawn math solves itself

Text and drawing are now one page, like Apple Math Notes. A note is an ordered list of blocks — typed lines and drawings interleaved, in the order the solver reads them. Tap **+ Draw** (or the **+ Draw** between any two blocks) and write a problem with mouse, finger, or stylus / Apple Pencil. Pause for a second and it reads your handwriting and solves it in place: the LaTeX it read plus the same emerald answer pill as typed math. A drawn `x = 5` counts as a variable for every line below it, typed or drawn.

- **No API key, nothing leaves the device.** Recognition runs on-device in the browser with Transformers.js and a TrOCR model fine-tuned on handwritten math (`Youn-Sung/latex-finetuned-onnx`, an ONNX export of `tjoab/latex_finetuned`, trained on Google's MathWriting dataset, CER ~14.9%). It is **off by default** — tap **Enable handwriting**. The first enable downloads ~645 MB and caches it in the browser; after that it works offline.
- **If it misreads you**, tap **Edit what it read** on that drawing and type the math — or **Re-read** to try again. The plain TrOCR handwriting model was tried first and rejected: it was trained on English prose, so `2 + 3 * 4 =` came back as `2 tsp-ter-`.
- **Verified against the real model** (not just the code path): on test images it read `2+3*4=`, `12+7=` and `5\times6=` correctly, solving to 14, 19 and 30.

## v2 — Obsidian-style

- **Vault of plain `.md` files.** Notes are files in folders (`MTH 125/Trig identities.md`), not opaque blobs. Open a folder with the File System Access API, or import/export the vault as JSON. Every note is readable in any text editor — and in Obsidian itself.
- **File tree, tabs, command palette.** Left sidebar file tree, tabbed notes, `Ctrl/Cmd+P` command palette, `Ctrl/Cmd+O` quick switcher, `Ctrl/Cmd+Shift+F` search. Light / dark theme.
- **Write and draw on one canvas.** Each note is a page with typed text lines *and* drawings interleaved on it — see v2.1 above. Draw with mouse, finger, or stylus / Apple Pencil (pressure thickens the line where reported). Pen colours, sizes, eraser, undo, clear, PNG export. Ink saves with the note.
- **Text converts to LaTeX.** Typed math renders as typeset LaTeX next to the line (KaTeX, vendored JS/CSS in `vendor/katex/` — fonts load from the KaTeX CDN). `sqrt(144)` → $\sqrt{144}$, `1/2` → $\frac{1}{2}$, `x^2` → $x^{2}$. You can also type raw LaTeX (`$\frac{1}{2}$`) and it renders and solves.
- **Solved, highlighted in a different colour.** Answers appear in an emerald pill (`#047857` on light, `#34d399` on dark), with the `=` in the same colour. Change it in Settings: Emerald / Blue / Purple / Orange. Errors stay red with a `⚠`.
- **File management like Obsidian.** `[[Wiki links]]` (click a link in Backlinks / Outgoing to open it, or type `[[` — links are stored as `[[Title]]`), Backlinks panel, Outline, tags (`#tag`, search with `tag:name`), full-text search, rename/move that updates every link, delete to `Trash/`, duplicate, templates in `Templates/`, and a Graph view (notes as nodes, links as edges — click a node to open it).

## v1 — what it still does

- **Type math, get answers live.** Type `2 + 3 * 4 =` and the answer appears right after the `=` as you type. Plain expressions without `=` show a faded preview.
- **Assign values to variables.** `price = 24.99`, then `tax = price * 0.08`, then `total = price + tax =`. Variables are evaluated top-to-bottom, so a line can only use variables defined above it. Click a variable in the Variables panel to insert it where you're typing.
- **Write the answer after the equals.** The answer is shown live after every trailing `=`. Click **Insert answers** (or press Ctrl/Cmd+Enter) to write all answers permanently into the note text.
- **Save your notes.** Notes autosave to `localStorage` in your browser (v2 vault format, key `math-notes-v2-vault-v1`). v1 notes are imported automatically on first open.
- **Graph it.** Type a function of `x` in the Graph section — `x^2`, `sin(x)`, `1/x` — and hit Plot to draw it from x = −10 to 10. **Plot y = … from note** finds a `y = x^2` line in the note and plots that.

## Math supported

- Operators: `+ - * / % ^`, parentheses, unary minus, implicit multiplication (`2x`, `2(3+1)`, `3pi`)
- Functions: `sqrt`, `cbrt`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `sinh`, `cosh`, `tanh`, `log`, `log10`, `ln`, `log2`, `abs`, `floor`, `ceil`, `round`, `exp`, `min`, `max`
- Constants: `pi`, `e`, `tau`, `phi`
- Percentages: `50%` is `0.5`, so `50% * 200 =` gives `100`
- Trig in degrees by default — switch to radians with the Deg/Rad toggle. `sin(30) = 0.5` in degrees.

The parser in `math.js` is a hand-written tokenizer + recursive-descent parser — no `eval()`. Unknown variables, division by zero, and bad syntax show a short error next to the line instead of breaking the note.

## Files

- `index.html` — the v3 shell (sidebar, infinite canvas, floating toolbar, right panel, status bar)
- `styles.css` — Obsidian-like theme tokens, light/dark, solution colours, canvas + object styles
- `math-canvas.js` — the v3 app: viewport (pan/zoom), tools, object editing, selection/resize, sidebar, undo/redo, recognition wiring
- `canvas-model.js` — the `.canvas` data model: objects, reading order (R2), stroke grouping (R3), history, IndexedDB store, v2 migration (also usable from Node)
- `math.js` — the parser/evaluator, now with linear-equation solving (also usable from Node)
- `latex.js` — plain math ⇄ LaTeX translator + KaTeX render wrapper
- `recognise.js` — handwriting recognition: ink → image → on-device math TrOCR model → LaTeX → solved result
- `vendor/katex/` — vendored KaTeX 0.16.11 JS + CSS (fonts load from the KaTeX CDN, so the repo stays UTF-8-only for the GitHub snapshot push)
- `DESIGN-v3.md` — the v3 design doc (user's brief + the review fixes R1–R8, all implemented)
- `tests/test-math.js`, `tests/test-latex.js`, `tests/test-vault.js`, `tests/test-recognise.js`, `tests/test-equations.js`, `tests/test-canvas-model.js` — parser, LaTeX, vault, recognition, equation solving, and canvas-model tests
- `app.js`, `vault.js`, `canvas.js`, `DESIGN-v2.md` — the v2 paged-note app, kept for reference; not loaded by v3's `index.html`

## Tests

```sh
node tests/test-math.js
node tests/test-latex.js
node tests/test-vault.js
node tests/test-recognise.js
node tests/test-equations.js
node tests/test-canvas-model.js
```

A browser smoke test (jsdom, canvas stubbed) was run for v3: boot, seeding (`School/Algebra` + `Personal/Scratchpad`), the design example solving (`x = 5`, `= 10`, `= 12`), the sidebar tree, moving an object above the line that defines `x` erroring, and empty-history undo/redo being a no-op. Real-browser use (KaTeX rendering, stylus drawing, pinch/pan feel, the real 645 MB model download) still needs a check on a real device.

## Not yet

- **Split/merge ink expressions.** Stroke grouping is automatic (60px + 1.5s); the manual split/merge from the selection menu in R3 is not wired up yet.
- **`.md` export.** v3 stores `.canvas` JSON only; exporting a canvas as readable Markdown (objects in reading order) is planned.
- **Graph view and `[[wikilinks]]`.** v2 had them; v3 does not yet. The v2 app is still in the repo for reference.
- **Marquee multi-select.** Select moves one object at a time for now.
- **Recognition limits.** One drawing = one expression; the model is best at short expressions and can misread messy handwriting (CER ~15% on its benchmark). It needs internet the first time to download the model; after that it is offline.

## Example

```
price = 24.99
tax = price * 0.08
total = price + tax =

2 + 3 * 4 =
sqrt(144) =
sin(30) =
x = 5
x^2 + 3*x =
```
