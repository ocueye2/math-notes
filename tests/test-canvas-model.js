// node tests/test-canvas-model.js — Math Canvas v3 data model.
const assert = require('node:assert');
const CM = require('../canvas-model.js');
const M = require('../math.js');

assert.strictEqual(CM.FORMAT_VERSION, 3);

// Reading order (R2): top-to-bottom, then left-to-right; 40px row band.
const a = CM.mathObject(400, 100, 'x = 5');   // right, top row
const b = CM.mathObject(40, 100, '2x + 5 = 15'); // left, top row
const c = CM.mathObject(40, 300, 'x^2 + 1 =');   // bottom row
const order = CM.readingOrder([a, b, c]);
assert.deepStrictEqual(order.map(o => o.expr), ['2x + 5 = 15', 'x = 5', 'x^2 + 1 =']);
// Objects 30px apart vertically count as the same row.
const d = CM.mathObject(40, 130, 'y = 2');
assert.deepStrictEqual(CM.readingOrder([a, d]).map(o => o.expr), ['y = 2', 'x = 5']);

// Solving in reading order: the design example, as objects.
const solved = CM.solveCanvas([a, b, c], M, true);
assert.strictEqual(solved.variables[0].name, 'x');
assert.strictEqual(solved.variables[0].value, 5);
const cLines = solved.map[c.id];
assert.strictEqual(solved.lines[cLines[0]].value, 26); // x^2+1 with x=5
// Moving an object changes the order — and the result: x^2+1 dragged above
// the line that defines x now errors ("not defined yet").
const above = CM.mathObject(40, 40, 'x^2 + 1 =');
const moved = CM.solveCanvas([above, b], M, true);
assert.strictEqual(moved.ordered[0].id, above.id);
assert.strictEqual(moved.lines[moved.map[above.id][0]].kind, 'error'); // x not defined yet

// Stroke grouping (R3).
const ink = CM.inkObject(0, 0, [{ points: [[10, 10], [20, 20]] }]);
ink.lastStrokeAt = 1000;
assert.strictEqual(CM.shouldGroupWith(ink, { points: [[30, 30]] }, 1500), true);  // near + soon
assert.strictEqual(CM.shouldGroupWith(ink, { points: [[30, 30]] }, 3000), false); // too late
assert.strictEqual(CM.shouldGroupWith(ink, { points: [[500, 500]] }, 1200), false); // too far
assert.strictEqual(CM.shouldGroupWith(CM.inkObject(0, 0, []), { points: [[5, 5]] }, 0), true); // empty takes first

// History.
const h = CM.createHistory(3);
h.push('a'); h.push('b');
assert.strictEqual(h.undo('c'), 'b'); // live state was 'c'; undo returns 'b'
assert.strictEqual(h.redo('b'), 'c'); // redo restores the undone live state
assert.strictEqual(h.canUndo(), true);
assert.strictEqual(h.canRedo(), false);

// Format validation / migration.
assert.strictEqual(CM.validateCanvas({ formatVersion: 3, objects: [] }).ok, true);
assert.strictEqual(CM.validateCanvas({ formatVersion: 99, objects: [] }).ok, false);
assert.strictEqual(CM.validateCanvas({ objects: [{ id: 'x' }] }).ok, false);
const migrated = CM.migrateCanvas({ name: 'Old', objects: [{ type: 'text', x: 0, y: 0 }] });
assert.strictEqual(migrated.formatVersion, 3);
assert.ok(migrated.objects[0].id);

// v2 migration: blocks stack top-to-bottom, ink keeps its strokes.
const v2 = CM.migrateV2File({
  path: 'MTH 125/Trig identities.md',
  blocks: [
    { kind: 'text', text: 'sin(30) =\nx = 5' },
    { kind: 'ink', strokes: [{ points: [[0, 0], [10, 10]] }], recognised: { ok: true, plain: '2+2', latex: '2+2', value: 4, formatted: '4', kind: 'expr' } },
  ],
});
assert.strictEqual(v2.name, 'Trig identities');
assert.strictEqual(v2.folder, 'MTH 125');
assert.strictEqual(v2.objects.length, 2);
assert.strictEqual(v2.objects[0].type, 'text');
assert.strictEqual(v2.objects[1].type, 'ink');
assert.strictEqual(v2.objects[1].recognised.plain, '2+2');
assert.ok(v2.objects[1].y > v2.objects[0].y);

console.log('All canvas-model tests passed.');
