# Math Notes

A web version of Apple Math Notes, now with an Obsidian-style vault (v2).

Open `index.html` in a browser — no build step, no server needed.

## v2 — Obsidian-style

- **Vault of plain `.md` files.** Notes are files in folders (`MTH 125/Trig identities.md`), not opaque blobs. Open a folder with the File System Access API, or import/export the vault as JSON. Every note is readable in any text editor — and in Obsidian itself.
- **File tree, tabs, command palette.** Left sidebar file tree, tabbed notes, `Ctrl/Cmd+P` command palette, `Ctrl/Cmd+O` quick switcher, `Ctrl/Cmd+Shift+F` search. Light / dark theme.
- **Write and draw on one canvas.** Each note is a page with typed text lines *and* ink blocks below them. Draw with mouse, finger, or stylus / Apple Pencil (pressure thickens the line where reported). Pen colours, sizes, eraser, undo, clear, PNG export. Ink saves with the note.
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

- `index.html` — the Obsidian shell (sidebar, tabs, canvas, right panel, status bar)
- `styles.css` — Obsidian-like theme tokens, light/dark, solution colours
- `app.js` — vault app: file tree, tabs, palette, editor, ink blocks, graph, file management
- `math.js` — the parser/evaluator (also usable from Node)
- `latex.js` — plain math ⇄ LaTeX translator + KaTeX render wrapper
- `vault.js` — vault model: frontmatter, `[[links]]`, backlinks, tags, search, rename/move
- `canvas.js` — ink canvas + graph drawing
- `vendor/katex/` — vendored KaTeX 0.16.11 JS + CSS (fonts load from the KaTeX CDN, so the repo stays UTF-8-only for the GitHub snapshot push)
- `DESIGN-v2.md` — the v2 design doc (M1–M4 implemented; M5 handwriting recognition and M6 linear-equation solving are not yet)
- `tests/test-math.js`, `tests/test-latex.js`, `tests/test-vault.js` — parser, LaTeX, and vault tests

## Tests

```sh
node tests/test-math.js
node tests/test-latex.js
node tests/test-vault.js
```

A browser smoke test (jsdom, canvas stubbed) was run during v2 development: file tree, tabs, editor, solving (`2+3*4 = 14`, `sqrt(144) = 12`, editing to `10*10 = 100`), solution pills, variables, backlinks, outline, and vault persistence all passed. Real-browser use (KaTeX rendering, stylus drawing, folder picker) still needs a check on a real device.

## Not yet in v2.0

- **Handwriting → LaTeX recognition.** The “Convert to LaTeX…” button on a drawing asks you to type the math yourself. Automatic recognition (Mathpix / MyScript, behind your own API key) is M5 in `DESIGN-v2.md` — it was deliberately not faked.
- **Linear-equation solving** (`2x + 3 = 7` → `x = 2`) is M6, not yet implemented.
- **Infinite canvas.** Pages are paged, not infinite (see `DESIGN-v2.md` §5.1).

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
