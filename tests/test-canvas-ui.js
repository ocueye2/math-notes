// node tests/test-canvas-ui.js — Math Canvas v3 UI regressions (jsdom).
// Covers the three bugs reported Dec 1, 2026, all reproduced live on
// https://ocueye2.github.io/math-notes/ before fixing:
//   1. File context-menu items were all dead: the menu hid itself on the
//      pointerdown that clicks a button, swallowing the click, so Delete,
//      Rename and Duplicate never ran.
//   2. Folders had no right-click menu at all (no contextmenu handler).
//   3. Equations could not be edited: the default Draw tool grabbed the
//      click and deposited ink instead of focusing the editor.
// Loads the real app (index.html + scripts) in jsdom; no model download.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch (e) {
  try {
    ({ JSDOM } = require('/tmp/jsdom-test/node_modules/jsdom'));
  } catch (e2) {
    console.log('jsdom not available — UI tests skipped (npm install jsdom to run them).');
    process.exit(0);
  }
}

const dir = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadScript(win, file) {
  win.eval(fs.readFileSync(path.join(dir, file), 'utf8'));
}

(async () => {
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  window.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    getContext() { return this; },
    set strokeStyle(v) {}, set lineWidth(v) {}, set lineCap(v) {}, set lineJoin(v) {},
  });
  window.HTMLElement.prototype.setPointerCapture = () => {};
  window.HTMLElement.prototype.releasePointerCapture = () => {};
  window.confirm = () => true;
  window.prompt = () => 'Renamed';
  loadScript(window, 'math.js');
  loadScript(window, 'latex.js');
  loadScript(window, 'canvas-model.js');
  loadScript(window, 'recognise.js');
  loadScript(window, 'math-canvas.js');
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await sleep(800);

  const MC = window.__mathCanvas;
  const doc = window.document;
  assert.ok(MC, 'test handle exists');
  assert.strictEqual(MC.state.active.name, 'Algebra', 'seed canvas opens');

  const treeText = () => doc.getElementById('canvas-tree').textContent;
  const fileRow = (name) => Array.from(doc.querySelectorAll('#canvas-tree .file'))
    .find((el) => el.textContent.includes(name));
  const folderHead = (name) => Array.from(doc.querySelectorAll('#canvas-tree .folder'))
    .find((el) => el.textContent.includes(name));
  const fire = (el, type, opts) => el.dispatchEvent(new window.MouseEvent(type, Object.assign({ bubbles: true, clientX: 10, clientY: 10 }, opts || {})));

  // --- Bug 1: file Delete (and the menu in general) must actually run. ---
  const doomed = await MC.newCanvas('Throwaway');
  await MC.openCanvas(doomed.id);
  assert.ok(fileRow('Throwaway'), 'throwaway canvas listed');
  fire(fileRow('Throwaway'), 'contextmenu');
  const menu = doc.getElementById('context-menu');
  assert.strictEqual(menu.hidden, false, 'file context menu opens');
  const delBtn = Array.from(menu.querySelectorAll('button')).find((b) => b.textContent === 'Delete');
  assert.ok(delBtn, 'menu has a Delete button');
  await sleep(20); // the outside-click hide listener registers on a timeout
  fire(delBtn, 'pointerdown');
  assert.strictEqual(menu.hidden, false,
    'pointerdown on a menu button must NOT hide the menu before the click (this swallowed every menu action)');
  fire(delBtn, 'click');
  await sleep(300);
  assert.ok(!fileRow('Throwaway'), 'deleted canvas leaves the sidebar');
  const remaining = await window.MathCanvasModel.store.list();
  assert.ok(!remaining.some((c) => c.id === doomed.id), 'deleted canvas leaves the store');

  // --- Bug 1b: Rename runs too (same dead-menu cause). ---
  const scratch = MC.state.canvases.find((c) => c.name === 'Scratchpad');
  await MC.openCanvas(scratch.id);
  fire(fileRow('Scratchpad'), 'contextmenu');
  const renameBtn = Array.from(menu.querySelectorAll('button')).find((b) => b.textContent === 'Rename…');
  assert.ok(renameBtn, 'menu has a Rename button');
  fire(renameBtn, 'click');
  await sleep(200);
  assert.ok(fileRow('Renamed'), 'rename applies the new name');

  // --- Bug 2: folders get a context menu with Rename / Delete. ---
  fire(folderHead('School'), 'contextmenu');
  assert.strictEqual(menu.hidden, false, 'folder context menu opens');
  const folderLabels = Array.from(menu.querySelectorAll('button')).map((b) => b.textContent);
  assert.ok(folderLabels.includes('Rename…') && folderLabels.includes('Delete'),
    'folder menu offers Rename and Delete, got ' + JSON.stringify(folderLabels));
  const folderDel = Array.from(menu.querySelectorAll('button')).find((b) => b.textContent === 'Delete');
  fire(folderDel, 'click');
  await sleep(300);
  assert.ok(!folderHead('School'), 'deleted folder leaves the sidebar');
  const algebra = MC.state.canvases.find((c) => c.name === 'Algebra');
  assert.ok(algebra, 'deleting a folder does NOT delete its canvases');
  assert.strictEqual(algebra.folder, '', 'its canvases move to the top level');
  const storedAlgebra = await window.MathCanvasModel.store.load(algebra.id);
  assert.strictEqual(storedAlgebra.folder, '', 'the move persists');

  // --- Bug 3: clicking an equation edits it, even with the Draw tool. ---
  await MC.openCanvas(algebra.id);
  MC.setTool('draw'); // the default tool — it used to deposit ink here
  const mathObj = MC.state.active.objects.find((o) => o.type === 'math');
  assert.ok(mathObj, 'Algebra has a math object');
  const before = MC.state.active.objects.length;
  const edit = doc.querySelector(`[data-id="${mathObj.id}"] .math-edit`);
  assert.ok(edit, 'math object has an editor element');
  fire(edit, 'pointerdown');
  assert.strictEqual(MC.state.active.objects.length, before,
    'pointerdown on an equation must not start an ink stroke');
  // Typing in the editor updates the expression and re-solves it.
  edit.focus();
  edit.textContent = '2x + 5 = 20';
  edit.dispatchEvent(new window.Event('input', { bubbles: true }));
  await sleep(400); // solve debounce
  const pill = doc.querySelector(`[data-id="${mathObj.id}"] .solution-pill`);
  assert.ok(pill && pill.textContent.includes('7.5'),
    'edited equation re-solves (2x+5=20 -> x=7.5), got ' + (pill && pill.textContent));

  console.log('All canvas UI tests passed (menu actions, folder menu, equation editing).');
  process.exit(0);
})().catch((e) => { console.error('UI TEST FAILED:', e); process.exit(1); });
