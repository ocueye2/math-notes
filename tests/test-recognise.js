// node tests/test-recognise.js
// Pure parts of recognise.js: LaTeX cleaning, interpretation, validation,
// stroke bounding box. The model itself is NOT loaded here — it was verified
// separately against Youn-Sung/latex-finetuned-onnx, whose outputs for the
// three test images were "2+3*4=", "12+7=" and "5\\times6=".
const assert = require('node:assert');
const R = require('../recognise.js');
const L = require('../latex.js');
const M = require('../math.js');
R.setDeps({ latex: L, math: M });

assert.strictEqual(R.MODEL_ID, 'Youn-Sung/latex-finetuned-onnx');
assert.strictEqual(R.cleanLatex('$\\frac{1}{2}$'), '\\frac{1}{2}');
assert.strictEqual(R.cleanLatex('\\left(2+2\\right)'), '(2+2)');

// Verified model outputs interpret to the right answers.
let r = R.interpret('2+3*4=', true);
assert.strictEqual(r.ok, true); assert.strictEqual(r.value, 14); assert.strictEqual(r.plain, '2+3*4');
r = R.interpret('12+7=', true);
assert.strictEqual(r.ok, true); assert.strictEqual(r.value, 19);
r = R.interpret('5\\times6=', true);
assert.strictEqual(r.ok, true); assert.strictEqual(r.value, 30); assert.strictEqual(r.plain, '5*6');
r = R.interpret('\\sqrt{144}=', true);
assert.strictEqual(r.ok, true); assert.strictEqual(r.value, 12);
r = R.interpret('x = 5', true);
assert.strictEqual(r.ok, true); assert.strictEqual(r.kind, 'assign'); assert.strictEqual(r.value, 5);
r = R.interpret('\\frac{1}{2} + \\sqrt{144}', true);
assert.strictEqual(r.ok, true); assert.strictEqual(r.value, 12.5);

// Non-math is rejected, not silently solved.
r = R.interpret('hello world', true);
assert.strictEqual(r.ok, false);
r = R.interpret('', true);
assert.strictEqual(r.ok, false);

// Stroke bounding box ignores eraser strokes.
assert.deepStrictEqual(
  R.strokesBBox([{ points: [[10, 20], [30, 40]] }, { erase: true, points: [[0, 0]] }]),
  { minX: 10, minY: 20, maxX: 30, maxY: 40, w: 20, h: 20 });
assert.strictEqual(R.strokesBBox([]), null);
assert.strictEqual(R.strokesBBox([{ erase: true, points: [[0, 0]] }]), null);

// Mock-pipeline end-to-end: recognise() with an injected pipeline and a
// fake canvas document, so the app flow is testable without the 645 MB model.
async function mockTest() {
  const fakeCanvas = { width: 600, height: 400, getContext: () => ({
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
  }) };
  const fakeDoc = { createElement: () => fakeCanvas };
  // renderStrokesToCanvas needs a document; monkey-patch via global document
  global.document = fakeDoc;
  R.setDeps({
    latex: L, math: M,
    pipeline: async () => async () => [{ generated_text: '2+2=' }],
  });
  const out = await R.recognise([{ points: [[10, 10], [20, 20]] }], { degrees: true });
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.value, 4);
  assert.strictEqual(out.plain, '2+2');
  delete global.document;
  console.log('All recognise tests passed.');
}
mockTest().catch((e) => { console.error(e); process.exit(1); });
