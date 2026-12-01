// Math Canvas v3 — infinite-canvas app.
// Layout: Obsidian-style sidebar, infinite canvas, optional right panel.
// Reuses math.js (solver + linear equations), latex.js (LaTeX),
// recognise.js (on-device handwriting), canvas-model.js (.canvas format).
(function () {
  'use strict';

  const MN = window.MathNotes;
  const L = window.MathNotesLatex;
  const CM = window.MathCanvasModel;
  const RC = window.MathNotesRecognise;

  const $ = (id) => document.getElementById(id);
  const WORLD_OFFSET = 100000;
  const DPR = Math.max(1, window.devicePixelRatio || 1);

  // ---------- settings ----------
  const SETTINGS_KEY = 'math-canvas-v3-settings';
  const settings = Object.assign({ theme: 'dark', degrees: true, solution: 'emerald' }, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
  function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }
  function applySettings() {
    document.body.dataset.theme = settings.theme;
    document.body.dataset.solution = settings.solution;
    $('deg-btn').classList.toggle('active', settings.degrees);
    $('rad-btn').classList.toggle('active', !settings.degrees);
    $('solution-color').value = settings.solution;
    $('angle-status').textContent = settings.degrees ? 'Deg' : 'Rad';
  }

  // ---------- state ----------
  let canvases = [];           // meta list from the store
  let active = null;           // the open canvas document
  let folders = JSON.parse(localStorage.getItem('math-canvas-v3-folders') || '[]');
  let tool = 'draw';
  let selectedId = null;
  let history = CM.createHistory();
  let view = { x: 0, y: 0, zoom: 1 }; // canvas coords at viewport top-left
  let collapsedFolders = new Set();
  let handwriting = { enabled: JSON.parse(localStorage.getItem('math-canvas-v3-hw') || 'false'), ready: false, loading: false };
  let recogniseTimers = {};
  let saveTimer = null, solveTimer = null;
  let editingSnapshot = null;

  const inkColor = () => settings.theme === 'dark' ? '#e8e8e8' : '#1c1c1e';

  // ---------- persistence ----------
  function scheduleSave() {
    $('saved-status').textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!active) return;
      active.viewport = { x: view.x, y: view.y, zoom: view.zoom };
      CM.store.save(active).then(() => { $('saved-status').textContent = 'Saved'; refreshMeta(active); }).catch(() => { $('saved-status').textContent = 'Save failed'; });
    }, 300);
  }
  function refreshMeta(changed) {
    const m = canvases.find(c => c.id === changed.id);
    if (m) { m.name = changed.name; m.folder = changed.folder; m.favorite = changed.favorite; m.updatedAt = changed.updatedAt; }
    renderSidebar();
  }

  // ---------- viewport ----------
  function applyView() {
    const z = view.zoom;
    $('world').style.transform = `translate(${-view.x * z - WORLD_OFFSET * z}px, ${-view.y * z - WORLD_OFFSET * z}px) scale(${z})`;
    $('zoom-label').textContent = Math.round(z * 100) + '%';
  }
  function setZoom(z, cx, cy) {
    z = Math.min(4, Math.max(0.25, z));
    if (cx != null && cy != null) {
      const rect = $('viewport').getBoundingClientRect();
      const wx = (cx - rect.left) / view.zoom + view.x;
      const wy = (cy - rect.top) / view.zoom + view.y;
      view.zoom = z;
      view.x = wx - (cx - rect.left) / z;
      view.y = wy - (cy - rect.top) / z;
    } else view.zoom = z;
    applyView(); scheduleSave();
  }
  function toCanvas(clientX, clientY) {
    const rect = $('viewport').getBoundingClientRect();
    return { x: (clientX - rect.left) / view.zoom + view.x, y: (clientY - rect.top) / view.zoom + view.y };
  }
  function fitToContent() {
    if (!active || !active.objects.length) { view = { x: -40, y: -40, zoom: 1 }; applyView(); return; }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    active.objects.forEach((o) => {
      minX = Math.min(minX, o.x); minY = Math.min(minY, o.y);
      maxX = Math.max(maxX, o.x + (o.w || 100)); maxY = Math.max(maxY, o.y + (o.h || 40));
    });
    const rect = $('viewport').getBoundingClientRect();
    const z = Math.min(4, Math.max(0.25, Math.min(rect.width / (maxX - minX + 80), rect.height / (maxY - minY + 80))));
    view.zoom = z; view.x = minX - 40; view.y = minY - 40;
    applyView(); scheduleSave();
  }

  // ---------- history ----------
  function snapshot() { return JSON.stringify(active.objects); }
  function commit(label) { history.push(editingSnapshot != null ? editingSnapshot : snapshot()); editingSnapshot = null; $('undo-btn').disabled = false; $('redo-btn').disabled = true; }
  function undo() {
    if (!history.canUndo()) return;
    const prev = history.undo(snapshot());
    if (prev == null) return;
    active.objects = JSON.parse(prev);
    selectedId = null; renderObjects(); solveAndPaint(); scheduleSave();
    $('undo-btn').disabled = !history.canUndo(); $('redo-btn').disabled = false;
  }
  function redo() {
    if (!history.canRedo()) return;
    const next = history.redo(snapshot());
    if (next == null) return;
    active.objects = JSON.parse(next);
    selectedId = null; renderObjects(); solveAndPaint(); scheduleSave();
    $('redo-btn').disabled = !history.canRedo(); $('undo-btn').disabled = false;
  }

  // ---------- object DOM ----------
  function objEl(o) {
    const el = document.createElement('div');
    el.className = 'obj obj-' + o.type;
    el.dataset.id = o.id;
    el.style.left = (o.x + WORLD_OFFSET) + 'px';
    el.style.top = (o.y + WORLD_OFFSET) + 'px';
    el.style.width = (o.w || 200) + 'px';
    if (o.type === 'text') {
      el.innerHTML = '<div class="text-edit" contenteditable="true" spellcheck="false" data-placeholder="Write here…"></div><div class="text-results"></div>';
      el.querySelector('.text-edit').textContent = o.text || '';
    } else if (o.type === 'math') {
      el.innerHTML = '<div class="math-edit" contenteditable="true" spellcheck="false" data-placeholder="2x + 5 = 15"></div><div class="math-result"></div>';
      el.querySelector('.math-edit').textContent = o.expr || '';
    } else if (o.type === 'ink') {
      el.innerHTML = '<canvas></canvas><div class="ink-result"></div><div class="ink-status"></div>';
    } else if (o.type === 'shape') {
      el.innerHTML = shapeSVG(o);
    }
    const handle = document.createElement('div');
    handle.className = 'resize-handle';
    el.appendChild(handle);
    if (o.id === selectedId) el.classList.add('selected');
    return el;
  }
  function shapeSVG(o) {
    const w = o.w || 160, h = o.h || 100, c = o.color || inkColor();
    const s = (inner) => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><marker id="ah-${o.id}" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="${c}"/></marker></defs>${inner}</svg>`;
    if (o.shape === 'line') return s(`<line x1="4" y1="${h - 4}" x2="${w - 4}" y2="4" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`);
    if (o.shape === 'ellipse') return s(`<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2 - 4}" ry="${h / 2 - 4}" fill="none" stroke="${c}" stroke-width="3"/>`);
    if (o.shape === 'arrow') return s(`<line x1="4" y1="${h / 2}" x2="${w - 12}" y2="${h / 2}" stroke="${c}" stroke-width="3" stroke-linecap="round" marker-end="url(#ah-${o.id})"/>`);
    return s(`<rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="6" fill="none" stroke="${c}" stroke-width="3"/>`);
  }
  function renderObjects() {
    const world = $('world');
    world.querySelectorAll('.obj').forEach((el) => el.remove());
    if (!active) return;
    active.objects.forEach((o) => {
      const el = objEl(o);
      world.appendChild(el);
      if (o.type === 'ink') drawInk(o, el.querySelector('canvas'));
      bindObjectEl(o, el);
    });
    $('object-count').textContent = active.objects.length + (active.objects.length === 1 ? ' object' : ' objects');
  }
  function updateObjectEl(o) {
    const el = $('world').querySelector(`[data-id="${o.id}"]`);
    if (!el) return;
    el.style.left = (o.x + WORLD_OFFSET) + 'px';
    el.style.top = (o.y + WORLD_OFFSET) + 'px';
    el.style.width = (o.w || 200) + 'px';
    el.classList.toggle('selected', o.id === selectedId);
  }
  function drawInk(o, canvas) {
    const w = o.w || 320, h = o.h || 160;
    canvas.width = Math.max(1, Math.round(w * DPR));
    canvas.height = Math.max(1, Math.round(h * DPR));
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(DPR, DPR);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    (o.strokes || []).forEach((s) => {
      if (s.erase || !s.points || s.points.length < 1) return;
      ctx.strokeStyle = s.color || inkColor();
      ctx.lineWidth = s.size || 3;
      ctx.beginPath();
      ctx.moveTo(s.points[0][0], s.points[0][1]);
      s.points.forEach((p) => ctx.lineTo(p[0], p[1]));
      ctx.stroke();
    });
  }

  // ---------- solving & painting ----------
  function solveAndPaint() {
    if (!active) return;
    const solved = CM.solveCanvas(active.objects, MN, settings.degrees);
    const byId = {};
    solved.ordered.forEach((o) => { byId[o.id] = solved.map[o.id].map((i) => solved.lines[i]); });
    active.objects.forEach((o) => {
      const el = $('world').querySelector(`[data-id="${o.id}"]`);
      if (!el) return;
      const lines = byId[o.id] || [];
      if (o.type === 'text') {
        const box = el.querySelector('.text-results');
        box.innerHTML = '';
        lines.forEach((l) => {
          if (l.kind === 'expr' || l.kind === 'assign' || l.kind === 'equation') {
            const pill = document.createElement('span');
            pill.className = 'solution-pill' + (l.varName ? ' var' : '');
            pill.textContent = l.varName ? `${l.varName} = ${l.formatted}` : `= ${l.formatted}`;
            box.appendChild(pill);
          } else if (l.kind === 'error') {
            const pill = document.createElement('span');
            pill.className = 'error-pill';
            pill.textContent = l.error;
            box.appendChild(pill);
          }
        });
      } else if (o.type === 'math') {
        const box = el.querySelector('.math-result');
        const l = lines[0];
        box.innerHTML = '';
        const prev = document.createElement('span');
        prev.className = 'latex-preview';
        L.renderLatex(o.expr || '', prev);
        box.appendChild(prev);
        if (l) {
          if (l.kind === 'expr' || l.kind === 'assign' || l.kind === 'equation') {
            const pill = document.createElement('span');
            pill.className = 'solution-pill' + (l.varName ? ' var' : '');
            pill.textContent = l.varName ? `${l.varName} = ${l.formatted}` : `= ${l.formatted}`;
            box.appendChild(pill);
          } else if (l.kind === 'error') {
            const pill = document.createElement('span');
            pill.className = 'error-pill';
            pill.textContent = l.error;
            box.appendChild(pill);
          }
        }
      } else if (o.type === 'ink') {
        const box = el.querySelector('.ink-result');
        const status = el.querySelector('.ink-status');
        box.innerHTML = '';
        if (o.recognised && o.recognised.ok) {
          const prev = document.createElement('span');
          prev.className = 'latex-preview';
          L.renderLatex(o.recognised.latex || o.recognised.plain, prev);
          box.appendChild(prev);
          const l = lines[0];
          if (l && (l.kind === 'expr' || l.kind === 'assign' || l.kind === 'equation')) {
            const pill = document.createElement('span');
            pill.className = 'solution-pill' + (l.varName ? ' var' : '');
            pill.textContent = l.varName ? `${l.varName} = ${l.formatted}` : `= ${l.formatted}`;
            box.appendChild(pill);
          } else if (l && l.kind === 'error') {
            const pill = document.createElement('span');
            pill.className = 'error-pill';
            pill.textContent = l.error;
            box.appendChild(pill);
          }
          status.textContent = '';
        } else if (o.recognised && !o.recognised.ok) {
          status.textContent = 'Could not read this — tap to type it instead: ';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = 'Edit what it read…';
          btn.addEventListener('click', () => editInkCorrection(o));
          status.appendChild(btn);
        } else if ((o.strokes || []).length) {
          status.textContent = handwriting.ready ? 'Reading…' : (handwriting.enabled ? 'Loading model…' : 'Tap “Enable handwriting” to read this.');
        } else status.textContent = '';
      }
    });
    // Variables list.
    const list = $('var-list');
    list.innerHTML = '';
    $('no-vars').style.display = solved.variables.length ? 'none' : '';
    solved.variables.forEach((v) => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="var-name">${v.name}</span><span class="var-value">${v.formatted}</span>`;
      list.appendChild(li);
    });
    renderSelectionInfo();
  }
  function scheduleSolve() { clearTimeout(solveTimer); solveTimer = setTimeout(solveAndPaint, 150); }
  function editInkCorrection(o) {
    const raw = prompt('What does this drawing say? (plain math, e.g. 2+3*4=)', o.recognised && o.recognised.raw ? o.recognised.raw : '');
    if (raw == null) return;
    editingSnapshot = snapshot();
    const interp = RC.interpret(raw);
    if (interp.ok) {
      o.recognised = { ok: true, plain: interp.plain, latex: interp.latex, value: interp.value, formatted: interp.formatted, kind: interp.kind, raw };
    } else {
      o.recognised = { ok: false, raw };
    }
    commit(); renderObjects(); solveAndPaint(); scheduleSave();
  }

  // ---------- handwriting recognition ----------
  function scheduleRecognition(o) {
    clearTimeout(recogniseTimers[o.id]);
    if (!handwriting.enabled) { solveAndPaint(); return; }
    recogniseTimers[o.id] = setTimeout(() => runRecognition(o), 1200);
  }
  async function runRecognition(o) {
    if (!handwriting.ready) {
      if (!handwriting.enabled) return;
      await ensureHandwriting();
      if (!handwriting.ready) return;
    }
    const res = await RC.recognise(o.strokes);
    if (res.ok) {
      o.recognised = { ok: true, plain: res.plain, latex: res.latex, value: res.value, formatted: res.formatted, kind: res.kind, raw: res.latex };
    } else {
      o.recognised = { ok: false, raw: res.latex || '' };
    }
    renderObjects(); solveAndPaint(); scheduleSave();
  }
  function setHwStatus(text, cls) {
    const chip = $('handwriting-status');
    chip.textContent = 'Handwriting: ' + text;
    chip.className = 'handwriting-chip' + (cls ? ' ' + cls : '');
    $('panel-handwriting-status').textContent = handwriting.ready
      ? 'Handwriting is on — draw a problem and it reads itself, on this device.'
      : 'Handwriting is read on your device by a math model (~645 MB download the first time you enable it, then cached and offline). No API key, nothing is sent anywhere.';
  }
  async function ensureHandwriting() {
    if (handwriting.ready || handwriting.loading) return handwriting.ready;
    handwriting.loading = true; handwriting.enabled = true;
    localStorage.setItem('math-canvas-v3-hw', 'true');
    setHwStatus('downloading…', 'busy');
    try {
      await RC.ensureModel((detail) => setHwStatus(detail, 'busy'));
      handwriting.ready = true; handwriting.loading = false;
      setHwStatus('ready', 'ready');
      active.objects.filter((o) => o.type === 'ink' && (o.strokes || []).length && !(o.recognised && o.recognised.ok)).forEach((o) => runRecognition(o));
      return true;
    } catch (e) {
      handwriting.loading = false;
      const detail = (RC.getStatus().detail || '').slice(0, 90);
      setHwStatus(detail ? 'failed — ' + detail : 'failed — try again', '');
      return false;
    }
  }

  // ---------- selection / right panel ----------
  function select(id) {
    selectedId = id;
    document.querySelectorAll('.obj').forEach((el) => el.classList.toggle('selected', el.dataset.id === id));
    renderSelectionInfo();
  }
  function renderSelectionInfo() {
    const box = $('selection-info');
    const o = active && active.objects.find((x) => x.id === selectedId);
    if (!o) { box.innerHTML = 'Nothing selected. Click an object with Select to see it here.'; return; }
    const solved = CM.solveCanvas(active.objects, MN, settings.degrees);
    const lines = (solved.map[o.id] || []).map((i) => solved.lines[i]);
    let html = `<strong>${o.type}</strong> — x ${Math.round(o.x)}, y ${Math.round(o.y)}`;
    if (o.type === 'ink' && o.recognised && o.recognised.ok) html += `<br>Read as: <code>${o.recognised.plain}</code>`;
    const l = lines.find((x) => x && x.formatted != null);
    if (l) html += `<br>Answer: <strong>${l.varName ? l.varName + ' = ' : ''}${l.formatted}</strong>`;
    else if (lines.some((x) => x && x.kind === 'error')) html += `<br><span style="color:var(--danger)">${lines.find((x) => x.kind === 'error').error}</span>`;
    box.innerHTML = html;
  }

  // ---------- object editing bindings ----------
  function bindObjectEl(o, el) {
    const edit = el.querySelector('.text-edit, .math-edit');
    if (edit) {
      edit.addEventListener('focus', () => { editingSnapshot = snapshot(); select(o.id); });
      edit.addEventListener('input', () => {
        if (o.type === 'text') o.text = edit.textContent;
        else o.expr = edit.textContent;
        scheduleSolve(); scheduleSave();
      });
      edit.addEventListener('blur', () => {
        if (editingSnapshot != null && editingSnapshot !== snapshot()) commit();
        editingSnapshot = null;
      });
      edit.addEventListener('keydown', (e) => { if (e.key === 'Escape') edit.blur(); e.stopPropagation(); });
    }
    el.querySelector('.resize-handle').addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      beginResize(e, o);
    });
  }

  // ---------- pointer handling on the viewport ----------
  const vp = $('viewport');
  let drag = null; // {mode, ...}
  let pinch = null; // {startDist, startZoom, startX, startY, startView}
  const pointers = new Map();

  vp.addEventListener('pointerdown', (e) => {
    // Clicking editable text focuses it with any tool — checked before
    // pointer capture and before the tool branches, so the Draw tool does
    // not start an ink stroke on top of an equation and the editor keeps
    // its own mouse behaviour (caret placement, text selection). Without
    // this, equations looked uneditable: the default Draw tool grabbed the
    // click and deposited ink instead (Dec 1, 2026).
    if (e.target.closest('.text-edit, .math-edit')) return;
    vp.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      pinch = { startDist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), startZoom: view.zoom, startView: { ...view }, mid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 } };
      if (drag && drag.mode === 'draw') { // finish the stroke before pinching
        drag.obj.lastStrokeAt = Date.now();
        commit(); scheduleSave(); scheduleRecognition(drag.obj);
      }
      drag = null;
      return;
    }
    const p = toCanvas(e.clientX, e.clientY);
    const target = e.target.closest('.obj');
    const hit = target ? active.objects.find((o) => o.id === target.dataset.id) : null;

    if (e.button === 1 || e.shiftKey || (tool === 'select' && !hit)) {
      drag = { mode: 'pan', startX: e.clientX, startY: e.clientY, view: { ...view } };
      return;
    }
    if (tool === 'draw') { beginDraw(e, p); return; }
    if (tool === 'eraser') { editingSnapshot = snapshot(); drag = { mode: 'erase' }; eraseAt(p); return; }
    if (tool === 'text' || tool === 'math') {
      const o = tool === 'text' ? CM.textObject(p.x, p.y, '') : CM.mathObject(p.x, p.y, '');
      editingSnapshot = snapshot();
      active.objects.push(o);
      selectedId = o.id;
      renderObjects(); solveAndPaint(); scheduleSave();
      const el = $('world').querySelector(`[data-id="${o.id}"] .text-edit, [data-id="${o.id}"] .math-edit`);
      if (el) el.focus();
      return;
    }
    if (tool.startsWith('shape-')) {
      editingSnapshot = snapshot();
      drag = { mode: 'shape', shape: tool.slice(6), start: p };
      return;
    }
    // select tool on an object: move it.
    if (hit) {
      select(hit.id);
      editingSnapshot = snapshot();
      drag = { mode: 'move', obj: hit, start: p, orig: { x: hit.x, y: hit.y } };
    }
  });
  vp.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      setZoom(pinch.startZoom * dist / pinch.startDist, mid.x, mid.y);
      return;
    }
    if (!drag) return;
    const p = toCanvas(e.clientX, e.clientY);
    if (drag.mode === 'pan') {
      view.x = drag.view.x - (e.clientX - drag.startX) / view.zoom;
      view.y = drag.view.y - (e.clientY - drag.startY) / view.zoom;
      applyView();
    } else if (drag.mode === 'draw') {
      const pt = inkPointFor(drag.obj, p);
      drag.stroke.points.push(pt);
      drawInk(drag.obj, $('world').querySelector(`[data-id="${drag.obj.id}"] canvas`));
    } else if (drag.mode === 'erase') {
      eraseAt(p);
    } else if (drag.mode === 'move') {
      drag.obj.x = drag.orig.x + (p.x - drag.start.x);
      drag.obj.y = drag.orig.y + (p.y - drag.start.y);
      updateObjectEl(drag.obj);
    } else if (drag.mode === 'shape') {
      const w = Math.max(12, Math.abs(p.x - drag.start.x));
      const h = Math.max(12, Math.abs(p.y - drag.start.y));
      if (!drag.preview) {
        drag.preview = CM.shapeObject(Math.min(p.x, drag.start.x), Math.min(p.y, drag.start.y), w, h, drag.shape);
        active.objects.push(drag.preview);
        renderObjects();
      } else {
        drag.preview.x = Math.min(p.x, drag.start.x); drag.preview.y = Math.min(p.y, drag.start.y);
        drag.preview.w = w; drag.preview.h = h;
        updateObjectEl(drag.preview);
        refreshShapeEl(drag.preview);
      }
    }
  });
  vp.addEventListener('pointerup', (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!drag) return;
    const d = drag; drag = null;
    if (d.mode === 'draw') {
      d.obj.lastStrokeAt = Date.now();
      commit(); scheduleSave(); scheduleRecognition(d.obj);
    } else if (d.mode === 'erase') {
      commit(); renderObjects(); solveAndPaint(); scheduleSave();
    } else if (d.mode === 'move') {
      if (d.obj.x !== d.orig.x || d.obj.y !== d.orig.y) { commit(); scheduleSave(); solveAndPaint(); }
      else editingSnapshot = null;
    } else if (d.mode === 'shape') {
      if (d.preview) { commit(); scheduleSave(); }
      else editingSnapshot = null;
    } else if (d.mode === 'pan') {
      scheduleSave();
    }
  });
  vp.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); pinch = null; drag = null; });
  vp.addEventListener('wheel', (e) => {
    e.preventDefault();
    setZoom(view.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX, e.clientY);
  }, { passive: false });

  function beginDraw(e, p) {
    // R3: group with a nearby, recent ink object, else start a new one.
    let target = null;
    const nowMs = Date.now();
    for (const o of active.objects) {
      if (o.type !== 'ink') continue;
      const rel = { points: [[p.x - o.x, p.y - o.y]] };
      if (CM.shouldGroupWith(o, rel, nowMs)) { target = o; break; }
    }
    editingSnapshot = snapshot();
    if (!target) {
      target = CM.inkObject(p.x - 8, p.y - 8, []);
      target.lastStrokeAt = nowMs;
      active.objects.push(target);
      renderObjects();
    }
    const stroke = { color: inkColor(), size: 3, points: [[p.x - target.x, p.y - target.y]] };
    target.strokes.push(stroke);
    drag = { mode: 'draw', obj: target, stroke };
    select(target.id);
  }
  // Convert a canvas point to object-relative coords, expanding the ink
  // object's box (and shifting existing strokes) when the point falls
  // outside it, so a long expression never gets clipped.
  function inkPointFor(o, p) {
    const pt = [p.x - o.x, p.y - o.y];
    let grew = false;
    if (pt[0] < 8) { const d = 8 - pt[0]; o.x -= d; o.w += d; o.strokes.forEach((s) => s.points.forEach((q) => { q[0] += d; })); pt[0] = 8; grew = true; }
    if (pt[1] < 8) { const d = 8 - pt[1]; o.y -= d; o.h += d; o.strokes.forEach((s) => s.points.forEach((q) => { q[1] += d; })); pt[1] = 8; grew = true; }
    if (pt[0] > o.w - 8) { o.w = pt[0] + 16; grew = true; }
    if (pt[1] > o.h - 8) { o.h = pt[1] + 16; grew = true; }
    if (grew) updateObjectEl(o);
    return pt;
  }
  // Replace only the <svg> inside a shape object, keeping its resize handle
  // (and its listener) intact.
  function refreshShapeEl(o) {
    const el = $('world').querySelector(`[data-id="${o.id}"]`);
    const svg = el && el.querySelector('svg');
    if (svg) svg.outerHTML = shapeSVG(o);
  }
  function eraseAt(p) {
    const threshold = 12 / view.zoom;
    let changed = false;
    active.objects.forEach((o) => {
      if (o.type !== 'ink') return;
      const before = o.strokes.length;
      o.strokes = o.strokes.filter((s) => !s.points.some((q) => Math.hypot(q[0] + o.x - p.x, q[1] + o.y - p.y) < threshold));
      if (o.strokes.length !== before) {
        changed = true;
        o.recognised = null;
        const el = $('world').querySelector(`[data-id="${o.id}"] canvas`);
        if (el) drawInk(o, el);
      }
    });
    if (changed) { scheduleSolve(); scheduleSave(); }
  }
  function beginResize(e, o) {
    const startX = e.clientX, startY = e.clientY;
    const startW = o.w, startH = o.h;
    const startStrokes = JSON.stringify(o.strokes || []);
    editingSnapshot = snapshot();
    const onMove = (ev) => {
      const dx = (ev.clientX - startX) / view.zoom;
      const dy = (ev.clientY - startY) / view.zoom;
      const newW = Math.max(60, startW + dx);
      const newH = Math.max(40, startH + dy);
      if (o.type === 'ink' && o.strokes) {
        const sx = newW / startW, sy = newH / startH;
        o.strokes = JSON.parse(startStrokes);
        o.strokes.forEach((s) => s.points.forEach((q) => { q[0] *= sx; q[1] *= sy; }));
      }
      o.w = newW; o.h = newH;
      updateObjectEl(o);
      if (o.type === 'ink') drawInk(o, $('world').querySelector(`[data-id="${o.id}"] canvas`));
      if (o.type === 'shape') refreshShapeEl(o);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      commit(); scheduleSave(); solveAndPaint();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  // ---------- sidebar ----------
  function renderSidebar() {
    const tree = $('canvas-tree');
    tree.innerHTML = '';
    const allFolders = Array.from(new Set([...folders, ...canvases.map((c) => c.folder).filter(Boolean)])).sort();
    const rootCanvases = canvases.filter((c) => !c.folder);
    const makeFileRow = (c) => {
      const row = document.createElement('div');
      row.className = 'file' + (active && c.id === active.id ? ' active' : '');
      row.draggable = true;
      row.textContent = '📄 ' + c.name;
      row.addEventListener('click', () => openCanvas(c.id));
      row.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', c.id); row.classList.add('dragging'); });
      row.addEventListener('dragend', () => row.classList.remove('dragging'));
      row.addEventListener('contextmenu', (e) => { e.preventDefault(); showContextMenu(e.clientX, e.clientY, c); });
      row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('drop-target'); });
      row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
      row.addEventListener('drop', (e) => { e.preventDefault(); row.classList.remove('drop-target'); moveCanvasToFolder(e.dataTransfer.getData('text/plain'), c.folder); });
      return row;
    };
    const makeFolder = (folder) => {
      const head = document.createElement('div');
      head.className = 'folder';
      const collapsed = collapsedFolders.has(folder);
      head.innerHTML = `<span class="caret">${collapsed ? '▸' : '▾'}</span> 📁 ${folder}`;
      head.addEventListener('click', () => { collapsed ? collapsedFolders.delete(folder) : collapsedFolders.add(folder); renderSidebar(); });
      head.addEventListener('contextmenu', (e) => { e.preventDefault(); showFolderContextMenu(e.clientX, e.clientY, folder); });
      head.addEventListener('dragover', (e) => { e.preventDefault(); head.classList.add('drop-target'); });
      head.addEventListener('dragleave', () => head.classList.remove('drop-target'));
      head.addEventListener('drop', (e) => { e.preventDefault(); head.classList.remove('drop-target'); moveCanvasToFolder(e.dataTransfer.getData('text/plain'), folder); });
      tree.appendChild(head);
      if (!collapsed) {
        const kids = document.createElement('div');
        kids.className = 'children';
        canvases.filter((c) => c.folder === folder).sort((a, b) => a.name.localeCompare(b.name)).forEach((c) => kids.appendChild(makeFileRow(c)));
        tree.appendChild(kids);
      }
    };
    allFolders.forEach(makeFolder);
    rootCanvases.sort((a, b) => a.name.localeCompare(b.name)).forEach((c) => tree.appendChild(makeFileRow(c)));
    // Favorites + recent.
    const fav = $('favorites-list');
    fav.innerHTML = '';
    canvases.filter((c) => c.favorite).sort((a, b) => a.name.localeCompare(b.name)).forEach((c) => fav.appendChild(makeFileRow(c)));
    const recent = $('recent-list');
    recent.innerHTML = '';
    canvases.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 5).forEach((c) => recent.appendChild(makeFileRow(c)));
  }
  async function moveCanvasToFolder(id, folder) {
    const c = canvases.find((x) => x.id === id);
    if (!c) return;
    const doc = await CM.store.load(id);
    if (!doc) return;
    doc.folder = folder || '';
    await CM.store.save(doc);
    c.folder = doc.folder;
    renderSidebar();
  }
  // A context menu must not hide on the pointerdown that clicks one of its
  // own buttons: hiding the menu (display:none) before the click event is
  // delivered swallows the click, so no menu item ever ran (Dec 1, 2026 —
  // Delete, Rename and Duplicate were all dead). Only pointerdowns outside
  // the menu close it.
  function armMenuHide(menu) {
    const hide = (e) => {
      if (menu.contains(e.target)) return;
      menu.hidden = true;
      document.removeEventListener('pointerdown', hide);
    };
    setTimeout(() => document.addEventListener('pointerdown', hide), 0);
  }
  function fillMenu(menu, items) {
    menu.innerHTML = '';
    items.forEach(([label, fn, danger]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (danger) b.className = 'danger';
      b.addEventListener('click', () => { menu.hidden = true; fn(); });
      menu.appendChild(b);
    });
  }
  function showMenuAt(menu, x, y) {
    menu.style.left = x + 'px'; menu.style.top = y + 'px';
    menu.hidden = false;
    armMenuHide(menu);
  }
  function showContextMenu(x, y, c) {
    const menu = $('context-menu');
    fillMenu(menu, [
      ['Rename…', () => {
        const name = prompt('Rename canvas', c.name);
        if (name && name.trim()) { c.name = name.trim(); if (active && active.id === c.id) { active.name = c.name; $('canvas-title').value = c.name; } CM.store.load(c.id).then((d) => { if (d) { d.name = c.name; CM.store.save(d); } }); renderSidebar(); }
      }],
      ['Duplicate', async () => {
        const d = await CM.store.load(c.id);
        if (!d) return;
        const copy = JSON.parse(JSON.stringify(d));
        copy.id = undefined; // fresh id below
        const nc = CM.createCanvas(c.name + ' copy', c.folder);
        copy.id = nc.id; copy.createdAt = Date.now(); copy.updatedAt = Date.now();
        await CM.store.save(copy);
        canvases.push({ id: copy.id, name: copy.name, folder: copy.folder, favorite: false, updatedAt: copy.updatedAt });
        renderSidebar();
      }],
      [c.favorite ? '★ Remove from favorites' : '☆ Add to favorites', async () => {
        const d = await CM.store.load(c.id);
        if (!d) return;
        d.favorite = !d.favorite; await CM.store.save(d);
        c.favorite = d.favorite; renderSidebar();
      }],
      ['Export .canvas', () => CM.store.load(c.id).then((d) => { if (d) download(c.name + '.canvas', JSON.stringify(d, null, 2), 'application/json'); })],
      ['Delete', async () => {
        if (!confirm(`Delete “${c.name}” for good?`)) return;
        await CM.store.remove(c.id);
        canvases = canvases.filter((x) => x.id !== c.id);
        if (active && active.id === c.id) { active = null; if (canvases.length) await openCanvas(canvases[0].id); else { const nc = await newCanvas('Untitled Canvas'); await openCanvas(nc.id); } }
        renderSidebar();
      }, true],
    ]);
    showMenuAt(menu, x, y);
  }
  // Folders get a menu too: rename, or delete the folder (its canvases move
  // to the top level — they are never deleted with it).
  function showFolderContextMenu(x, y, folder) {
    const menu = $('context-menu');
    const inFolder = canvases.filter((c) => c.folder === folder);
    fillMenu(menu, [
      ['Rename…', async () => {
        const name = prompt('Rename folder', folder);
        if (!name || !name.trim() || name.trim() === folder) return;
        const next = name.trim();
        folders = folders.map((f) => (f === folder ? next : f));
        localStorage.setItem('math-canvas-v3-folders', JSON.stringify(folders));
        if (collapsedFolders.has(folder)) { collapsedFolders.delete(folder); collapsedFolders.add(next); }
        for (const c of inFolder) {
          c.folder = next;
          const d = await CM.store.load(c.id);
          if (d) { d.folder = next; await CM.store.save(d); }
        }
        renderSidebar();
      }],
      ['Delete', async () => {
        if (!confirm(`Delete folder “${folder}”? Its ${inFolder.length} canvas${inFolder.length === 1 ? '' : 'es'} will be moved to the top level, not deleted.`)) return;
        folders = folders.filter((f) => f !== folder);
        localStorage.setItem('math-canvas-v3-folders', JSON.stringify(folders));
        collapsedFolders.delete(folder);
        for (const c of inFolder) {
          c.folder = '';
          const d = await CM.store.load(c.id);
          if (d) { d.folder = ''; await CM.store.save(d); }
        }
        renderSidebar();
      }, true],
    ]);
    showMenuAt(menu, x, y);
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- open / create ----------
  async function openCanvas(id) {
    if (active) await CM.store.save(active);
    const doc = await CM.store.load(id);
    if (!doc) return;
    active = CM.migrateCanvas(doc);
    history = CM.createHistory();
    selectedId = null;
    view = active.viewport && typeof active.viewport.x === 'number' ? { ...active.viewport } : { x: 0, y: 0, zoom: 1 };
    $('canvas-title').value = active.name;
    $('undo-btn').disabled = true; $('redo-btn').disabled = true;
    applyView(); renderObjects(); renderSidebar(); solveAndPaint();
    $('saved-status').textContent = 'Saved';
  }
  async function newCanvas(name, folder) {
    const c = CM.createCanvas(name, folder || '');
    await CM.store.save(c);
    canvases.push({ id: c.id, name: c.name, folder: c.folder, favorite: false, updatedAt: c.updatedAt });
    return c;
  }
  function seedExample() {
    const c = CM.createCanvas('Algebra', 'School');
    c.objects.push(CM.mathObject(40, 40, '2x + 5 = 15'));
    c.objects.push(CM.mathObject(40, 120, '2x = 10'));
    c.objects.push(CM.mathObject(40, 200, 'x = 5'));
    c.objects.push(CM.mathObject(480, 40, 'sqrt(144) ='));
    return c;
  }

  // ---------- boot ----------
  async function boot() {
    if (window.__mathCanvasBooted) return; // DOMContentLoaded can fire twice in some hosts
    window.__mathCanvasBooted = true;
    applySettings();
    setTool('draw');
    if (handwriting.enabled) setHwStatus('off — tap Enable to load', '');
    else setHwStatus('off', '');
    canvases = (await CM.store.list()).map((d) => ({ id: d.id, name: d.name, folder: d.folder || '', favorite: !!d.favorite, updatedAt: d.updatedAt || 0 }));
    // v2 migration, once.
    if (!canvases.length && !localStorage.getItem('math-canvas-v3-migrated')) {
      try {
        const raw = localStorage.getItem('math-notes-v2-vault-v1');
        if (raw) {
          const v2 = JSON.parse(raw);
          const files = (v2.files || []).filter((f) => !(f.path || '').startsWith('Trash/'));
          for (const f of files) {
            const c = CM.migrateV2File(f);
            await CM.store.save(c);
            canvases.push({ id: c.id, name: c.name, folder: c.folder, favorite: false, updatedAt: c.updatedAt });
          }
          if (files.length) folders = Array.from(new Set([...folders, ...files.map((f) => (f.path || '').split('/').slice(0, -1).join('/')).filter(Boolean)]));
        }
      } catch (e) { /* v2 vault unreadable — start fresh */ }
      localStorage.setItem('math-canvas-v3-migrated', 'true');
      localStorage.setItem('math-canvas-v3-folders', JSON.stringify(folders));
    }
    let openId = null;
    if (!canvases.length) {
      const seed = seedExample();
      await CM.store.save(seed);
      canvases.push({ id: seed.id, name: seed.name, folder: seed.folder, favorite: false, updatedAt: seed.updatedAt });
      const scratch = CM.createCanvas('Scratchpad', 'Personal');
      await CM.store.save(scratch);
      canvases.push({ id: scratch.id, name: scratch.name, folder: scratch.folder, favorite: false, updatedAt: scratch.updatedAt });
      folders = ['School', 'Personal'];
      localStorage.setItem('math-canvas-v3-folders', JSON.stringify(folders));
      openId = seed.id; // first run opens the worked example, not the blank scratchpad
    }
    if (!openId) openId = canvases.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0].id;
    await openCanvas(openId);
    bindChrome();
  }

  function setTool(t) {
    tool = t;
    document.querySelectorAll('.tool').forEach((b) => {
      b.classList.toggle('active', (b.dataset.tool || '') === t || (b.dataset.shape && 'shape-' + b.dataset.shape === t));
    });
    $('viewport').dataset.tool = t;
  }
  function bindChrome() {
    document.querySelectorAll('.tool').forEach((b) => {
      b.addEventListener('click', () => setTool(b.dataset.tool || ('shape-' + b.dataset.shape)));
    });
    $('new-canvas').addEventListener('click', async () => {
      const c = await newCanvas('Untitled Canvas');
      renderSidebar();
      await openCanvas(c.id);
      $('canvas-title').focus(); $('canvas-title').select();
    });
    $('new-folder').addEventListener('click', () => {
      const name = prompt('Folder name');
      if (name && name.trim() && !folders.includes(name.trim())) {
        folders.push(name.trim());
        localStorage.setItem('math-canvas-v3-folders', JSON.stringify(folders));
        renderSidebar();
      }
    });
    $('canvas-title').addEventListener('change', () => {
      if (!active) return;
      active.name = $('canvas-title').value.trim() || 'Untitled Canvas';
      scheduleSave();
    });
    $('undo-btn').addEventListener('click', undo);
    $('redo-btn').addEventListener('click', redo);
    $('zoom-in').addEventListener('click', () => setZoom(view.zoom * 1.2));
    $('zoom-out').addEventListener('click', () => setZoom(view.zoom / 1.2));
    $('zoom-fit').addEventListener('click', fitToContent);
    $('enable-handwriting').addEventListener('click', ensureHandwriting);
    $('toggle-panel').addEventListener('click', () => $('side-panel').classList.toggle('hidden'));
    $('menu-toggle').addEventListener('click', () => $('sidebar').classList.toggle('hidden'));
    $('theme-btn').addEventListener('click', () => {
      settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
      saveSettings(); applySettings();
      renderObjects(); solveAndPaint();
    });
    $('deg-btn').addEventListener('click', () => { settings.degrees = true; saveSettings(); applySettings(); solveAndPaint(); });
    $('rad-btn').addEventListener('click', () => { settings.degrees = false; saveSettings(); applySettings(); solveAndPaint(); });
    $('solution-color').addEventListener('change', (e) => { settings.solution = e.target.value; saveSettings(); applySettings(); });
    $('search').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      const box = $('search-results');
      if (!q) { box.hidden = true; return; }
      box.innerHTML = '';
      canvases.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 10).forEach((c) => {
        const r = document.createElement('div');
        r.className = 'result';
        r.textContent = '📄 ' + (c.folder ? c.folder + ' / ' : '') + c.name;
        r.addEventListener('click', () => { box.hidden = true; $('search').value = ''; openCanvas(c.id); });
        box.appendChild(r);
      });
      box.hidden = false;
    });
    $('export-canvas').addEventListener('click', () => {
      if (active) download(active.name + '.canvas', JSON.stringify(active, null, 2));
    });
    $('export-all').addEventListener('click', async () => {
      const all = await CM.store.list();
      download('math-canvas-export.json', JSON.stringify(all, null, 2));
    });
    $('import-canvas').addEventListener('click', () => $('import-file').click());
    $('import-file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const check = CM.validateCanvas(data);
        if (!check.ok) { alert('Not a valid .canvas file: ' + check.error); return; }
        const c = CM.migrateCanvas(data);
        await CM.store.save(c);
        canvases.push({ id: c.id, name: c.name, folder: c.folder, favorite: !!c.favorite, updatedAt: c.updatedAt });
        renderSidebar();
        await openCanvas(c.id);
      } catch (err) { alert('Could not import that file.'); }
      e.target.value = '';
    });
    window.addEventListener('keydown', (e) => {
      const el = document.activeElement;
      // Typing anywhere (title, search, an object editor) keeps the keys.
      if (el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId && active) {
          editingSnapshot = snapshot();
          active.objects = active.objects.filter((o) => o.id !== selectedId);
          selectedId = null; commit(); renderObjects(); solveAndPaint(); scheduleSave();
        }
      } else if (e.key === 'Escape') { select(null); }
      else if (e.key.toLowerCase() === 'v') setTool('select');
      else if (e.key.toLowerCase() === 'd') setTool('draw');
      else if (e.key.toLowerCase() === 't') setTool('text');
      else if (e.key.toLowerCase() === 'm') setTool('math');
      else if (e.key.toLowerCase() === 'e') setTool('eraser');
    });
  }

  // Test / debug handle.
  window.__mathCanvas = {
    get state() { return { active, canvases, tool, view, selectedId }; },
    setTool, openCanvas, newCanvas, solveAndPaint, renderObjects, select,
    toCanvas, setZoom, fitToContent, undo, redo,
  };

  document.addEventListener('DOMContentLoaded', boot);
})();
