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

// Regression (Dec 1, 2026): Transformers.js v3 is ESM-only — its bundle
// uses import.meta. Loading it with a classic <script> tag threw
// "Uncaught SyntaxError: Cannot use 'import.meta' outside a module" in the
// browser, the library never loaded, and handwriting silently never
// worked. It must be loaded with dynamic import() instead.
const fs = require('node:fs');
const path = require('node:path');
const recogniseSrc = fs.readFileSync(path.join(__dirname, '..', 'recognise.js'), 'utf8');
assert.ok(recogniseSrc.includes('await import(TRANSFORMERS_CDN)'),
  'transformers must load via dynamic import()');
assert.ok(!recogniseSrc.includes("createElement('script')"),
  'no classic <script> injection for transformers');
// Regression (Dec 1, 2026): the repo ships fp32 files only
// (encoder_model.onnx, decoder_model_merged.onnx). Transformers.js v3
// defaults to q8 on wasm and requests *_quantized.onnx files that do not
// exist, so the load 404s in the browser. The pipeline must pin fp32.
assert.ok(recogniseSrc.includes("dtype: 'fp32'"),
  "pipeline must pin fp32 — the repo has no *_quantized.onnx files");
// And the real bundle really is importable that way: dynamic import of
// the exact dist file returns a namespace with a pipeline function.
async function bundleImportTest() {
  const bundle = path.join('/tmp', 'tj-check', 'package', 'dist', 'transformers.min.js');
  if (!fs.existsSync(bundle)) return; // local verification only, not CI
  const mod = await import(bundle);
  assert.strictEqual(typeof mod.pipeline, 'function');
}

// A failed load rejects (it does not hang or throw synchronously) and
// leaves status 'failed' with the reason, so the UI can show it and a
// retry is possible. In Node the https import is refused immediately.
async function loadFailureTest() {
  await assert.rejects(R.ensureModel());
  assert.strictEqual(R.getStatus().status, 'failed');
  assert.ok(R.getStatus().detail.length > 0);
}

// Download percentage: Transformers.js v3 reports p.progress already
// as a percentage (0–100), with loaded/total in bytes. The first
// version multiplied it by 100 again and showed 10000% in the browser.
assert.strictEqual(
  R.formatDownloadProgress({ status: 'progress', progress: 94.2, loaded: 323000000, total: 344423943 }),
  'Downloading model… 94%');
assert.strictEqual(
  R.formatDownloadProgress({ status: 'progress', progress: 100, loaded: 1667, total: 1667 }),
  'Downloading model… 100%');
assert.strictEqual(
  R.formatDownloadProgress({ status: 'progress', progress: 0, loaded: 5242880, total: 0 }),
  'Downloading model… 5 MB so far');
assert.strictEqual(R.formatDownloadProgress(null), 'Downloading model…');

// Mock-pipeline end-to-end: recognise() with an injected pipeline and a
// fake canvas document, so the app flow is testable without the 645 MB model.
async function mockTest() {
  const fakeCanvas = { width: 600, height: 400, getContext: () => ({
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
  }) };
  const fakeDoc = { createElement: () => fakeCanvas };
  // renderStrokesToCanvas needs a document; monkey-patch via global document
  global.document = fakeDoc;
  let pipelineOpts = null;
  R.setDeps({
    latex: L, math: M,
    pipeline: async (task, model, opts) => {
      pipelineOpts = opts;
      assert.strictEqual(task, 'image-to-text');
      assert.strictEqual(model, R.MODEL_ID);
      return async () => [{ generated_text: '2+2=' }];
    },
  });
  const out = await R.recognise([{ points: [[10, 10], [20, 20]] }], { degrees: true });
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.value, 4);
  assert.strictEqual(out.plain, '2+2');
  // The pipeline must actually be asked for fp32 (see regression above).
  assert.strictEqual(pipelineOpts && pipelineOpts.dtype, 'fp32');
  delete global.document;
  console.log('All recognise tests passed.');
}

// Worker transport (Dec 1, 2026): the 645 MB fp32 load hung the renderer
// ("Aw, Snap!", RESULT_CODE_HUNG), so the model runs in a Web Worker.
// A fake Worker exercises the message protocol without the real model.
async function workerTest() {
  // Fresh module instance: the main-thread mock pipeline is already set on
  // R above, so re-require recognise.js for pristine state.
  delete require.cache[require.resolve('../recognise.js')];
  const R2 = require('../recognise.js');
  R2.setDeps({ latex: L, math: M });
  const fakeCanvas = { width: 600, height: 400, getContext: () => ({
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
  }) };
  global.document = { createElement: () => fakeCanvas };
  let sawEnsure = false;
  let sawImage = null;
  let sawUrl = null;
  class FakeWorker {
    constructor(url) { sawUrl = url; this.onmessage = null; this.onerror = null; }
    postMessage(msg) {
      const reply = (m) => { if (this.onmessage) this.onmessage({ data: m }); };
      if (msg.type === 'ensure') {
        sawEnsure = true;
        setTimeout(() => {
          if (this.onmessage) this.onmessage({ data: { type: 'progress', loaded: 100, total: 200 } });
          reply({ id: msg.id, type: 'ready' });
        }, 0);
      } else if (msg.type === 'recognise') {
        sawImage = msg.image;
        setTimeout(() => reply({ id: msg.id, type: 'result', text: '2+2=' }), 0);
      }
    }
    terminate() {}
  }
  R2.setDeps({ Worker: FakeWorker, workerUrl: 'recognise-worker.js' });
  assert.strictEqual(R2.getTransport(), 'idle');
  const out = await R2.recognise([{ points: [[10, 10], [20, 20]] }], { degrees: true });
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.value, 4);
  assert.strictEqual(sawEnsure, true);
  assert.strictEqual(sawUrl, 'recognise-worker.js');
  assert.ok(sawImage && sawImage.width === 600 && sawImage.height === 400);
  assert.ok(sawImage.data instanceof ArrayBuffer);
  assert.strictEqual(R2.getTransport(), 'worker');
  assert.strictEqual(R2.getStatus().status, 'ready');
  delete global.document;
  // The real worker file must do the same things the fake stands in for:
  // dynamic import (ESM-only bundle), fp32 pin, RawImage input, replies.
  const workerSrc = fs.readFileSync(path.join(__dirname, '..', 'recognise-worker.js'), 'utf8');
  assert.ok(workerSrc.includes('await import(TRANSFORMERS_CDN)'),
    'worker must load transformers via dynamic import()');
  assert.ok(workerSrc.includes("dtype: 'fp32'"),
    'worker must pin fp32 — the repo has no *_quantized.onnx files');
  assert.ok(workerSrc.includes('new RawImage'), 'worker must build a RawImage from the pixels');
  assert.ok(workerSrc.includes("type: 'ready'"), 'worker must reply ready on ensure');
  console.log('Worker transport tests passed.');
}
(async () => {
  await bundleImportTest();
  await loadFailureTest();
  await mockTest();
  await workerTest();
})().catch((e) => { console.error(e); process.exit(1); });
