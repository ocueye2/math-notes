// Math Notes — handwriting recognition for drawn math.
// One ink block = one expression. The ink is rendered to an image, read by a
// math-specific TrOCR model running entirely on-device in the browser
// (Transformers.js), and the result is LaTeX that the solver can evaluate.
// No API key, no server, nothing leaves the device.
//
// Model: Youn-Sung/latex-finetuned-onnx — an ONNX export of
// tjoab/latex_finetuned, a TrOCR model fine-tuned on Google's MathWriting
// dataset (500k+ handwritten math expressions, CER ~14.9%). It is the only
// prebuilt math model we found that ships the merged-decoder ONNX files
// Transformers.js needs. The plain TrOCR handwriting model
// (Xenova/trocr-small-handwritten) was tested first and rejected: it was
// trained on English prose (IAM), so "2 + 3 * 4 =" came back as "2 tsp-ter-".
// First load downloads ~645 MB (fp32) and caches it in the browser; after
// that recognition is local and offline. That is heavy, so the model is
// loaded lazily — only when the user enables handwriting, never on page load.
// The load and inference run in a Web Worker (recognise-worker.js): parsing
// 645 MB of fp32 on the main thread hung the renderer and Chrome killed the
// tab ("Aw, Snap!", RESULT_CODE_HUNG, Dec 1, 2026). If workers are
// unavailable the code falls back to the main-thread path.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MathNotesRecognise = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MODEL_ID = 'Youn-Sung/latex-finetuned-onnx';
  const MODEL_SIZE_MB = 645;
  const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';

  let latex = null; // MathNotesLatex, injected or from window
  let math = null;  // MathNotes, injected or from window
  let pipelineFn = null; // injected pipeline (tests) or window.transformers.pipeline
  let pipelineInstance = null;
  let loadPromise = null;
  let status = 'idle'; // idle | loading | ready | failed
  let statusDetail = '';

  function setDeps(deps) {
    if (deps.latex) latex = deps.latex;
    if (deps.math) math = deps.math;
    if (deps.pipeline) pipelineFn = deps.pipeline;
    if (deps.Worker !== undefined) workerClass = deps.Worker; // null disables worker mode
    if (deps.workerUrl) workerUrl = deps.workerUrl;
  }
  function deps() {
    if (!latex && typeof window !== 'undefined') latex = window.MathNotesLatex;
    if (!math && typeof window !== 'undefined') math = window.MathNotes;
    return { latex, math };
  }

  // ---------- image: strokes -> a 3:2 white canvas, black ink ----------
  function strokesBBox(strokes) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    (strokes || []).forEach((s) => {
      if (s.erase) return;
      (s.points || []).forEach((p) => {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
      });
    });
    if (!isFinite(minX)) return null;
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  function renderStrokesToCanvas(strokes, doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d) return null;
    const box = strokesBBox(strokes);
    if (!box) return null;
    // Model card: 3:2 aspect works best. Pad, then fit the ink into 600x400.
    const pad = 24;
    const W = 600, H = 400;
    const canvas = d.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    const scale = Math.min((W - pad * 2) / Math.max(box.w, 1), (H - pad * 2) / Math.max(box.h, 1));
    const offX = (W - box.w * scale) / 2 - box.minX * scale;
    const offY = (H - box.h * scale) / 2 - box.minY * scale;
    ctx.strokeStyle = '#000000';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    (strokes || []).forEach((s) => {
      if (s.erase || !s.points || s.points.length < 1) return;
      ctx.lineWidth = Math.max(3, (s.size || 4) * scale * 0.8);
      ctx.beginPath();
      ctx.moveTo(s.points[0][0] * scale + offX, s.points[0][1] * scale + offY);
      for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i][0] * scale + offX, s.points[i][1] * scale + offY);
      ctx.stroke();
    });
    return canvas;
  }

  // ---------- LaTeX -> plain math, with validation ----------
  function cleanLatex(raw) {
    let s = String(raw || '').trim();
    s = s.replace(/^\$+|\$+$/g, '').trim();
    s = s.replace(/\\displaystyle/g, '').replace(/\\left/g, '').replace(/\\right/g, '');
    s = s.replace(/\\,/g, ' ').replace(/\\;/g, ' ').replace(/\\!/g, '');
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  function validatePlain(plain, degrees) {
    const { math: m } = deps();
    if (!m || typeof m.evaluateDocument !== 'function') return { ok: false, error: 'Solver not loaded' };
    const doc = m.evaluateDocument(String(plain), { degrees: degrees !== false });
    const line = doc.lines && doc.lines[0];
    if (!line) return { ok: false, error: 'Empty' };
    if (line.kind === 'error') return { ok: false, error: line.error || 'Could not solve that' };
    if (line.kind === 'text') return { ok: false, error: 'Not math' };
    return { ok: true, kind: line.kind, value: line.value, formatted: line.formatted, name: line.name };
  }

  // Turn a model's raw LaTeX string into a solved result, or explain why not.
  function interpret(raw, degrees) {
    const { latex: L } = deps();
    const latexOut = cleanLatex(raw);
    if (!latexOut) return { ok: false, raw, latex: '', error: 'Nothing read' };
    let plain = latexOut;
    if (L && typeof L.latexToPlain === 'function') {
      try { plain = L.latexToPlain(latexOut); } catch (e) { plain = latexOut; }
    }
    // The model sometimes returns a trailing '=' with no answer; strip it for solving.
    const plainForSolve = plain.replace(/=\s*$/, '').trim();
    const v = validatePlain(plainForSolve, degrees);
    if (!v.ok) return { ok: false, raw, latex: latexOut, plain: plainForSolve, error: v.error };
    return { ok: true, raw, latex: latexOut, plain: plainForSolve, kind: v.kind, value: v.value, formatted: v.formatted, name: v.name };
  }

  // ---------- model loading (lazy, on-device) ----------
  // Transformers.js v3 ships ESM only — its bundle uses import.meta, so
  // injecting it with a classic <script> tag throws
  // "Uncaught SyntaxError: Cannot use 'import.meta' outside a module"
  // and handwriting never starts (the library never loads, so the model
  // can never be created). Dynamic import() works from a classic script
  // and returns the module namespace, whose .pipeline is what we need.
  // The bundle is self-contained (onnxruntime inlined); the smaller
  // transformers.web.min.js is NOT a substitute — it has bare
  // "onnxruntime-web" imports that only resolve inside a bundler.
  async function loadTransformers() {
    if (pipelineFn) return;
    if (typeof window !== 'undefined' && window.transformers && window.transformers.pipeline) {
      pipelineFn = window.transformers.pipeline;
      return;
    }
    const mod = await import(TRANSFORMERS_CDN);
    if (!mod || typeof mod.pipeline !== 'function') {
      throw new Error('Transformers.js did not load');
    }
    pipelineFn = mod.pipeline;
  }

  // Transformers.js v3 reports download progress as a percentage
  // (0–100) in p.progress, with loaded/total in bytes — the first
  // version multiplied p.progress by 100 again and showed 10000%.
  function formatDownloadProgress(p) {
    if (!p) return 'Downloading model…';
    if (p.total) {
      const pct = Math.min(100, Math.max(0, Math.round((p.loaded / p.total) * 100)));
      return 'Downloading model… ' + pct + '%';
    }
    if (p.loaded) return 'Downloading model… ' + (p.loaded / 1048576).toFixed(0) + ' MB so far';
    return 'Downloading model…';
  }

  // ---------- Web Worker transport ----------
  // Dec 1, 2026: loading the 645 MB fp32 model on the main thread hung the
  // renderer — Chrome killed the tab ("Aw, Snap!", RESULT_CODE_HUNG) while
  // ONNX Runtime parsed the model, because the page's main thread was
  // blocked for a minute or more. The model load and inference now run in
  // recognise-worker.js, so the page stays responsive; the main thread only
  // renders ink to pixels and interprets the LaTeX that comes back. If a
  // worker cannot be created (e.g. the page was opened via file://, where
  // Chrome blocks workers) the code falls back to the main-thread path.
  let workerClass = (typeof Worker !== 'undefined') ? Worker : null;
  let workerUrl = 'recognise-worker.js';
  let worker = null;
  let workerReady = false;
  let workerFailed = false;
  let workerSeq = 0;
  const workerPending = new Map(); // id -> { resolve, reject, onProgress }

  function getTransport() {
    if (worker) return 'worker';
    if (workerFailed || !workerClass) return 'main';
    return 'idle';
  }

  function startWorker() {
    if (worker || workerFailed || !workerClass) return worker;
    try {
      const w = new workerClass(workerUrl);
      w.onmessage = (e) => {
        const m = (e && e.data) || {};
        if (m.type === 'progress') {
          statusDetail = formatDownloadProgress({ loaded: m.loaded, total: m.total });
          workerPending.forEach((p) => { if (p.onProgress) p.onProgress(statusDetail); });
          return;
        }
        const p = workerPending.get(m.id);
        if (!p) return;
        workerPending.delete(m.id);
        if (m.type === 'error') p.reject(new Error(m.error || 'Worker error'));
        else p.resolve(m);
      };
      w.onerror = () => {
        workerFailed = true;
        worker = null;
        workerPending.forEach((p) => p.reject(new Error('Handwriting worker failed to load')));
        workerPending.clear();
      };
      worker = w;
    } catch (e) {
      workerFailed = true;
      worker = null;
    }
    return worker;
  }

  function workerCall(msg, onProgress, transfer) {
    const w = startWorker();
    if (!w) return null;
    return new Promise((resolve, reject) => {
      const id = ++workerSeq;
      workerPending.set(id, { resolve, reject, onProgress });
      try {
        if (transfer) w.postMessage(Object.assign({ id }, msg), transfer);
        else w.postMessage(Object.assign({ id }, msg));
      } catch (e) {
        workerPending.delete(id);
        reject(e);
      }
    });
  }

  async function ensureModelMain(onProgress) {
    if (pipelineInstance) return pipelineInstance;
    if (loadPromise) return loadPromise;
    status = 'loading';
    statusDetail = 'Downloading the handwriting model (~' + MODEL_SIZE_MB + ' MB, once — then it is cached)…';
    loadPromise = (async () => {
      try {
        if (!pipelineFn) await loadTransformers();
        const progress = onProgress || function () {};
        // dtype: the repo ships fp32 files only (encoder_model.onnx,
        // decoder_model_merged.onnx — ~645 MB total). Transformers.js v3
        // defaults to q8 on wasm, which makes it request
        // encoder_model_quantized.onnx / decoder_model_merged_quantized.onnx
        // — files that do not exist, so the load 404s and handwriting never
        // starts. Node defaults to fp32, which is why the Node verification
        // passed and hid this. Pin fp32 so the browser asks for the files
        // that are actually there.
        pipelineInstance = await pipelineFn('image-to-text', MODEL_ID, {
          dtype: 'fp32',
          progress_callback: (p) => {
            if (p && p.status === 'progress') {
              statusDetail = formatDownloadProgress(p);
              progress(statusDetail);
            }
          },
        });
        status = 'ready';
        statusDetail = 'Ready';
        return pipelineInstance;
      } catch (e) {
        status = 'failed';
        statusDetail = e && e.message ? e.message : String(e);
        loadPromise = null;
        throw e;
      }
    })();
    return loadPromise;
  }

  function getStatus() { return { status, detail: statusDetail, model: MODEL_ID, sizeMB: MODEL_SIZE_MB }; }

  // Worker first: the model lives in recognise-worker.js when a worker is
  // available. If the worker cannot be created or fails, fall back to the
  // main-thread load above (which may hang a slow machine, but works).
  async function ensureModel(onProgress) {
    if (pipelineInstance) return pipelineInstance;
    if (workerReady) return 'worker';
    if (loadPromise) return loadPromise;
    if (workerClass && !workerFailed) {
      status = 'loading';
      statusDetail = 'Downloading the handwriting model (~' + MODEL_SIZE_MB + ' MB, once — then it is cached)…';
      try {
        await workerCall({ type: 'ensure' }, onProgress);
        workerReady = true;
        status = 'ready';
        statusDetail = 'Ready';
        return 'worker';
      } catch (e) {
        workerFailed = true;
        // Fall through to the main-thread path below.
      }
    }
    return ensureModelMain(onProgress);
  }

  // Recognise one ink block. Returns interpret() result plus the image used.
  async function recognise(strokes, opts) {
    const o = opts || {};
    const canvas = renderStrokesToCanvas(strokes);
    if (!canvas) return { ok: false, error: 'Nothing drawn yet' };
    if (workerClass && !workerFailed) {
      try {
        await ensureModel(o.onProgress);
        if (workerReady) {
          const img = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
          const res = await workerCall(
            { type: 'recognise', image: { data: img.data.buffer, width: img.width, height: img.height } },
            o.onProgress,
            [img.data.buffer],
          );
          return interpret(res.text || '', o.degrees);
        }
      } catch (e) {
        workerFailed = true;
        // Fall through to the main-thread path below.
      }
    }
    let pipe;
    try {
      pipe = await ensureModel(o.onProgress);
    } catch (e) {
      return { ok: false, error: 'Handwriting model could not load: ' + (e && e.message ? e.message : e) };
    }
    try {
      const out = await pipe(canvas);
      const raw = Array.isArray(out) && out[0] ? out[0].generated_text : '';
      return interpret(raw, o.degrees);
    } catch (e) {
      return { ok: false, error: 'Recognition failed: ' + (e && e.message ? e.message : e) };
    }
  }

  return {
    MODEL_ID, MODEL_SIZE_MB, TRANSFORMERS_CDN,
    setDeps, getStatus, ensureModel, recognise, interpret,
    cleanLatex, validatePlain, strokesBBox, renderStrokesToCanvas,
    formatDownloadProgress, getTransport,
  };
});
