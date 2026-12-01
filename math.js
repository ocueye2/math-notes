// Math Notes — safe expression parser, no eval().
// Works in the browser (window.MathNotes) and in Node (module.exports).
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MathNotes = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FUNCTIONS = {
    sqrt: (x) => { if (x < 0) throw new Error('sqrt of a negative number'); return Math.sqrt(x); },
    cbrt: (x) => Math.cbrt(x),
    sin: (x, deg) => Math.sin(deg ? x * Math.PI / 180 : x),
    cos: (x, deg) => Math.cos(deg ? x * Math.PI / 180 : x),
    tan: (x, deg) => Math.tan(deg ? x * Math.PI / 180 : x),
    asin: (x, deg) => { const v = Math.asin(x); return deg ? v * 180 / Math.PI : v; },
    acos: (x, deg) => { const v = Math.acos(x); return deg ? v * 180 / Math.PI : v; },
    atan: (x, deg) => { const v = Math.atan(x); return deg ? v * 180 / Math.PI : v; },
    sinh: (x) => Math.sinh(x),
    cosh: (x) => Math.cosh(x),
    tanh: (x) => Math.tanh(x),
    log: (x) => { if (x <= 0) throw new Error('log of a non-positive number'); return Math.log10(x); },
    log10: (x) => { if (x <= 0) throw new Error('log of a non-positive number'); return Math.log10(x); },
    ln: (x) => { if (x <= 0) throw new Error('ln of a non-positive number'); return Math.log(x); },
    log2: (x) => { if (x <= 0) throw new Error('log of a non-positive number'); return Math.log2(x); },
    abs: (x) => Math.abs(x),
    floor: (x) => Math.floor(x),
    ceil: (x) => Math.ceil(x),
    round: (x) => Math.round(x),
    exp: (x) => Math.exp(x),
  };
  const MULTI_FUNCTIONS = {
    min: (...xs) => Math.min(...xs),
    max: (...xs) => Math.max(...xs),
  };
  const CONSTANTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2, phi: 1.618033988749895 };

  function tokenize(src) {
    const tokens = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (/[0-9.]/.test(ch)) {
        let j = i;
        let dots = 0;
        while (j < src.length && /[0-9.]/.test(src[j])) { if (src[j] === '.') dots++; j++; }
        if (dots > 1) throw new Error('bad number');
        // percent: 50% -> 0.5
        let isPercent = false;
        if (src[j] === '%') { isPercent = true; j++; }
        const num = parseFloat(src.slice(i, j - (isPercent ? 1 : 0)));
        if (Number.isNaN(num)) throw new Error('bad number');
        tokens.push({ type: 'num', value: isPercent ? num / 100 : num });
        i = j;
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let j = i;
        while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
        tokens.push({ type: 'name', value: src.slice(i, j) });
        i = j;
        continue;
      }
      if ('+-*/^(),'.includes(ch)) { tokens.push({ type: 'op', value: ch }); i++; continue; }
      if (ch === '×') { tokens.push({ type: 'op', value: '*' }); i++; continue; }
      if (ch === '÷') { tokens.push({ type: 'op', value: '/' }); i++; continue; }
      if (ch === '−') { tokens.push({ type: 'op', value: '-' }); i++; continue; }
      throw new Error('unexpected character "' + ch + '"');
    }
    return tokens;
  }

  // Insert implicit multiplication: 2x, 2(3), (2)(3), 3pi, xy.
  function insertImplicitMul(tokens) {
    const out = [];
    for (let k = 0; k < tokens.length; k++) {
      const t = tokens[k];
      if (out.length) {
        const prev = out[out.length - 1];
        const prevEndsValue = prev.type === 'num' ||
          (prev.type === 'op' && prev.value === ')') ||
          (prev.type === 'name' && !(prev.value in FUNCTIONS) && !(prev.value in MULTI_FUNCTIONS));
        const curStartsValue = t.type === 'num' ||
          (t.type === 'op' && t.value === '(') ||
          t.type === 'name';
        const isFunctionCall = prev.type === 'name' &&
          (prev.value in FUNCTIONS || prev.value in MULTI_FUNCTIONS) &&
          t.type === 'op' && t.value === '(';
        if (prevEndsValue && curStartsValue && !isFunctionCall) {
          out.push({ type: 'op', value: '*' });
        }
      }
      out.push(t);
    }
    return out;
  }

  function parse(tokens, vars, degrees) {
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    function parseExpr() {
      let v = parseTerm();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = next().value;
        const rhs = parseTerm();
        v = op === '+' ? v + rhs : v - rhs;
      }
      return v;
    }
    function parseTerm() {
      let v = parseFactor();
      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
        const op = next().value;
        const rhs = parseFactor();
        if (op === '*') v *= rhs;
        else if (op === '/') { if (rhs === 0) throw new Error('division by zero'); v /= rhs; }
        else v %= rhs;
      }
      return v;
    }
    function parseFactor() {
      let v = parseUnary();
      if (peek() && peek().type === 'op' && peek().value === '^') {
        next();
        const rhs = parseFactor(); // right-associative
        v = Math.pow(v, rhs);
      }
      return v;
    }
    function parseUnary() {
      if (peek() && peek().type === 'op' && peek().value === '-') { next(); return -parseUnary(); }
      if (peek() && peek().type === 'op' && peek().value === '+') { next(); return parseUnary(); }
      return parsePrimary();
    }
    function parsePrimary() {
      const t = next();
      if (!t) throw new Error('unexpected end');
      if (t.type === 'num') return t.value;
      if (t.type === 'op' && t.value === '(') {
        const v = parseExpr();
        const close = next();
        if (!close || close.type !== 'op' || close.value !== ')') throw new Error('missing )');
        return v;
      }
      if (t.type === 'name') {
        const name = t.value;
        if (peek() && peek().type === 'op' && peek().value === '(') {
          next(); // (
          const args = [];
          if (!(peek() && peek().type === 'op' && peek().value === ')')) {
            args.push(parseExpr());
            while (peek() && peek().type === 'op' && peek().value === ',') { next(); args.push(parseExpr()); }
          }
          const close = next();
          if (!close || close.type !== 'op' || close.value !== ')') throw new Error('missing )');
          if (name in FUNCTIONS) {
            if (args.length !== 1) throw new Error(name + ' takes 1 argument');
            return FUNCTIONS[name](args[0], degrees);
          }
          if (name in MULTI_FUNCTIONS) return MULTI_FUNCTIONS[name](...args);
          throw new Error('unknown function ' + name);
        }
        if (name in CONSTANTS) return CONSTANTS[name];
        if (Object.prototype.hasOwnProperty.call(vars, name)) return vars[name];
        throw new Error('unknown variable ' + name);
      }
      throw new Error('unexpected "' + t.value + '"');
    }

    const v = parseExpr();
    if (pos < tokens.length) throw new Error('unexpected "' + tokens[pos].value + '"');
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('result is not a finite number');
    return v;
  }

  function evaluateExpression(src, vars, degrees) {
    const tokens = insertImplicitMul(tokenize(src));
    if (!tokens.length) throw new Error('empty expression');
    return parse(tokens, vars, degrees);
  }

  function looksLikeMath(line) {
    // A line with a digit, an operator, or an '=' is math-ish; plain words are not.
    return /[0-9]/.test(line) || /[+\-*/^%()=]/.test(line);
  }

  function formatNumber(v) {
    if (!Number.isFinite(v)) return String(v);
    if (Object.is(v, -0)) v = 0;
    const rounded = Math.round(v * 1e10) / 1e10;
    if (Number.isInteger(rounded) && Math.abs(rounded) < 1e15) return String(rounded);
    if (Math.abs(rounded) >= 1e12 || (Math.abs(rounded) < 1e-9 && rounded !== 0)) {
      return rounded.toExponential(6).replace(/\.?0+e/, 'e');
    }
    let s = rounded.toPrecision(10);
    if (s.includes('e')) return s;
    return s.replace(/\.?0+$/, '');
  }

  const ASSIGN_RE = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/;

  // Linear-equation solving (Math Canvas R1): "2x + 5 = 15" -> x = 5.
  // Finds the single unknown variable, then uses f(t) = left - right at
  // t = 0, 1, 2: if f is linear (f(2) == 2*f(1) - f(0)), x = -f(0)/(f(1)-f(0)).
  // Returns { name, value } or null when the line is not a linear equation
  // in exactly one unknown variable.
  function solveLinearEquation(src, vars, degrees) {
    const parts = String(src).split('=');
    if (parts.length !== 2) return null;
    const left = parts[0].trim(), right = parts[1].trim();
    if (!left || !right) return null;
    // Free variables: identifiers that are not functions, constants, or
    // already-defined variables.
    const names = new Set();
    const idRe = /[A-Za-z_][A-Za-z0-9_]*/g;
    let m;
    const combined = left + ' ' + right;
    while ((m = idRe.exec(combined)) !== null) {
      const n = m[0];
      if (n in FUNCTIONS || n in MULTI_FUNCTIONS || n in CONSTANTS || n in vars) continue;
      names.add(n);
    }
    if (names.size !== 1) return null;
    const name = Array.from(names)[0];
    const f = (t) => {
      const v = Object.assign({}, vars, { [name]: t });
      return evaluateExpression(left, v, degrees) - evaluateExpression(right, v, degrees);
    };
    try {
      const f0 = f(0), f1 = f(1), f2 = f(2);
      const slope = f1 - f0;
      if (!Number.isFinite(f0) || !Number.isFinite(f1) || !Number.isFinite(f2) || Math.abs(slope) < 1e-12) return null;
      if (Math.abs(f2 - (2 * f1 - f0)) > 1e-6 * Math.max(1, Math.abs(f2))) return null; // not linear
      const value = -f0 / slope;
      if (!Number.isFinite(value)) return null;
      return { name, value };
    } catch (e) { return null; }
  }

  // Evaluate a whole document top-to-bottom. Variables defined on a line
  // are available to lines below it.
  // Returns { lines: [{ text, kind, value, formatted, error, varName, showInline }], variables }
  function evaluateDocument(text, opts) {
    const degrees = !(opts && opts.degrees === false);
    const vars = {};
    const order = [];
    const lines = String(text == null ? '' : text).split('\n').map((raw) => {
      const textLine = raw;
      const trimmed = raw.trim();
      const base = { text: textLine, kind: 'text', value: null, formatted: null, error: null, varName: null, showInline: false };
      if (!trimmed) return base;
      if (!looksLikeMath(trimmed)) return base;

      const endsWithEquals = /=\s*$/.test(trimmed);
      const withoutTrailingEquals = endsWithEquals ? trimmed.replace(/=\s*$/, '').trim() : trimmed;

      // Assignment: name = expr   (optionally with a trailing '=' to show the answer)
      const m = ASSIGN_RE.exec(withoutTrailingEquals);
      // Only treat as assignment when the left side is a single name AND
      // the original line had a '=' that is not just the trailing one,
      // or when there is no trailing '=' and there is an '=' inside.
      if (m && withoutTrailingEquals.includes('=')) {
        const name = m[1];
        const expr = m[2].trim();
        if (!expr) return { ...base, kind: 'error', error: 'missing value for ' + name };
        if (name in FUNCTIONS || name in MULTI_FUNCTIONS || name in CONSTANTS) {
          return { ...base, kind: 'error', error: name + ' is a built-in name' };
        }
        try {
          const value = evaluateExpression(expr, vars, degrees);
          if (!(name in vars)) order.push(name);
          vars[name] = value;
          return { ...base, kind: 'assign', value, formatted: formatNumber(value), varName: name, showInline: endsWithEquals };
        } catch (e) {
          return { ...base, kind: 'error', error: e.message, varName: name };
        }
      }

      // Linear equation: 2x + 5 = 15  ->  x = 5, and x becomes a variable
      // for the lines below it. Only when there is an '=' inside the line
      // (not just a trailing one) and it is not an assignment (handled above).
      if (withoutTrailingEquals.includes('=')) {
        const solved = solveLinearEquation(withoutTrailingEquals, vars, degrees);
        if (solved) {
          if (!(solved.name in vars)) order.push(solved.name);
          vars[solved.name] = solved.value;
          return { ...base, kind: 'equation', value: solved.value, formatted: formatNumber(solved.value), varName: solved.name, showInline: endsWithEquals };
        }
        // No unknown variable: an equation is a statement to check, e.g.
        // "2x = 10" after x = 5 was solved above. True -> verified, false -> error.
        const parts = withoutTrailingEquals.split('=');
        if (parts.length === 2) {
          try {
            const a = evaluateExpression(parts[0].trim(), vars, degrees);
            const b = evaluateExpression(parts[1].trim(), vars, degrees);
            if (Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))) {
              return { ...base, kind: 'equation', value: a, formatted: formatNumber(a), varName: null, showInline: endsWithEquals };
            }
            return { ...base, kind: 'error', error: 'does not hold: ' + formatNumber(a) + ' ≠ ' + formatNumber(b) };
          } catch (e) { /* fall through to the plain-expression error below */ }
        }
      }

      // Plain expression, with or without a trailing '='
      try {
        const value = evaluateExpression(withoutTrailingEquals, vars, degrees);
        return { ...base, kind: 'expr', value, formatted: formatNumber(value), showInline: endsWithEquals };
      } catch (e) {
        // Only surface an error when the user clearly typed math;
        // a sentence that happens to contain a digit stays quiet.
        if (/[=+\-*/^%()]/.test(trimmed) || /^\s*[0-9]/.test(trimmed)) {
          return { ...base, kind: 'error', error: e.message };
        }
        return base;
      }
    });
    const variables = order.map((name) => ({ name, value: vars[name], formatted: formatNumber(vars[name]) }));
    return { lines, variables };
  }

  // Return the text with every answer written in after its '='.
  // Lines ending in '=' get the value appended; plain expressions get ' = value'.
  function insertAnswers(text, opts) {
    const { lines } = evaluateDocument(text, opts);
    return lines.map((l) => {
      if ((l.kind === 'expr' || l.kind === 'assign') && l.formatted != null) {
        if (/=\s*$/.test(l.text.trim())) return l.text.replace(/\s*$/, '') + ' ' + l.formatted;
        if (l.kind === 'expr') return l.text + ' = ' + l.formatted;
      }
      // An equation's answer is the variable's value; only write it in when
      // the line already ends with '=' (otherwise the pill shows it).
      if (l.kind === 'equation' && l.formatted != null && /=\s*$/.test(l.text.trim())) {
        return l.text.replace(/\s*$/, '') + ' ' + l.formatted;
      }
      return l.text;
    }).join('\n');
  }

  // Sample y = f(x) over [xMin, xMax] for graphing.
  // Returns [{x, y}] with non-finite points skipped (gaps at asymptotes).
  function sampleFunction(expr, vars, opts) {
    const o = opts || {};
    const degrees = !(o.degrees === false);
    const xMin = o.xMin == null ? -10 : o.xMin;
    const xMax = o.xMax == null ? 10 : o.xMax;
    const steps = o.steps || 200;
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const x = xMin + (xMax - xMin) * i / steps;
      try {
        const y = evaluateExpression(expr, Object.assign({}, vars, { x }), degrees);
        if (Number.isFinite(y)) points.push({ x, y });
      } catch (e) { /* skip: undefined here, e.g. sqrt of a negative */ }
    }
    return points;
  }

  return { evaluateExpression, evaluateDocument, insertAnswers, formatNumber, sampleFunction, solveLinearEquation, FUNCTIONS: Object.keys(FUNCTIONS).concat(Object.keys(MULTI_FUNCTIONS)), CONSTANTS: Object.keys(CONSTANTS) };
});
