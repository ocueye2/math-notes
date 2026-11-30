// Math Notes — line editor, variables, saving.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = 'math-notes-v1';
  const editor = $('editor'), noteList = $('note-list'), varList = $('var-list'),
    noVars = $('no-vars'), titleInput = $('note-title'), savedStatus = $('saved-status'),
    searchInput = $('search'), drawCanvas = $('draw-canvas'), graphCanvas = $('graph-canvas');

  let notes = [];
  let currentId = null;
  let degrees = true;
  let saveTimer = null;
  let lastFocusedLine = 0;

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const now = () => Date.now();
  const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const SEED = [
    'Math Notes',
    'Type an expression and end it with = — the answer appears right after it.',
    '',
    'price = 24.99',
    'tax = price * 0.08',
    'total = price + tax =',
    '',
    '2 + 3 * 4 =',
    'sqrt(144) =',
    'sin(30) =',
    'x = 5',
    'x^2 + 3*x =',
  ].join('\n');

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (Array.isArray(data.notes) && data.notes.length) {
          notes = data.notes;
          currentId = data.currentId && notes.some(n => n.id === data.currentId) ? data.currentId : notes[0].id;
          degrees = data.degrees !== false;
          return;
        }
      }
    } catch (e) { /* corrupted storage: start fresh */ }
    const note = { id: uid(), title: 'Welcome to Math Notes', content: SEED, updatedAt: now() };
    notes = [note];
    currentId = note.id;
  }

  function save(immediate) {
    const write = () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ notes, currentId, degrees }));
        savedStatus.textContent = 'Saved ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      } catch (e) { savedStatus.textContent = 'Could not save in this browser'; }
    };
    if (immediate) { clearTimeout(saveTimer); write(); return; }
    savedStatus.textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(write, 350);
  }

  const currentNote = () => notes.find(n => n.id === currentId) || notes[0];
  function noteTitle(note) {
    if (note.title && note.title.trim()) return note.title.trim();
    const first = (note.content || '').split('\n').find(l => l.trim());
    return first ? first.trim().slice(0, 60) : 'Untitled note';
  }
  function notePreview(note) {
    const lines = (note.content || '').split('\n').filter(l => l.trim());
    return lines.slice(0, 2).join('  ·  ').slice(0, 90) || 'Empty note';
  }

  function renderSidebar() {
    const q = (searchInput.value || '').toLowerCase();
    const list = notes
      .slice().sort((a, b) => b.updatedAt - a.updatedAt)
      .filter(n => !q || noteTitle(n).toLowerCase().includes(q) || n.content.toLowerCase().includes(q));
    noteList.innerHTML = list.length ? '' : '<p class="muted" style="padding:8px">No notes match.</p>';
    list.forEach((n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'note-item' + (n.id === currentId ? ' active' : '');
      b.innerHTML = '<strong>' + escapeHtml(noteTitle(n)) + '</strong><span>' + escapeHtml(notePreview(n)) + '</span>';
      b.addEventListener('click', () => { save(true); currentId = n.id; renderAll(); document.querySelector('.sidebar').classList.remove('open'); });
      noteList.appendChild(b);
    });
  }

  function renderVariables(result) {
    varList.innerHTML = '';
    noVars.style.display = result.variables.length ? 'none' : '';
    result.variables.forEach((v) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.title = 'Insert ' + v.name;
      b.innerHTML = '<b>' + escapeHtml(v.name) + '</b><span>' + escapeHtml(v.formatted) + '</span>';
      b.addEventListener('click', () => insertAtCaret(v.name));
      li.appendChild(b);
      varList.appendChild(li);
    });
  }

  function getLines() {
    return Array.from(editor.querySelectorAll('.line-text')).map(el => el.textContent.replace(/\u00a0/g, ' '));
  }
  function getContent() { return getLines().join('\n'); }

  function renderEditor() {
    const note = currentNote();
    const content = note.content || '';
    const lines = content.split('\n');
    editor.innerHTML = '';
    lines.forEach((text) => {
      const row = document.createElement('div');
      row.className = 'line';
      const input = document.createElement('div');
      input.className = 'line-text';
      input.contentEditable = 'true';
      input.spellcheck = false;
      input.textContent = text;
      const result = document.createElement('span');
      result.className = 'line-result';
      result.contentEditable = 'false';
      row.appendChild(input);
      row.appendChild(result);
      editor.appendChild(row);
    });
    if (!lines.length) addLine(0, '');
    titleInput.value = note.title || '';
    evaluateAndPaint();
  }

  function evaluateAndPaint() {
    const content = getContent();
    const result = MathNotes.evaluateDocument(content, { degrees });
    const rows = editor.querySelectorAll('.line');
    result.lines.forEach((line, i) => {
      const row = rows[i];
      if (!row) return;
      const out = row.querySelector('.line-result');
      row.classList.toggle('has-error', line.kind === 'error');
      if (line.kind === 'error') {
        out.className = 'line-result error';
        out.textContent = line.error || 'Error';
      } else if (line.kind === 'assign') {
        out.className = 'line-result' + (line.showInline ? '' : ' ghost');
        out.textContent = line.showInline ? line.formatted : '= ' + line.formatted;
      } else if (line.kind === 'expr') {
        out.className = 'line-result' + (line.showInline ? '' : ' ghost');
        out.textContent = line.showInline ? line.formatted : '= ' + line.formatted;
      } else {
        out.className = 'line-result';
        out.textContent = '';
      }
    });
    renderVariables(result);
    return result;
  }

  function syncNoteFromEditor() {
    const note = currentNote();
    note.content = getContent();
    // Keep the title in sync with the first line unless the user renamed it.
    const first = note.content.split('\n').find(l => l.trim());
    if (first && (!note.title || note.title === 'Untitled note')) note.title = first.trim().slice(0, 60);
    note.updatedAt = now();
    save();
    renderSidebar();
  }

  function placeCaret(el, atEnd) {
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(!atEnd);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function addLine(index, text, focusIt) {
    const row = document.createElement('div');
    row.className = 'line';
    const input = document.createElement('div');
    input.className = 'line-text';
    input.contentEditable = 'true';
    input.spellcheck = false;
    input.textContent = text || '';
    const result = document.createElement('span');
    result.className = 'line-result';
    result.contentEditable = 'false';
    row.appendChild(input);
    row.appendChild(result);
    const rows = editor.querySelectorAll('.line');
    if (rows[index]) editor.insertBefore(row, rows[index]);
    else editor.appendChild(row);
    if (focusIt) placeCaret(input, false);
    return input;
  }

  function lineIndexOf(el) {
    return Array.from(editor.querySelectorAll('.line-text')).indexOf(el);
  }

  function insertAtCaret(text) {
    const rows = editor.querySelectorAll('.line-text');
    const target = rows[lastFocusedLine] || rows[rows.length - 1];
    if (!target) return;
    placeCaret(target, true);
    document.execCommand('insertText', false, text);
    target.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ---- editor events (delegated) ----
  editor.addEventListener('input', (e) => {
    if (!e.target.classList.contains('line-text')) return;
    lastFocusedLine = lineIndexOf(e.target);
    evaluateAndPaint();
    syncNoteFromEditor();
  });

  editor.addEventListener('focusin', (e) => {
    if (e.target.classList && e.target.classList.contains('line-text')) lastFocusedLine = lineIndexOf(e.target);
  });

  editor.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!el.classList || !el.classList.contains('line-text')) return;
    const idx = lineIndexOf(el);
    const rows = editor.querySelectorAll('.line-text');

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const sel = window.getSelection();
      let before = el.textContent, after = '';
      if (sel.rangeCount) {
        const range = sel.getRangeAt(0);
        const offset = range.startOffset;
        before = el.textContent.slice(0, offset);
        after = el.textContent.slice(offset);
      }
      el.textContent = before;
      const next = addLine(idx + 1, after, true);
      lastFocusedLine = idx + 1;
      evaluateAndPaint();
      syncNoteFromEditor();
      void next;
    } else if (e.key === 'Backspace') {
      const sel = window.getSelection();
      const atStart = sel.rangeCount && sel.getRangeAt(0).startOffset === 0 && sel.getRangeAt(0).endOffset === 0;
      if (atStart && idx > 0) {
        e.preventDefault();
        const prev = rows[idx - 1];
        const merged = prev.textContent + el.textContent;
        prev.textContent = merged;
        el.closest('.line').remove();
        placeCaret(prev, true);
        // put caret at the old end of prev: move to merged start offset
        const range = document.createRange();
        const node = prev.firstChild;
        if (node) { range.setStart(node, Math.min(prev.textContent.length - el.textContent.length, node.length)); range.collapse(true); }
        const s = window.getSelection(); s.removeAllRanges(); s.addRange(range);
        evaluateAndPaint();
        syncNoteFromEditor();
      }
    } else if (e.key === 'ArrowUp' && idx > 0) {
      e.preventDefault();
      placeCaret(rows[idx - 1], true);
      lastFocusedLine = idx - 1;
    } else if (e.key === 'ArrowDown' && idx < rows.length - 1) {
      e.preventDefault();
      placeCaret(rows[idx + 1], false);
      lastFocusedLine = idx + 1;
    }
  });

  editor.addEventListener('paste', (e) => {
    const el = e.target;
    if (!el.classList || !el.classList.contains('line-text')) return;
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    const parts = text.replace(/\r\n/g, '\n').split('\n');
    const idx = lineIndexOf(el);
    document.execCommand('insertText', false, parts[0]);
    let cur = idx;
    for (let i = 1; i < parts.length; i++) {
      const sel = window.getSelection();
      let after = '';
      if (i === parts.length - 1 && sel.rangeCount) {
        // keep whatever was after the caret on the last pasted line
        const range = sel.getRangeAt(0);
        const nodeText = el.textContent;
        after = nodeText.slice(range.startOffset);
        el.textContent = nodeText.slice(0, range.startOffset);
      }
      addLine(cur + 1, parts[i] + (i === parts.length - 1 ? after : ''), i === parts.length - 1);
      cur++;
    }
    evaluateAndPaint();
    syncNoteFromEditor();
  });

  // ---- toolbar ----
  $('deg-btn').addEventListener('click', () => setDegrees(true));
  $('rad-btn').addEventListener('click', () => setDegrees(false));
  function setDegrees(v) {
    degrees = v;
    $('deg-btn').classList.toggle('active', v);
    $('rad-btn').classList.toggle('active', !v);
    evaluateAndPaint();
    save();
  }

  $('insert-answers').addEventListener('click', () => {
    const note = currentNote();
    note.content = MathNotes.insertAnswers(getContent(), { degrees });
    note.updatedAt = now();
    renderEditor();
    save(true);
    renderSidebar();
    savedStatus.textContent = 'Answers written in';
  });

  function download(filename, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  $('export-note').addEventListener('click', () => {
    const note = currentNote();
    const withAnswers = MathNotes.insertAnswers(getContent(), { degrees });
    download((noteTitle(note) || 'math-note').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.txt', withAnswers);
  });

  $('export-all').addEventListener('click', () => {
    const all = notes.map(n => '# ' + noteTitle(n) + '\n\n' + n.content).join('\n\n---\n\n');
    download('math-notes-export.txt', all);
  });

  $('new-note').addEventListener('click', () => {
    save(true);
    const note = { id: uid(), title: '', content: '', updatedAt: now() };
    notes.unshift(note);
    currentId = note.id;
    renderAll();
    const first = editor.querySelector('.line-text');
    if (first) placeCaret(first, false);
  });

  $('duplicate-note').addEventListener('click', () => {
    const src = currentNote();
    const copy = { id: uid(), title: (src.title || 'Untitled note') + ' copy', content: src.content, updatedAt: now() };
    notes.unshift(copy);
    currentId = copy.id;
    renderAll();
    save(true);
  });

  $('delete-note').addEventListener('click', () => {
    if (notes.length <= 1) {
      const note = currentNote();
      note.content = ''; note.title = ''; note.updatedAt = now();
      renderAll(); save(true); return;
    }
    if (!confirm('Delete "' + noteTitle(currentNote()) + '"?')) return;
    notes = notes.filter(n => n.id !== currentId);
    currentId = notes[0].id;
    renderAll();
    save(true);
  });

  titleInput.addEventListener('input', () => {
    const note = currentNote();
    note.title = titleInput.value;
    note.updatedAt = now();
    save();
    renderSidebar();
  });

  searchInput.addEventListener('input', renderSidebar);
  $('menu-toggle').addEventListener('click', () => document.querySelector('.sidebar').classList.toggle('open'));

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(true); }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); $('insert-answers').click(); }
  });

  // ---- drawing (freehand sketch, saved per note) ----
  const drawCtx = drawCanvas.getContext('2d');
  const graphCtx = graphCanvas.getContext('2d');
  let penColor = '#1c1c1e', penSize = 4, erasing = false, drawing = false, currentStroke = null;

  function strokesOf(note) { if (!Array.isArray(note.strokes)) note.strokes = []; return note.strokes; }

  function redrawDrawing() {
    drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
    strokesOf(currentNote()).forEach((s) => {
      if (!s.points || s.points.length < 1) return;
      drawCtx.save();
      drawCtx.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over';
      drawCtx.strokeStyle = s.color || '#1c1c1e';
      drawCtx.lineWidth = s.size || 4;
      drawCtx.lineCap = 'round';
      drawCtx.lineJoin = 'round';
      drawCtx.beginPath();
      drawCtx.moveTo(s.points[0][0], s.points[0][1]);
      for (let i = 1; i < s.points.length; i++) drawCtx.lineTo(s.points[i][0], s.points[i][1]);
      if (s.points.length === 1) drawCtx.lineTo(s.points[0][0] + 0.1, s.points[0][1] + 0.1);
      drawCtx.stroke();
      drawCtx.restore();
    });
  }

  function drawPos(e) {
    const r = drawCanvas.getBoundingClientRect();
    return [(e.clientX - r.left) * drawCanvas.width / r.width, (e.clientY - r.top) * drawCanvas.height / r.height];
  }

  drawCanvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    drawCanvas.setPointerCapture(e.pointerId);
    drawing = true;
    const p = drawPos(e);
    currentStroke = { color: penColor, size: penSize, erase: erasing, points: [p] };
    strokesOf(currentNote()).push(currentStroke);
  });
  drawCanvas.addEventListener('pointermove', (e) => {
    if (!drawing || !currentStroke) return;
    e.preventDefault();
    const p = drawPos(e);
    const last = currentStroke.points[currentStroke.points.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 2) return;
    // Thicken the line a little with stylus pressure, when the device reports it.
    if (e.pressure && e.pressure > 0) currentStroke.size = Math.max(1, penSize * (0.5 + e.pressure));
    currentStroke.points.push(p);
    redrawDrawing();
  });
  function endStroke() {
    if (!drawing) return;
    drawing = false;
    currentStroke = null;
    const note = currentNote();
    note.updatedAt = now();
    redrawDrawing();
    save();
    renderSidebar();
  }
  drawCanvas.addEventListener('pointerup', endStroke);
  drawCanvas.addEventListener('pointercancel', endStroke);

  document.querySelectorAll('.swatch').forEach((b) => {
    b.addEventListener('click', () => {
      penColor = b.dataset.color;
      erasing = false;
      $('eraser-btn').setAttribute('aria-pressed', 'false');
      document.querySelectorAll('.swatch').forEach(x => x.classList.toggle('active', x === b));
    });
  });
  $('pen-size').addEventListener('change', (e) => { penSize = Number(e.target.value) || 4; });
  $('eraser-btn').addEventListener('click', () => {
    erasing = !erasing;
    $('eraser-btn').setAttribute('aria-pressed', String(erasing));
  });
  $('undo-stroke').addEventListener('click', () => {
    strokesOf(currentNote()).pop();
    currentNote().updatedAt = now();
    redrawDrawing();
    save(true);
  });
  $('clear-drawing').addEventListener('click', () => {
    if (!strokesOf(currentNote()).length) return;
    if (!confirm('Clear the drawing on this note?')) return;
    currentNote().strokes = [];
    currentNote().updatedAt = now();
    redrawDrawing();
    save(true);
  });
  $('download-drawing').addEventListener('click', () => {
    drawCanvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (noteTitle(currentNote()) || 'drawing').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });

  // ---- graphing y = f(x) ----
  function plotGraph(expr, opts) {
    const exprText = (expr || '').trim();
    const errEl = $('graph-error');
    if (!exprText) { errEl.textContent = 'Type a function of x first, e.g. x^2'; return false; }
    const doc = MathNotes.evaluateDocument(getContent(), { degrees });
    const vars = {};
    doc.variables.forEach(v => { vars[v.name] = v.value; });
    let points;
    try {
      points = MathNotes.sampleFunction(exprText, vars, { degrees, xMin: -10, xMax: 10, steps: 240 });
    } catch (e) { errEl.textContent = e.message; return false; }
    if (!points.length) { errEl.textContent = "Couldn't plot that — check it uses x, e.g. x^2 or sin(x)"; return false; }
    let yMin = Math.min(...points.map(p => p.y)), yMax = Math.max(...points.map(p => p.y));
    if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) { errEl.textContent = "Couldn't plot that."; return false; }
    if (yMax - yMin < 1e-9) { yMin -= 1; yMax += 1; }
    const pad = (yMax - yMin) * 0.15;
    yMin -= pad; yMax += pad;
    // Clamp wild asymptotes so one spike doesn't flatten the rest.
    yMin = Math.max(yMin, -100); yMax = Math.min(yMax, 100);
    const W = graphCanvas.width, H = graphCanvas.height;
    const toPx = (x, y) => [(x + 10) / 20 * W, H - (y - yMin) / (yMax - yMin) * H];
    graphCtx.clearRect(0, 0, W, H);
    graphCtx.fillStyle = '#fff'; graphCtx.fillRect(0, 0, W, H);
    graphCtx.strokeStyle = '#f3f4f6'; graphCtx.lineWidth = 1;
    for (let gx = -10; gx <= 10; gx++) { const [px] = toPx(gx, 0); graphCtx.beginPath(); graphCtx.moveTo(px, 0); graphCtx.lineTo(px, H); graphCtx.stroke(); }
    for (let gy = Math.ceil(yMin); gy <= yMax; gy++) { const [, py] = toPx(0, gy); graphCtx.beginPath(); graphCtx.moveTo(0, py); graphCtx.lineTo(W, py); graphCtx.stroke(); }
    const [ox, oy] = toPx(0, 0);
    graphCtx.strokeStyle = '#9ca3af'; graphCtx.lineWidth = 1.5;
    graphCtx.beginPath(); graphCtx.moveTo(ox, 0); graphCtx.lineTo(ox, H); graphCtx.stroke();
    graphCtx.beginPath(); graphCtx.moveTo(0, oy); graphCtx.lineTo(W, oy); graphCtx.stroke();
    graphCtx.strokeStyle = '#2563eb'; graphCtx.lineWidth = 2.5; graphCtx.lineJoin = 'round';
    graphCtx.beginPath();
    let penDown = false;
    points.forEach((p, i) => {
      const [px, py] = toPx(p.x, p.y);
      const gap = i > 0 && Math.abs(p.x - points[i - 1].x) > 0.2;
      if (!penDown || gap) { graphCtx.moveTo(px, py); penDown = true; }
      else graphCtx.lineTo(px, py);
    });
    graphCtx.stroke();
    errEl.textContent = 'y = ' + exprText + '  ·  x from −10 to 10';
    if (!opts || opts.save !== false) {
      currentNote().graphExpr = exprText;
      currentNote().updatedAt = now();
      save();
    }
    return true;
  }

  $('plot-btn').addEventListener('click', () => plotGraph($('graph-expr').value));
  $('graph-expr').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); plotGraph($('graph-expr').value); } });
  $('plot-from-note').addEventListener('click', () => {
    const lines = getContent().split('\n');
    for (const line of lines) {
      const m = line.match(/^\s*(?:y|f\(x\))\s*=\s*(.+?)\s*=?\s*$/);
      if (m) { $('graph-expr').value = m[1].trim(); plotGraph(m[1].trim()); return; }
    }
    $('graph-error').textContent = 'No y = … line in this note yet — try adding y = x^2 =';
  });

  function renderAll() {
    renderSidebar();
    renderEditor();
    redrawDrawing();
    const g = currentNote().graphExpr;
    if (g) { $('graph-expr').value = g; plotGraph(g, { save: false }); }
    else { graphCtx.clearRect(0, 0, graphCanvas.width, graphCanvas.height); $('graph-error').textContent = ''; }
    $('deg-btn').classList.toggle('active', degrees);
    $('rad-btn').classList.toggle('active', !degrees);
  }

  load();
  renderAll();
})();
