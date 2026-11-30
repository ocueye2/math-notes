// node tests/test-math.js
const assert = require('node:assert');
const { evaluateDocument, evaluateExpression, insertAnswers, formatNumber, sampleFunction } = require('../math.js');

const vars = {};
assert.strictEqual(evaluateExpression('2+3*4', vars, true), 14);
assert.strictEqual(evaluateExpression('(2+3)*4', vars, true), 20);
assert.strictEqual(evaluateExpression('2^3^2', vars, true), 512);
assert.strictEqual(evaluateExpression('2x', { x: 5 }, true), 10);
assert.strictEqual(evaluateExpression('2(3+1)', vars, true), 8);
assert.strictEqual(evaluateExpression('sqrt(144)', vars, true), 12);
assert.strictEqual(evaluateExpression('50%', vars, true), 0.5);
assert.ok(Math.abs(evaluateExpression('sin(30)', vars, true) - 0.5) < 1e-12);
assert.ok(Math.abs(evaluateExpression('sin(30)', vars, false) - Math.sin(30)) < 1e-12);
assert.strictEqual(evaluateExpression('pi', vars, true), Math.PI);
assert.strictEqual(evaluateExpression('max(1, 9, 3)', vars, true), 9);
assert.throws(() => evaluateExpression('1/0', vars, true), /division by zero/);
assert.throws(() => evaluateExpression('y + 1', vars, true), /unknown variable y/);
assert.throws(() => evaluateExpression('2 +', vars, true));

const doc = evaluateDocument('price = 24.99\ntax = price * 0.08\ntotal = price + tax =\n2 + 3 * 4 =\nx = 5\nx^2 + 3*x =\nhello world\n', { degrees: true });
assert.strictEqual(doc.lines[0].kind, 'assign');
assert.strictEqual(doc.lines[0].formatted, '24.99');
assert.strictEqual(doc.lines[1].formatted, '1.9992');
assert.strictEqual(doc.lines[2].kind, 'assign');
assert.strictEqual(doc.lines[2].formatted, '26.9892');
assert.strictEqual(doc.lines[3].formatted, '14');
assert.strictEqual(doc.lines[5].formatted, '40');
assert.strictEqual(doc.lines[6].kind, 'text');
assert.deepStrictEqual(doc.variables.map(v => v.name), ['price', 'tax', 'total', 'x']);

const inserted = insertAnswers('2+2 =\nprice = 10\ntotal = price * 2 =\n3 * 3', { degrees: true });
assert.strictEqual(inserted, '2+2 = 4\nprice = 10\ntotal = price * 2 = 20\n3 * 3 = 9');

assert.strictEqual(formatNumber(0.1 + 0.2), '0.3');
assert.strictEqual(formatNumber(26.9892), '26.9892');

const errDoc = evaluateDocument('2 + * 3 =\nfoo + 1 =\n', { degrees: true });
assert.strictEqual(errDoc.lines[0].kind, 'error');
assert.strictEqual(errDoc.lines[1].kind, 'error');

const pts = sampleFunction('x^2', {}, { degrees: true, xMin: -2, xMax: 2, steps: 4 });
assert.strictEqual(pts.length, 5);
assert.strictEqual(pts[0].x, -2);
assert.strictEqual(pts[0].y, 4);
assert.strictEqual(pts[2].y, 0);
const pts2 = sampleFunction('sqrt(x)', {}, { degrees: true, xMin: -1, xMax: 4, steps: 5 });
assert.ok(pts2.every(p => p.x >= 0 && Number.isFinite(p.y)));

console.log('All math tests passed.');
