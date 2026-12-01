// Math Canvas v3 — the .canvas data model.
// A canvas is a JSON document (formatVersion 3) with free-positioned objects:
//   text  — typed lines, { text }
//   math  — a typed expression, { expr } (solved live, like Apple Math Notes)
//   ink   — freehand strokes, { strokes, recognised } (handwriting, auto-read)
//   shape — line / rect / ellipse / arrow, { shape, color }
// Objects are evaluated in reading order (R2): top-to-bottom, then
// left-to-right, rows grouped by a 40px vertical band. Moving an object
// re-solves the canvas in the new order.
// Storage is IndexedDB (R4); localStorage is only a fallback for browsers
// without it. v2 .md notes migrate into canvases automatically (R5).
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MathCanvasModel = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FORMAT_VERSION = 3;
  const ROW_BAND_PX = 40;
  const GROUP_DISTANCE_PX = 60;
  const GROUP_PAUSE_MS = 1500;

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const now = () => Date.now();

  function createCanvas(name, folder) {
    const t = now();
    return {
      formatVersion: FORMAT_VERSION,
      id: uid(),
      name: name || 'Untitled Canvas',
      folder: folder || '',
      favorite: false,
      objects: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      createdAt: t, updatedAt: t,
    };
  }

  // --- object factories (strokes are stored relative to the object's origin) ---
  function textObject(x, y, text) {
    return { id: uid(), type: 'text', x, y, w: 360, h: 40, text: text || '' };
  }
  function mathObject(x, y, expr) {
    return { id: uid(), type: 'math', x, y, w: 360, h: 56, expr: expr || '' };
  }
  function inkObject(x, y, strokes) {
    return { id: uid(), type: 'ink', x, y, w: 320, h: 160, strokes: strokes || [], recognised: null };
  }
  function shapeObject(x, y, w, h, shape, color) {
    return { id: uid(), type: 'shape', x, y, w: w || 160, h: h || 100, shape: shape || 'rect', color: color || '#1c1c1e' };
  }

  function centre(o) { return { x: o.x + (o.w || 0) / 2, y: o.y + (o.h || 0) / 2 }; }

  // R2 — reading order: rows top-to-bottom (40px band), left-to-right within a row.
  function readingOrder(objects) {
    const sorted = (objects || []).slice().sort((a, b) => centre(a).y - centre(b).y || centre(a).x - centre(b).x || String(a.id).localeCompare(String(b.id)));
    const rows = [];
    sorted.forEach((o) => {
      const cy = centre(o).y;
      let row = rows[rows.length - 1];
      if (!row || Math.abs(cy - row.cy) > ROW_BAND_PX) {
        row = { cy, items: [] };
        rows.push(row);
      }
      // Row centre tracks the running mean so a tall row does not drift.
      row.cy = (row.cy * row.items.length + cy) / (row.items.length + 1);
      row.items.push(o);
    });
    const out = [];
    rows.forEach((row) => {
      // Left-to-right; same x falls back to topmost, then id, so the order
      // is never arbitrary.
      row.items.sort((a, b) => a.x - b.x || centre(a).y - centre(b).y || String(a.id).localeCompare(String(b.id)));
      out.push(...row.items);
    });
    return out;
  }

  // Solve a canvas in reading order. Returns { lines, variables } from the
  // math engine plus a per-object map: object id -> its result line(s).
  // A text object may hold several lines; each line is evaluated in order.
  function solveCanvas(objects, mathModule, degrees) {
    const ordered = readingOrder(objects);
    const lines = [];
    const map = {}; // object id -> array of line indexes into lines[]
    ordered.forEach((o) => {
      map[o.id] = [];
      if (o.type === 'text') {
        (o.text || '').split('\n').forEach((t) => { map[o.id].push(lines.length); lines.push(t); });
      } else if (o.type === 'math') {
        map[o.id].push(lines.length);
        lines.push(o.expr || '');
      } else if (o.type === 'ink' && o.recognised && o.recognised.ok) {
        map[o.id].push(lines.length);
        lines.push(o.recognised.plain);
      }
    });
    const result = mathModule.evaluateDocument(lines.join('\n'), { degrees });
    return { ordered, lines: result.lines, variables: result.variables, map };
  }

  // --- stroke grouping (R3) ---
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
    return { minX, minY, maxX, maxY };
  }
  // Should a new stroke join this ink object? Within 60px of its box and
  // within 1.5s of its last stroke. Strokes are in object-relative coords;
  // the new stroke is given in the same coords.
  function shouldGroupWith(ink, stroke, nowMs) {
    if (!ink || !stroke || !stroke.points || !stroke.points.length) return false;
    if (ink.lastStrokeAt != null && nowMs - ink.lastStrokeAt > GROUP_PAUSE_MS) return false;
    const box = strokesBBox(ink.strokes);
    if (!box) return true; // empty object takes the first stroke
    const sb = strokesBBox([stroke]);
    if (!sb) return false;
    const nearX = sb.maxX >= box.minX - GROUP_DISTANCE_PX && sb.minX <= box.maxX + GROUP_DISTANCE_PX;
    const nearY = sb.maxY >= box.minY - GROUP_DISTANCE_PX && sb.minY <= box.maxY + GROUP_DISTANCE_PX;
    return nearX && nearY;
  }

  // --- undo / redo (per canvas, in-memory snapshots of the objects array) ---
  function createHistory(limit) {
    const max = limit || 100;
    return {
      past: [], future: [],
      push(state) {
        this.past.push(state);
        if (this.past.length > max) this.past.shift();
        this.future = [];
      },
      undo(current) {
        if (!this.past.length) return null;
        this.future.push(current);
        return this.past.pop();
      },
      redo(current) {
        if (!this.future.length) return null;
        this.past.push(current);
        return this.future.pop();
      },
      canUndo() { return this.past.length > 0; },
      canRedo() { return this.future.length > 0; },
    };
  }

  // --- .canvas format: validate / migrate ---
  function validateCanvas(data) {
    if (!data || typeof data !== 'object') return { ok: false, error: 'Not a canvas document' };
    if (!Array.isArray(data.objects)) return { ok: false, error: 'Canvas has no objects array' };
    if (data.formatVersion != null && data.formatVersion > FORMAT_VERSION) {
      return { ok: false, error: 'Canvas was made by a newer version (format ' + data.formatVersion + ')' };
    }
    for (const o of data.objects) {
      if (!o || !o.id || !o.type || typeof o.x !== 'number' || typeof o.y !== 'number') {
        return { ok: false, error: 'Canvas has an object without id, type, x or y' };
      }
    }
    return { ok: true };
  }
  function migrateCanvas(data) {
    const c = Object.assign(createCanvas(data.name || 'Untitled Canvas', data.folder || ''), data);
    c.formatVersion = FORMAT_VERSION;
    if (!c.id) c.id = uid();
    if (!Array.isArray(c.objects)) c.objects = [];
    if (!c.viewport) c.viewport = { x: 0, y: 0, zoom: 1 };
    c.objects.forEach((o) => {
      if (!o.id) o.id = uid();
      if (o.type === 'ink' && !Array.isArray(o.strokes)) o.strokes = [];
      if (o.type === 'text' && typeof o.text !== 'string') o.text = '';
      if (o.type === 'math' && typeof o.expr !== 'string') o.expr = '';
      if (typeof o.w !== 'number') o.w = 320;
      if (typeof o.h !== 'number') o.h = 160;
    });
    return c;
  }

  // --- v2 migration (R5): one .md note -> one canvas, blocks stacked ---
  function migrateV2File(v2file) {
    const path = v2file.path || 'Untitled.md';
    const name = path.replace(/\.md$/i, '').split('/').pop() || 'Untitled';
    const folder = path.includes('/') ? path.split('/').slice(0, -1).join('/') : '';
    const canvas = createCanvas(name, folder);
    let y = 40;
    const blocks = Array.isArray(v2file.blocks) ? v2file.blocks : null;
    if (blocks) {
      blocks.forEach((b) => {
        if (b.kind === 'text' && (b.text || '').trim()) {
          const o = textObject(40, y, b.text);
          o.h = Math.max(40, (b.text.split('\n').length) * 28);
          canvas.objects.push(o);
          y += o.h + 24;
        } else if (b.kind === 'ink' && Array.isArray(b.strokes) && b.strokes.length) {
          const box = strokesBBox(b.strokes);
          const o = inkObject(40, y, b.strokes);
          if (box) { o.w = Math.max(120, box.maxX - box.minX + 40); o.h = Math.max(80, box.maxY - box.minY + 40); }
          o.recognised = b.recognised || null;
          canvas.objects.push(o);
          y += o.h + 24;
        }
      });
    } else {
      // No blocks: whole note body as one text object.
      const body = String(v2file.content || '').replace(/^---\n[\s\S]*?\n---\n?/, '');
      if (body.trim()) {
        const o = textObject(40, y, body);
        o.h = Math.max(40, body.split('\n').length * 28);
        canvas.objects.push(o);
      }
    }
    canvas.updatedAt = v2file.updatedAt || now();
    canvas.createdAt = v2file.createdAt || canvas.updatedAt;
    return canvas;
  }

  // --- storage: IndexedDB with a localStorage fallback ---
  const DB_NAME = 'math-canvas-v3';
  const STORE_NAME = 'canvases';
  const LS_INDEX = 'math-canvas-v3-index';
  const LS_PREFIX = 'math-canvas-v3-';

  function idbAvailable() {
    try { return typeof indexedDB !== 'undefined'; } catch (e) { return false; }
  }
  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE_NAME, { keyPath: 'id' }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Could not open IndexedDB'));
    });
  }
  function idbTx(db, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const req = fn(tx.objectStore(STORE_NAME));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
    });
  }
  const store = {
    async save(canvas) {
      canvas.updatedAt = now();
      if (idbAvailable()) {
        const db = await openDB();
        await idbTx(db, 'readwrite', (s) => s.put(canvas));
        return;
      }
      const idx = JSON.parse(localStorage.getItem(LS_INDEX) || '[]');
      if (!idx.includes(canvas.id)) idx.push(canvas.id);
      localStorage.setItem(LS_INDEX, JSON.stringify(idx));
      localStorage.setItem(LS_PREFIX + canvas.id, JSON.stringify(canvas));
    },
    async load(id) {
      if (idbAvailable()) {
        const db = await openDB();
        return idbTx(db, 'readonly', (s) => s.get(id));
      }
      const raw = localStorage.getItem(LS_PREFIX + id);
      return raw ? JSON.parse(raw) : undefined;
    },
    async list() {
      if (idbAvailable()) {
        const db = await openDB();
        return idbTx(db, 'readonly', (s) => s.getAll());
      }
      const idx = JSON.parse(localStorage.getItem(LS_INDEX) || '[]');
      return idx.map((id) => JSON.parse(localStorage.getItem(LS_PREFIX + id))).filter(Boolean);
    },
    async remove(id) {
      if (idbAvailable()) {
        const db = await openDB();
        await idbTx(db, 'readwrite', (s) => s.delete(id));
        return;
      }
      const idx = JSON.parse(localStorage.getItem(LS_INDEX) || '[]').filter(x => x !== id);
      localStorage.setItem(LS_INDEX, JSON.stringify(idx));
      localStorage.removeItem(LS_PREFIX + id);
    },
  };

  return {
    FORMAT_VERSION, ROW_BAND_PX, GROUP_DISTANCE_PX, GROUP_PAUSE_MS,
    createCanvas, textObject, mathObject, inkObject, shapeObject,
    readingOrder, solveCanvas, strokesBBox, shouldGroupWith,
    createHistory, validateCanvas, migrateCanvas, migrateV2File, store,
  };
});
