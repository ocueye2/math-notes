// Math Notes — handwriting model worker.
//
// Dec 1, 2026: loading the 645 MB fp32 model on the main thread hung the
// renderer — Chrome killed the tab ("Aw, Snap!", RESULT_CODE_HUNG) while
// ONNX Runtime parsed the model, because the page's main thread was blocked
// for a minute or more. The model load and inference run here, in a Web
// Worker, so the page stays responsive while the model downloads and
// initialises. The main thread (recognise.js) only renders the ink to
// pixels, sends them over, and interprets the LaTeX that comes back.
//
// Protocol (all messages carry the request id, except progress):
//   main -> worker  { id, type: 'ensure' }
//                   -> { id, type: 'ready' }  (or { id, type: 'error', error })
//   main -> worker  { id, type: 'recognise', image: { data, width, height } }
//                   -> { id, type: 'result', text } (or error)
//   worker -> main  { type: 'progress', loaded, total } (download progress)
// The image is raw RGBA bytes (600x400 from recognise.js); the worker
// builds a RawImage from them directly, no canvas or fetch needed.
'use strict';

const MODEL_ID = 'Youn-Sung/latex-finetuned-onnx';
const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';

let RawImage = null;
let pipe = null;
let loadPromise = null;

async function ensure() {
  if (pipe) return pipe;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    // Transformers.js v3 is ESM-only; dynamic import() works in a classic
    // worker the same way it works in a classic page script.
    const mod = await import(TRANSFORMERS_CDN);
    if (!mod || typeof mod.pipeline !== 'function') {
      throw new Error('Transformers.js did not load');
    }
    if (typeof mod.RawImage !== 'function') {
      throw new Error('Transformers.js bundle has no RawImage export');
    }
    RawImage = mod.RawImage;
    // dtype: the repo ships fp32 files only (encoder_model.onnx,
    // decoder_model_merged.onnx). Transformers.js v3 defaults to q8 on
    // wasm, which requests *_quantized.onnx files that do not exist.
    pipe = await mod.pipeline('image-to-text', MODEL_ID, {
      dtype: 'fp32',
      progress_callback: (p) => {
        if (p && p.status === 'progress') {
          self.postMessage({ type: 'progress', loaded: p.loaded || 0, total: p.total || 0 });
        }
      },
    });
    return pipe;
  })();
  return loadPromise;
}

self.onmessage = async (e) => {
  const msg = (e && e.data) || {};
  try {
    if (msg.type === 'ensure') {
      await ensure();
      self.postMessage({ id: msg.id, type: 'ready' });
    } else if (msg.type === 'recognise') {
      const p = await ensure();
      const img = msg.image || {};
      const raw = new RawImage(new Uint8ClampedArray(img.data), img.width, img.height, 4);
      const out = await p(raw);
      const text = Array.isArray(out) && out[0] ? out[0].generated_text : '';
      self.postMessage({ id: msg.id, type: 'result', text });
    }
  } catch (err) {
    loadPromise = null;
    self.postMessage({ id: msg.id, type: 'error', error: err && err.message ? err.message : String(err) });
  }
};
