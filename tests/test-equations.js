// node tests/test-equations.js — linear-equation solving (Math Canvas R1).
const assert = require('node:assert');
const { evaluateDocument, solveLinearEquation } = require('../math.js');

// The design example, end to end.
let doc = evaluateDocument('2x + 5 = 15\n2x = 10\nx = 5', { degrees: true });
assert.strictEqual(doc.lines[0].kind, 'equation');
assert.strictEqual(doc.lines[0].value, 5);
assert.strictEqual(doc.lines[0].varName, 'x');
assert.strictEqual(doc.lines[1].kind, 'equation'); // verified statement, 2*5 = 10
assert.strictEqual(doc.lines[1].value, 10);
assert.strictEqual(doc.lines[2].kind, 'assign');
assert.strictEqual(doc.variables[0].name, 'x');
assert.strictEqual(doc.variables[0].value, 5);

assert.deepStrictEqual(solveLinearEquation('2x+5=15', {}, true), { name: 'x', value: 5 });
assert.deepStrictEqual(solveLinearEquation('15 = 2x + 5', {}, true), { name: 'x', value: 5 });
assert.deepStrictEqual(solveLinearEquation('3x = 12', {}, true), { name: 'x', value: 4 });
assert.deepStrictEqual(solveLinearEquation('x + 3 = 7', {}, true), { name: 'x', value: 4 });
assert.deepStrictEqual(solveLinearEquation('x/2 + 1 = 5', {}, true), { name: 'x', value: 8 });
assert.strictEqual(solveLinearEquation('x^2 = 16', {}, true), null); // not linear
assert.strictEqual(solveLinearEquation('x + y = 5', {}, true), null); // two unknowns
assert.strictEqual(solveLinearEquation('2 + 2 = 4', {}, true), null); // no unknown
assert.deepStrictEqual(solveLinearEquation('x = 5', {}, true), { name: 'x', value: 5 }); // degenerate equation; evaluateDocument treats it as an assignment first

// A solved variable is available below, and a false statement errors.
doc = evaluateDocument('2x + 5 = 15\nx^2 + 1 =\n2x = 11', { degrees: true });
assert.strictEqual(doc.lines[1].kind, 'expr');
assert.strictEqual(doc.lines[1].value, 26);
assert.strictEqual(doc.lines[2].kind, 'error');
assert.ok(doc.lines[2].error.includes('does not hold'));

// A true statement with no unknowns verifies.
doc = evaluateDocument('2 + 2 = 4', { degrees: true });
assert.strictEqual(doc.lines[0].kind, 'equation');
assert.strictEqual(doc.lines[0].value, 4);

console.log('All equation tests passed.');
