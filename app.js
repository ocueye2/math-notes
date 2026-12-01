// Math Notes v2 — Obsidian-style vault app.
// Vault = plain .md files (in localStorage for now, with folder import/export).
// Canvas = text lines + ink blocks on one page. LaTeX via KaTeX. Solving via math.js.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const V = window.MathNotesVault;
  const L = window.MathNotesLatex;
  const MN = window.MathNotes;
  const MC = window.MathNotesCanvas;
  const STORE = 'math-notes-v2-vault-v1';
  const V1_STORE = 'math-notes-v1';

  const editor = $('editor'), fileTreeEl = $('file-tree'), tabsEl = $('tabs'),
    inkBlocksEl = $('ink-blocks'), titleInput = $('note-title'), savedStatus = $('saved-status');

  let files = [];
  let openTabs = [];
  let activePath = null;
  let degrees = true;
  let theme = 'dark';
  let solutionColor = 'emerald';
  let saveTimer = null;
  let collapsed = new Set();
  let lastFocusedLine = 0;
  let inkControllers = [];

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const now = () => Date.now();
  const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function seedFiles() {
    const t = now();
    return [
      { path: 'Home.md', content: '---\ntags: [home]\n---\n\n# Home\n\nWelcome to Math Notes v2.\n\nSee [[MTH 125/Trig identities]] and [[MTH 125/Final Review]].\n\nTry it:\n\n2 + 3 * 4 =\nsqrt(144) =\nprice = 24.99\ntotal = price * 1.08 =\n', strokes: [], inkBlocks: [], graphExpr: 'x^2', updatedAt: t, createdAt: t },
      { path: 'MTH 125/Trig identities.md', content: '---\ntags: [mth125, trig]\n---\n\n# Trig identities\n\nsin(30) =\nx = 5\nx^2 + 3*x =\n\nBack to [[Home]].\n', strokes: [], inkBlocks: [], graphExpr: 'sin(x)', updatedAt: t, createdAt: t },
      { path: 'MTH 125/Final Review.md', content: '# Final Review\n\nReview [[Trig identities]].\n\n2^10 =\n', strokes: [], inkBlocks: [], graphExpr: 'x^2', updatedAt: t, createdAt: t },
      { path: 'Templates/Class note.md', content: '# {{title}}\n\nDate: {{date}}\n\n## Notes\n\n## Practice\n\n2 + 2 =\n', strokes: [], inkBlocks: [], graphExpr: '', updatedAt: t, createdAt: t },
    ];
  }

  function migrateV1() {
    try {
      const raw = localStorage.getItem(V1_STORE);
      if (!raw) return [];
      const data = JSON.parse(raw);
      if (!Array.isArray(data.notes) || !data.notes.length) return [];
      return data.notes.map((n) => ({
        path: V.uniquePath([], (n.title || 'Untitled note').trim() + '.md'),
        content: n.content || '',
        strokes: [],
        inkBlocks: (n.content, []),
        graphExpr: '',
        updatedAt: n.updatedAt || now(), createdAt: now(),
      }));
    } catch (e) { return []; }
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) {
        const data = JSON.parse(raw);
        if (Array.isArray(data.files) && data.files.length) {
          files = data.files.map(normaliseFile);
          openTabs = (data.openTabs || []).filter(p => files.some(f => f.path === p));
          activePath = data.activePath && files.some(f => f.path === data.activePath) ? data.activePath : files[0].path;
          degrees = data.degrees !== false;
          theme = data.theme || 'dark';
          solutionColor = data.solutionColor || 'emerald';
          if (!openTabs.length) openTabs = [activePath];
          return;
        }
      }
    } catch (e) { /* start fresh */ }
    const imported = migrateV1();
    files = imported.length ? imported : seedFiles();
    // v1 drawings were stored per-note as strokes in localStorage; keep them as an ink block.
    try {
      const raw = localStorage.getItem(V1_STORE);
      if (raw) {
        const data = JSON.parse(raw);
        (data.notes || []).forEach((n, i) => {
          // v1 had no per-note strokes in the saved record, so nothing to migrate here.
          void n; void i;
        });
      }
    } catch (e) { /* ignore */ }
    openTabs = [files[0].path];
    activePath = files[0].path;
  }
  function normaliseFile(f) {
    return Object.assign({ strokes: [], inkBlocks: [], graphExpr: '' }, f, {
      inkBlocks: Array.isArray(f.inkBlocks) ? f.inkBlocks : (Array.isArray(f.strokes) && f.strokes.length ? [{ id: uid(), strokes: f.strokes }] : []),
    });
  }
  function save(immediate) {
    const write = () => {
      try {
        localStorage.setItem(STORE, JSON.stringify({ files, openTabs, activePath, degrees, theme, solutionColor }));
        savedStatus.textContent = 'Saved ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        $('file-count').textContent = files.length + ' files';
      } catch (e) { savedStatus.textContent = 'Could not save in this browser'; }
    };
    if (immediate) { clearTimeout(saveTimer); write(); return; }
    savedStatus.textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(write, 350);
  }

  const activeFile = () => files.find(f => f.path === activePath) || files[0];
  function getBody(file) { return V.stripFrontmatter(file.content); }
  function setBody(file, body) {
    const fm = V.parseFrontmatter(file.content);
    const head = file.content.startsWith('---\n') ? file.content.slice(0, file.content.indexOf('\n---\n') + 5) : '';
    file.content = (head ? head : '') + body;
    file.updatedAt = now();
  }
  function titleOf(file) { return V.titleFromPath(file.path); }

  // ---------- file tree / tabs ----------
  function renderTree() {
    fileTreeEl.innerHTML = '';
    const tree = V.folderTree(files);
    const renderNode = (node, depth) => {
      Object.values(node.folders).sort((a, b) => a.name.localeCompare(b.name)).forEach((folder) => {
        const isCollapsed = collapsed.has(folder.path);
        const row = document.createElement('div');
        row.className = 'tree-folder';
        row.textContent = (isCollapsed ? '▸ ' : '▾ ') + folder.name;
        row.addEventListener('click', () => { if (collapsed.has(folder.path)) collapsed.delete(folder.path); else collapsed.add(folder.path); renderTree(); });
        fileTreeEl.appendChild(row);
        if (!isCollapsed) {
          const wrap = document.createElement('div');
          wrap.className = 'tree-children';
          fileTreeEl.appendChild(wrap);
          const savedParent = fileTreeEl;
          // render children into wrap by temporarily swapping the container
          const prev = fileTreeEl;
          void prev; void savedParent;
          // simple: render folder files + subfolders directly into wrap
          folder.files.forEach(f => wrap.appendChild(fileRow(f)));
          Object.values(folder.folders).sort((a, b) => a.name.localeCompare(b.name)).forEach((sub) => {
            const subRow = document.createElement('div');
            subRow.className = 'tree-folder';
            subRow.textContent = (collapsed.has(sub.path) ? '▸ ' : '▾ ') + sub.name;
            subRow.addEventListener('click', () => { if (collapsed.has(sub.path)) collapsed.delete(sub.path); else collapsed.add(sub.path); renderTree(); });
            wrap.appendChild(subRow);
            if (!collapsed.has(sub.path)) {
              const subWrap = document.createElement('div');
              subWrap.className = 'tree-children';
              sub.files.forEach(f => subWrap.appendChild(fileRow(f)));
              wrap.appendChild(subWrap);
            }
          });
        }
      });
      node.files.forEach(f => fileTreeEl.appendChild(fileRow(f)));
      void depth;
    };
    renderNode(tree, 0);
  }
  function fileRow(f) {
    const b = document.createElement('div');
    b.className = 'tree-file' + (f.path === activePath ? ' active' : '');
    b.textContent = titleOf(f);
    b.title = f.path;
    b.addEventListener('click', () => openFile(f.path));
    return b;
  }
  function renderTabs() {
    tabsEl.innerHTML = '';
    openTabs.forEach((p) => {
      const f = files.find(x => x.path === p);
      if (!f) return;
      const t = document.createElement('button');
      t.type = 'button';
      t.className = 'tab' + (p === activePath ? ' active' : '');
      t.innerHTML = '<span>' + escapeHtml(titleOf(f)) + '</span><span class="x" title="Close tab">×</span>';
      t.addEventListener('click', (e) => {
        if (e.target.classList.contains('x')) {
          openTabs = openTabs.filter(x => x !== p);
          if (!openTabs.length) openTabs = [files[0].path];
          if (activePath === p) activePath = openTabs[0];
          renderAll(); save(true);
        } else openFile(p);
      });
      tabsEl.appendChild(t);
    });
  }
  function openFile(path) {
    if (!openTabs.includes(path)) openTabs.push(path);
    activePath = path;
    save(true);
    renderAll();
    document.getElementById('sidebar').classList.remove('open');
  }

  // ---------- editor ----------
  function getLines() {
    return Array.from(editor.querySelectorAll('.line-text')).map(el => el.textContent.replace(/\u00a0/g, ' '));
  }
  function convertLineForSolve(line) {
    const trimmed = line.trim();
    // [[links]] and # headings are text, never math — a folder name like
    // "MTH 125" contains digits, so without this the solver would error on it.
    if (trimmed.includes('[[') || trimmed.startsWith('#')) return '';
    if (L.isLatexLike(trimmed)) {
      const inner = trimmed.replace(/^\$+|\$+$/g, '');
      return L.latexToPlain(inner);
    }
    return line;
  }
  function renderEditor() {
    const file = activeFile();
    inkControllers.forEach(c => { try { c.destroy(); } catch (e) {} });
    inkControllers = [];
    const body = getBody(file);
    const lines = body.split('\n');
    editor.innerHTML = '';
    lines.forEach((text) => {
      const row = document.createElement('div');
      row.className = 'line';
      const input = document.createElement('div');
      input.className = 'line-text';
      input.contentEditable = 'true';
      input.spellcheck = false;
      input.textContent = text;
      const latexEl = document.createElement('span');
      latexEl.className = 'line-latex';
      const result = document.createElement('span');
      result.className = 'line-result';
      result.contentEditable = 'false';
      row.appendChild(input);
      row.appendChild(latexEl);
      row.appendChild(result);
      editor.appendChild(row);
    });
    titleInput.value = titleOf(file);
    $('note-path').textContent = file.path;
    $('graph-expr').value = file.graphExpr || 'x^2';
    evaluateAndPaint();
    renderInkBlocks();
    renderGraph();
  }

  function evaluateAndPaint() {
    const file = activeFile();
    const lines = getLines();
    const converted = lines.map(convertLineForSolve).join('\n');
    const result = MN.evaluateDocument(converted, { degrees });
    const rows = editor.querySelectorAll('.line');
    result.lines.forEach((line, i) => {
      const row = rows[i];
      if (!row) return;
      const out = row.querySelector('.line-result');
      const latexEl = row.querySelector('.line-latex');
      row.classList.toggle('has-error', line.kind === 'error');
      // LaTeX preview for math lines
      const srcLine = lines[i] || '';
      const plain = convertLineForSolve(srcLine).replace(/=\s*$/, '').trim();
      if ((line.kind === 'expr' || line.kind === 'assign') && plain) {
        const latex = L.isLatexLike(srcLine) ? srcLine.replace(/^\$+|\$+$/g, '') : L.plainToLatex(plain);
        L.renderLatex(latex, latexEl, false);
        latexEl.style.display = '';
      } else if (srcLine.trim().startsWith('$') && srcLine.trim().endsWith('$')) {
        L.renderLatex(srcLine.trim().replace(/^\$+|\$+$/g, ''), latexEl, false);
        latexEl.style.display = '';
      } else {
        latexEl.textContent = '';
        latexEl.style.display = 'none';
      }
      if (line.kind === 'error') {
        out.className = 'line-result error';
        out.textContent = '⚠ ' + (line.error || 'Error');
      } else if (line.kind === 'assign') {
        out.className = 'line-result solution';
        out.textContent = (line.showInline ? '' : '= ') + line.formatted;
      } else if (line.kind === 'expr') {
        out.className = 'line-result solution';
        out.textContent = (line.showInline ? '' : '= ') + line.formatted;
        if (!line.showInline) out.classList.add('ghost');
      } else {
        out.className = 'line-result';
        out.textContent = '';
      }
    });
    renderVariables(result);
    renderRightPanel(result);
    const words = getBody(file).split(/\s+/).filter(Boolean).length;
    $('word-count').textContent = words + ' words';
    return result;
  }

  function renderVariables(result) {
    const list = $('var-list');
    list.innerHTML = '';
    $('no-vars').style.display = result.variables.length ? 'none' : '';
    result.variables.forEach((v) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = '<span>' + escapeHtml(v.name) + '</span><span>' + escapeHtml(v.formatted) + '</span>';
      b.addEventListener('click', () => insertAtCaret(v.name));
      li.appendChild(b);
      list.appendChild(li);
    });
  }

  function renderRightPanel(result) {
    const file = activeFile();
    const body = getBody(file);
    const outline = $('outline');
    outline.innerHTML = '';
    V.extractHeadings(file.content).forEach((h) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = h;
      b.addEventListener('click', () => {
        const idx = getLines().findIndex(l => l.includes(h));
        const rows = editor.querySelectorAll('.line-text');
        if (rows[idx]) rows[idx].focus();
      });
      li.appendChild(b); outline.appendChild(li);
    });
    const idx = V.buildIndex(files);
    const backs = idx.backlinks[titleOf(file).toLowerCase()] || [];
    const bl = $('backlinks');
    bl.innerHTML = '';
    $('no-backlinks').style.display = backs.length ? 'none' : '';
    backs.forEach((bk) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = bk.fromTitle + (bk.line ? ' — ' + bk.line : '');
      b.addEventListener('click', () => openFile(bk.fromPath));
      li.appendChild(b); bl.appendChild(li);
    });
    // Outgoing links — add under backlinks as a small list
    const outgoing = idx.outgoing[file.path] || [];
    if (outgoing.length) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = '→ Links to: ' + outgoing.join(', ');
      b.addEventListener('click', () => {
        const target = idx.byTitle[outgoing[0].toLowerCase()];
        if (target) openFile(target.path);
      });
      li.appendChild(b); bl.appendChild(li);
    }
    void result;
  }

  function syncFromEditor() {
    const file = activeFile();
    setBody(file, getLines().join('\n'));
    save();
    renderTree();
  }

  function placeCaret(el, atEnd) {
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(!atEnd);
    const sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(range);
  }
  function insertAtCaret(text) {
    const rows = editor.querySelectorAll('.line-text');
    const target = rows[lastFocusedLine] || rows[rows.length - 1];
    if (!target) return;
    placeCaret(target, true);
    document.execCommand('insertText', false, text);
  }

  editor.addEventListener('input', (e) => {
    if (!e.target.classList.contains('line-text')) return;
    lastFocusedLine = Array.from(editor.querySelectorAll('.line-text')).indexOf(e.target);
    evaluateAndPaint();
    syncFromEditor();
  });
  editor.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!el.classList || !el.classList.contains('line-text')) return;
    const rows = editor.querySelectorAll('.line-text');
    const idx = Array.from(rows).indexOf(el);
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const sel = window.getSelection();
      let before = el.textContent, after = '';
      if (sel.rangeCount) {
        const off = sel.getRangeAt(0).startOffset;
        before = el.textContent.slice(0, off); after = el.textContent.slice(off);
      }
      el.textContent = before;
      // insert a new line row after idx
      const row = document.createElement('div');
      row.className = 'line';
      const input = document.createElement('div');
      input.className = 'line-text'; input.contentEditable = 'true'; input.spellcheck = false; input.textContent = after;
      const latexEl = document.createElement('span'); latexEl.className = 'line-latex';
      const result = document.createElement('span'); result.className = 'line-result'; result.contentEditable = 'false';
      row.appendChild(input); row.appendChild(latexEl); row.appendChild(result);
      const allRows = editor.querySelectorAll('.line');
      if (allRows[idx + 1]) editor.insertBefore(row, allRows[idx + 1]); else editor.appendChild(row);
      placeCaret(input, false);
      evaluateAndPaint(); syncFromEditor();
    } else if (e.key === 'Backspace') {
      const sel = window.getSelection();
      const atStart = sel.rangeCount && sel.getRangeAt(0).startOffset === 0;
      if (atStart && idx > 0) {
        e.preventDefault();
        const prev = rows[idx - 1];
        prev.textContent = prev.textContent + el.textContent;
        el.closest('.line').remove();
        placeCaret(prev, true);
        evaluateAndPaint(); syncFromEditor();
      }
    } else if (e.key === 'ArrowUp' && idx > 0) { e.preventDefault(); placeCaret(rows[idx - 1], true); }
    else if (e.key === 'ArrowDown' && idx < rows.length - 1) { e.preventDefault(); placeCaret(rows[idx + 1], false); }
  });

  // ---------- ink blocks (canvas) ----------
  function renderInkBlocks() {
    const file = activeFile();
    if (!Array.isArray(file.inkBlocks)) file.inkBlocks = [];
    inkBlocksEl.innerHTML = '';
    file.inkBlocks.forEach((block) => {
      const wrap = document.createElement('div');
      wrap.className = 'ink-block';
      wrap.innerHTML =
        '<div class="ink-toolbar">' +
        '<button class="swatch active" type="button" data-color="#1c1c1e" style="background:#1c1c1e" aria-label="Black"></button>' +
        '<button class="swatch" type="button" data-color="#2563eb" style="background:#2563eb" aria-label="Blue"></button>' +
        '<button class="swatch" type="button" data-color="#dc2626" style="background:#dc2626" aria-label="Red"></button>' +
        '<button class="swatch" type="button" data-color="#16a34a" style="background:#16a34a" aria-label="Green"></button>' +
        '<select class="ink-size"><option value="2">Fine</option><option value="4" selected>Medium</option><option value="8">Thick</option></select>' +
        '<button class="btn ink-eraser" type="button">Eraser</button>' +
        '<button class="btn ink-undo" type="button">Undo</button>' +
        '<button class="btn ink-clear" type="button">Clear</button>' +
        '<button class="btn ink-convert" type="button" title="Convert this drawing to math">Convert to LaTeX…</button>' +
        '<button class="btn ink-png" type="button">PNG</button>' +
        '<button class="btn danger ink-delete" type="button">Delete drawing</button>' +
        '</div>';
      const canvas = document.createElement('canvas');
      canvas.className = 'ink-canvas';
      canvas.width = 900; canvas.height = 320;
      wrap.appendChild(canvas);
      inkBlocksEl.appendChild(wrap);
      if (!Array.isArray(block.strokes)) block.strokes = [];
      const ctrl = MC.createInkCanvas(canvas, block.strokes, { onChange: () => { file.updatedAt = now(); save(); } });
      inkControllers.push(ctrl);
      wrap.querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', () => {
        ctrl.setColor(b.dataset.color);
        wrap.querySelectorAll('.swatch').forEach(x => x.classList.toggle('active', x === b));
      }));
      wrap.querySelector('.ink-size').addEventListener('change', (e) => ctrl.setSize(Number(e.target.value) || 4));
      wrap.querySelector('.ink-eraser').addEventListener('click', (e) => {
        const on = !ctrl.isErasing(); ctrl.setErasing(on);
        e.target.textContent = on ? 'Eraser on' : 'Eraser';
      });
      wrap.querySelector('.ink-undo').addEventListener('click', () => ctrl.undo());
      wrap.querySelector('.ink-clear').addEventListener('click', () => { if (confirm('Clear this drawing?')) ctrl.clear(); });
      wrap.querySelector('.ink-delete').addEventListener('click', () => {
        if (!confirm('Delete this drawing?')) return;
        file.inkBlocks = file.inkBlocks.filter(b => b !== block);
        file.updatedAt = now(); save(true); renderAll();
      });
      wrap.querySelector('.ink-png').addEventListener('click', () => {
        canvas.toBlob((blob) => {
          if (!blob) return;
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = titleOf(file).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '-drawing.png';
          a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        });
      });
      wrap.querySelector('.ink-convert').addEventListener('click', () => {
        const typed = prompt('Handwriting recognition needs an API key in v2.0 (see DESIGN-v2.md §6.2).\n\nType the math you drew, e.g. 2+2 or x^2, and it will be added as a line and solved:');
        if (typed == null || !typed.trim()) return;
        const body = getBody(file);
        setBody(file, (body ? body + '\n' : '') + typed.trim() + ' =');
        save(true); renderAll();
      });
    });
  }
  $('add-ink').addEventListener('click', () => {
    const file = activeFile();
    if (!Array.isArray(file.inkBlocks)) file.inkBlocks = [];
    file.inkBlocks.push({ id: uid(), strokes: [] });
    file.updatedAt = now(); save(true); renderAll();
    const c = inkBlocksEl.querySelector('.ink-block:last-child canvas');
    if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // ---------- graph ----------
  function renderGraph() {
    const file = activeFile();
    const expr = ($('graph-expr').value || file.graphExpr || 'x^2').trim();
    const doc = MN.evaluateDocument(getLines().map(convertLineForSolve).join('\n'), { degrees });
    const vars = {}; doc.variables.forEach(v => { vars[v.name] = v.value; });
    const res = MC.drawGraph($('graph-canvas'), expr, vars, degrees);
    $('graph-error').textContent = res.ok ? 'y = ' + expr + '  ·  x from −10 to 10' : (res.error || "Couldn't plot that.");
  }
  $('plot-btn').addEventListener('click', () => {
    const file = activeFile();
    file.graphExpr = $('graph-expr').value.trim();
    save(true); renderGraph();
  });
  $('plot-from-note').addEventListener('click', () => {
    for (const line of getLines()) {
      const m = line.match(/^\s*(?:y|f\(x\))\s*=\s*(.+?)\s*=?\s*$/);
      if (m) { $('graph-expr').value = m[1].trim(); $('plot-btn').click(); return; }
    }
    $('graph-error').textContent = 'No y = … line in this note yet — try adding y = x^2 =';
  });

  // ---------- note actions ----------
  $('insert-answers').addEventListener('click', () => {
    const file = activeFile();
    const converted = getLines().map(convertLineForSolve).join('\n');
    const withAnswers = MN.insertAnswers(converted, { degrees });
    // insertAnswers works on plain text; keep original LaTeX lines as-is where they were LaTeX.
    setBody(file, withAnswers);
    save(true); renderAll();
    savedStatus.textContent = 'Answers written in';
  });
  $('duplicate-note').addEventListener('click', () => {
    const src = activeFile();
    const copy = Object.assign({}, src, { path: V.uniquePath(files, src.path.replace(/\.md$/i, ' copy.md')), updatedAt: now() });
    files.push(copy); openFile(copy.path); save(true);
  });
  $('rename-note').addEventListener('click', () => {
    const file = activeFile();
    const next = prompt('Rename note (title only):', titleOf(file));
    if (!next || next.trim() === titleOf(file)) return;
    const folder = file.path.includes('/') ? file.path.split('/').slice(0, -1).join('/') : '';
    const newPath = V.uniquePath(files, V.pathFromTitle(next.trim(), folder));
    files = V.renameFile(files, file.path, newPath);
    openTabs = openTabs.map(p => p === file.path ? newPath : p);
    activePath = newPath; save(true); renderAll();
  });
  $('move-note').addEventListener('click', () => {
    const file = activeFile();
    const folder = prompt('Move to folder (e.g. MTH 125, or blank for root):', file.path.includes('/') ? file.path.split('/').slice(0, -1).join('/') : '');
    if (folder == null) return;
    const moved = V.moveFile(files, file.path, folder.trim());
    const newPath = moved.find(f => f.path !== file.path && V.titleFromPath(f.path) === titleOf(file));
    files = moved;
    if (newPath) { openTabs = openTabs.map(p => p === file.path ? newPath.path : p); activePath = newPath.path; }
    save(true); renderAll();
  });
  $('delete-note').addEventListener('click', () => {
    const file = activeFile();
    if (files.length <= 1) { alert('Keep at least one note.'); return; }
    if (!confirm('Delete "' + titleOf(file) + '"? It will move to Trash/ so you can get it back.')) return;
    files = V.renameFile(files, file.path, V.uniquePath(files, 'Trash/' + titleOf(file) + '.md'));
    openTabs = openTabs.filter(p => p !== file.path);
    activePath = openTabs[0] || files[0].path;
    if (!openTabs.length) openTabs = [activePath];
    save(true); renderAll();
  });
  $('export-note').addEventListener('click', () => {
    const file = activeFile();
    download(titleOf(file).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.md', file.content);
  });
  function download(filename, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  titleInput.addEventListener('input', () => {
    const file = activeFile();
    const folder = file.path.includes('/') ? file.path.split('/').slice(0, -1).join('/') : '';
    const newPath = V.pathFromTitle(titleInput.value.trim() || 'Untitled', folder);
    if (newPath !== file.path && titleInput.value.trim()) {
      files = V.renameFile(files, file.path, V.uniquePath(files, newPath));
      openTabs = openTabs.map(p => p === file.path ? newPath : p);
      activePath = newPath;
      save(); renderTree(); renderTabs();
      $('note-path').textContent = newPath;
    }
  });

  // ---------- sidebar: new note / folder / search / vault io ----------
  $('new-note').addEventListener('click', () => createNote('', ''));
  $('new-tab-note').addEventListener('click', () => createNote('', ''));
  function createNote(folder, template) {
    const title = prompt('New note title:', 'Untitled');
    if (!title) return;
    const path = V.uniquePath(files, V.pathFromTitle(title, folder || ''));
    const file = { path, content: template || '', strokes: [], inkBlocks: [], graphExpr: '', updatedAt: now(), createdAt: now() };
    files.push(file); openFile(path); save(true);
  }
  $('new-folder').addEventListener('click', () => {
    const folder = prompt('New folder name:', 'New folder');
    if (!folder) return;
    createNote(folder.trim(), '# ' + folder.trim() + '\n\n');
  });
  $('search').addEventListener('input', (e) => {
    const q = e.target.value.trim();
    const box = $('search-results');
    if (!q) { box.hidden = true; box.innerHTML = ''; renderTree(); return; }
    const hits = V.searchFiles(files, q);
    box.hidden = false;
    box.innerHTML = '';
    hits.slice(0, 20).forEach((f) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = f.path;
      b.addEventListener('click', () => { openFile(f.path); e.target.value = ''; box.hidden = true; });
      box.appendChild(b);
    });
    if (!hits.length) box.innerHTML = '<p class="muted">No matches.</p>';
  });
  $('export-vault').addEventListener('click', () => {
    download('math-notes-vault.json', JSON.stringify({ exportedAt: new Date().toISOString(), files }, null, 2));
  });
  $('import-vault').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (f.name.endsWith('.json')) {
          const data = JSON.parse(reader.result);
          if (Array.isArray(data.files)) { files = data.files.map(normaliseFile); openTabs = [files[0].path]; activePath = files[0].path; save(true); renderAll(); }
        } else {
          const path = V.uniquePath(files, f.name);
          files.push({ path, content: String(reader.result), strokes: [], inkBlocks: [], graphExpr: '', updatedAt: now(), createdAt: now() });
          openFile(path); save(true);
        }
      } catch (err) { alert('Could not import that file: ' + err.message); }
    };
    reader.readAsText(f);
    e.target.value = '';
  });
  $('open-folder').addEventListener('click', async () => {
    if (!window.showDirectoryPicker) { alert('Your browser does not support opening a folder directly. Use Import vault instead.'); return; }
    try {
      const dir = await window.showDirectoryPicker();
      const imported = [];
      async function walk(handle, prefix) {
        for await (const entry of handle.values()) {
          if (entry.kind === 'file' && entry.name.endsWith('.md')) {
            const file = await entry.getFile();
            imported.push({ path: (prefix ? prefix + '/' : '') + entry.name, content: await file.text(), strokes: [], inkBlocks: [], graphExpr: '', updatedAt: now(), createdAt: now() });
          } else if (entry.kind === 'directory') {
            await walk(entry, (prefix ? prefix + '/' : '') + entry.name);
          }
        }
      }
      await walk(dir, '');
      if (!imported.length) { alert('No .md files in that folder.'); return; }
      imported.forEach((f) => {
        const existing = files.find(x => x.path === f.path);
        if (existing) existing.content = f.content; else files.push(f);
      });
      activePath = imported[0].path; openTabs = [activePath];
      save(true); renderAll();
    } catch (err) { if (err.name !== 'AbortError') alert('Could not open folder: ' + err.message); }
  });

  // ---------- theme / settings ----------
  function applyTheme() {
    document.body.dataset.theme = theme;
    document.body.dataset.solution = solutionColor;
    $('deg-btn').classList.toggle('active', degrees);
    $('rad-btn').classList.toggle('active', !degrees);
    $('angle-status').textContent = degrees ? 'Deg' : 'Rad';
    $('solution-color').value = solutionColor;
  }
  $('theme-btn').addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    save(true);
  });
  $('deg-btn').addEventListener('click', () => { degrees = true; applyTheme(); evaluateAndPaint(); save(); });
  $('rad-btn').addEventListener('click', () => { degrees = false; applyTheme(); evaluateAndPaint(); save(); });
  $('solution-color').addEventListener('change', (e) => { solutionColor = e.target.value; applyTheme(); save(true); });
  $('menu-toggle').addEventListener('click', () => document.getElementById('sidebar').classList.toggle('open'));

  // ---------- command palette / quick switcher ----------
  const palette = $('palette'), paletteInput = $('palette-input'), paletteList = $('palette-list');
  let paletteMode = 'command', paletteItems = [], paletteActive = 0;
  const COMMANDS = [
    { title: 'New note', run: () => createNote('', '') },
    { title: 'New folder', run: () => $('new-folder').click() },
    { title: 'Toggle light / dark theme', run: () => $('theme-btn').click() },
    { title: 'Insert answers', run: () => $('insert-answers').click() },
    { title: 'Plot graph', run: () => $('plot-btn').click() },
    { title: 'Add drawing', run: () => $('add-ink').click() },
    { title: 'Export vault', run: () => $('export-vault').click() },
    { title: 'Graph view', run: () => openGraphView() },
    { title: 'Toggle Deg / Rad', run: () => { degrees = !degrees; applyTheme(); evaluateAndPaint(); save(); } },
  ];
  function openPalette(mode) {
    paletteMode = mode || 'command';
    palette.hidden = false;
    paletteInput.value = '';
    paletteInput.placeholder = paletteMode === 'file' ? 'Search files…' : 'Type a command or search files…';
    paletteInput.focus();
    renderPalette('');
  }
  function closePalette() { palette.hidden = true; }
  function renderPalette(q) {
    const query = (q || '').toLowerCase();
    paletteItems = [];
    if (paletteMode === 'file' || query) {
      V.searchFiles(files, query).slice(0, 12).forEach((f) => paletteItems.push({ title: 'Open: ' + f.path, run: () => openFile(f.path) }));
    }
    if (paletteMode === 'command') {
      COMMANDS.filter(c => !query || c.title.toLowerCase().includes(query)).forEach(c => paletteItems.push(c));
    }
    paletteActive = 0;
    paletteList.innerHTML = '';
    paletteItems.forEach((item, i) => {
      const li = document.createElement('li');
      li.textContent = item.title;
      if (i === 0) li.classList.add('active');
      li.addEventListener('click', () => { closePalette(); item.run(); });
      paletteList.appendChild(li);
    });
    if (!paletteItems.length) paletteList.innerHTML = '<li>No matches.</li>';
  }
  paletteInput.addEventListener('input', () => renderPalette(paletteInput.value));
  paletteInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePalette();
    else if (e.key === 'ArrowDown') { e.preventDefault(); paletteActive = Math.min(paletteActive + 1, paletteItems.length - 1); highlightPalette(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); paletteActive = Math.max(paletteActive - 1, 0); highlightPalette(); }
    else if (e.key === 'Enter') { e.preventDefault(); const item = paletteItems[paletteActive]; if (item) { closePalette(); item.run(); } }
  });
  function highlightPalette() {
    Array.from(paletteList.children).forEach((li, i) => li.classList.toggle('active', i === paletteActive));
  }
  $('palette-btn').addEventListener('click', () => openPalette('command'));
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); openPalette('command'); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); openPalette('file'); }
    else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); $('search').focus(); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(true); }
    else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); $('insert-answers').click(); }
    else if (e.key === 'Escape') closePalette();
  });

  // ---------- graph view ----------
  let graphNodes = [];
  function openGraphView() {
    const view = $('graph-view');
    view.hidden = false;
    const canvas = $('graph-view-canvas');
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const idx = V.buildIndex(files);
    graphNodes = files.map((f, i) => {
      const angle = (i / Math.max(files.length, 1)) * Math.PI * 2;
      return { path: f.path, title: titleOf(f), x: W / 2 + Math.cos(angle) * (W / 2 - 90), y: H / 2 + Math.sin(angle) * (H / 2 - 90), links: (idx.outgoing[f.path] || []).length };
    });
    ctx.strokeStyle = '#8b8b8b'; ctx.lineWidth = 1;
    graphNodes.forEach((n) => {
      const f = files.find(x => x.path === n.path);
      (V.buildIndex(files).outgoing[f.path] || []).forEach((t) => {
        const target = graphNodes.find(x => x.title.toLowerCase() === t.toLowerCase());
        if (!target) return;
        ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(target.x, target.y); ctx.stroke();
      });
    });
    graphNodes.forEach((n) => {
      ctx.beginPath(); ctx.arc(n.x, n.y, 14, 0, Math.PI * 2);
      ctx.fillStyle = n.links ? '#a78bfa' : '#555'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(n.title.slice(0, 12), n.x, n.y + 28);
    });
  }
  $('graph-view-btn').addEventListener('click', openGraphView);
  $('graph-view-close').addEventListener('click', () => { $('graph-view').hidden = true; });
  $('graph-view-canvas').addEventListener('click', (e) => {
    const r = e.target.getBoundingClientRect();
    const x = (e.clientX - r.left) * e.target.width / r.width;
    const y = (e.clientY - r.top) * e.target.height / r.height;
    const hit = graphNodes.find(n => Math.hypot(n.x - x, n.y - y) < 20);
    if (hit) { $('graph-view').hidden = true; openFile(hit.path); }
  });

  function renderAll() {
    applyTheme();
    renderTree();
    renderTabs();
    renderEditor();
    $('file-count').textContent = files.length + ' files';
  }

  load();
  // Default theme from saved state: body starts dark in HTML; keep it unless user toggled.
  // (Theme preference is stored implicitly by the toggle; v2.0 keeps dark as the Obsidian default.)
  renderAll();
  save(true);
})();
