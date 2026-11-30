# Math Notes

A web version of Apple Math Notes: just type the math and it solves it.

Open `index.html` in a browser — no build step, no server needed.

## What it does

- **Type math, get answers live.** Type `2 + 3 * 4 =` and the answer appears right after the `=` as you type. Plain expressions without `=` show a faded `= answer` preview on the right.
- **Assign values to variables.** `price = 24.99`, then `tax = price * 0.08`, then `total = price + tax =`. Variables are evaluated top-to-bottom, so a line can only use variables defined above it. Click a variable in the Variables panel to insert it where you're typing.
- **Write the answer after the equals.** The answer is shown live after every trailing `=`. Click **Insert answers** (or press Ctrl/Cmd+Enter) to write all answers permanently into the note text, e.g. `2+2 =` becomes `2+2 = 4`.
- **Save your notes.** Notes autosave to `localStorage` in your browser. Create, search, duplicate, rename, delete, and export notes. Export writes a `.txt` file with the answers filled in.
- **Draw it.** Every note has a freehand sketch pad below the editor — draw with a mouse, finger, or stylus / Apple Pencil (pressure makes the line thicker where the device reports it). Pick a pen colour and size, erase, undo, or clear. The drawing saves with the note, and you can download it as a PNG.
- **Graph it.** Type a function of `x` in the Graph section — `x^2`, `sin(x)`, `1/x` — and hit Plot to draw it from x = −10 to 10. **Plot y = … from note** finds a `y = x^2` line in the note and plots that. The plotted function saves with the note too.

## Math supported

- Operators: `+ - * / % ^`, parentheses, unary minus, implicit multiplication (`2x`, `2(3+1)`, `3pi`)
- Functions: `sqrt`, `cbrt`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `sinh`, `cosh`, `tanh`, `log`, `log10`, `ln`, `log2`, `abs`, `floor`, `ceil`, `round`, `exp`, `min`, `max`
- Constants: `pi`, `e`, `tau`, `phi`
- Percentages: `50%` is `0.5`, so `50% * 200 =` gives `100`
- Trig in degrees by default — switch to radians with the Deg/Rad toggle. `sin(30) = 0.5` in degrees.

The parser in `math.js` is a hand-written tokenizer + recursive-descent parser — no `eval()`. Unknown variables, division by zero, and bad syntax show a short error next to the line instead of breaking the note.

## Files

- `index.html` — the app shell
- `styles.css` — styling
- `app.js` — line editor, note list, saving, variables panel
- `math.js` — the parser/evaluator (also usable from Node)
- `tests/test-math.js` — parser tests

## Tests

```sh
node tests/test-math.js
```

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
