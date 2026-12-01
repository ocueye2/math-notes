// node tests/test-latex.js
const assert = require('node:assert');
const { plainToLatex, latexToPlain, isLatexLike } = require('../latex.js');
const { evaluateExpression } = require('../math.js');

assert.strictEqual(plainToLatex('2+2'), '2+2');
assert.strictEqual(plainToLatex('sqrt(144)'), '\\sqrt{144}');
assert.strictEqual(plainToLatex('1/2'), '\\frac{1}{2}');
assert.strictEqual(plainToLatex('x^2'), 'x^{2}');
assert.strictEqual(plainToLatex('x^(n+1)'), 'x^{n+1}');
assert.strictEqual(plainToLatex('pi'), '\\pi');
assert.strictEqual(plainToLatex('sin(30)'), '\\sin{30}');
assert.strictEqual(plainToLatex('2+2 ='), '2+2 =');
assert.strictEqual(plainToLatex('(a+b)/(c+d)'), '\\frac{a+b}{c+d}');

// Round-trip: LaTeX -> plain -> solver must give the same value.
const cases = [
  ['\\frac{1}{2} + \\sqrt{144}', 12.5],
  ['\\sqrt{144}', 12],
  ['x^{2}', null], // needs x; checked below with vars
  ['\\sin{30}', 0.5],
];
assert.strictEqual(evaluateExpression(latexToPlain(cases[0][0]), {}, true), cases[0][1]);
assert.strictEqual(evaluateExpression(latexToPlain(cases[1][0]), {}, true), cases[1][1]);
assert.ok(Math.abs(evaluateExpression(latexToPlain(cases[3][0]), {}, true) - 0.5) < 1e-12);
assert.strictEqual(evaluateExpression(latexToPlain('\\frac{3}{4} * 8'), {}, true), 6);
assert.strictEqual(latexToPlain('x^{2} + 3*x'), 'x^(2) + 3*x');
assert.ok(isLatexLike('\\frac{1}{2}'));
assert.ok(!isLatexLike('2+2'));

console.log('All LaTeX tests passed.');
