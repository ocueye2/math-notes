// Math Notes v2 — plain math <-> LaTeX translator.
// Pure, no eval(), no DOM. Works in the browser and in Node.
// plainToLatex:  "sqrt(144) + 1/2"  ->  "\\sqrt{144} + \\frac{1}{2}"
// latexToPlain:  "\\frac{1}{2} + \\sqrt{144}" -> "(1)/(2) + sqrt(144)"
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MathNotesLatex = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FUNCS = ['sqrt', 'cbrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'abs', 'exp'];
  const GREEK = { pi: '\\pi', tau: '\\tau', phi: '\\phi', alpha: '\\alpha', beta: '\\beta', theta: '\\theta', lambda: '\\lambda', mu: '\\mu', sigma: '\\sigma', omega: '\\omega', delta: '\\Delta' };

  // Find the balanced (...) starting at i (where s[i] === '('). Returns [inner, endIndexExclusive].
  function balancedParen(s, i) {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      if (s[j] === '(') depth++;
      else if (s[j] === ')') { depth--; if (depth === 0) return [s.slice(i + 1, j), j + 1]; }
    }
    return [s.slice(i + 1), s.length];
  }
  // Find balanced {...} starting at i.
  function balancedBrace(s, i) {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      if (s[j] === '{') depth++;
      else if (s[j] === '}') { depth--; if (depth === 0) return [s.slice(i + 1, j), j + 1]; }
    }
    return [s.slice(i + 1), s.length];
  }

  function plainToLatex(src) {
    let s = String(src == null ? '' : src).trim();
    if (!s) return '';
    // Strip a trailing '=' used to ask for the answer — the renderer shows it separately.
    const hadEquals = /=\s*$/.test(s);
    if (hadEquals) s = s.replace(/=\s*$/, '').trim();
    s = plainToLatexInner(s);
    return hadEquals ? s + ' =' : s;
  }

  function plainToLatexInner(s) {
    let out = '';
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { out += ' '; i++; continue; }
      // Functions with (...) arguments
      let matchedFunc = null;
      for (const f of FUNCS) {
        if (s.startsWith(f, i) && s[i + f.length] === '(') { matchedFunc = f; break; }
      }
      if (matchedFunc) {
        const [inner, end] = balancedParen(s, i + matchedFunc.length);
        if (matchedFunc === 'sqrt') out += '\\sqrt{' + plainToLatexInner(inner) + '}';
        else if (matchedFunc === 'cbrt') out += '\\sqrt[3]{' + plainToLatexInner(inner) + '}';
        else if (matchedFunc === 'log') out += '\\log{' + plainToLatexInner(inner) + '}';
        else if (matchedFunc === 'ln') out += '\\ln{' + plainToLatexInner(inner) + '}';
        else if (matchedFunc === 'abs') out += '\\left|' + plainToLatexInner(inner) + '\\right|';
        else out += '\\' + matchedFunc + '{' + plainToLatexInner(inner) + '}';
        i = end;
        continue;
      }
      // Greek / constants
      let matchedGreek = null;
      for (const name of Object.keys(GREEK)) {
        if (s.startsWith(name, i) && !/[A-Za-z0-9_]/.test(s[i + name.length] || '')) { matchedGreek = name; break; }
      }
      if (matchedGreek) { out += GREEK[matchedGreek]; i += matchedGreek.length; continue; }
      if (ch === '*') { out += ' \\cdot '; i++; continue; }
      if (ch === '/') { out += '/'; i++; continue; }
      if (ch === '%') { out += '\\%'; i++; continue; }
      if (ch === '^') {
        // x^2 -> x^{2} ; x^(a+b) -> x^{a+b}
        if (s[i + 1] === '(') {
          const [inner, end] = balancedParen(s, i + 1);
          out += '^{' + plainToLatexInner(inner) + '}';
          i = end;
        } else {
          let j = i + 1;
          let atom = '';
          while (j < s.length && /[A-Za-z0-9_.]/.test(s[j])) { atom += s[j]; j++; }
          out += atom ? '^{' + atom + '}' : '^';
          i = j;
        }
        continue;
      }
      out += ch;
      i++;
    }
    // Fractions: a/b where a and b are simple atoms or (...) groups -> \frac{a}{b}
    out = out.replace(/(\([^()]*\)|[A-Za-z0-9_.\\{}]+)\s*\/\s*(\([^()]*\)|[A-Za-z0-9_.\\{}]+)/g, function (m, a, b) {
      const clean = (x) => x.replace(/^\(|\)$/g, '');
      return '\\frac{' + clean(a) + '}{' + clean(b) + '}';
    });
    return out.replace(/\s+/g, ' ').trim();
  }

  function latexToPlain(src) {
    let s = String(src == null ? '' : src).trim();
    s = s.replace(/^\$+|\$+$/g, '').trim();
    s = s.replace(/\\left\(/g, '(').replace(/\\right\)/g, ')')
      .replace(/\\left\|/g, 'abs(').replace(/\\right\|/g, ')')
      .replace(/\\left\[/g, '[').replace(/\\right\]/g, ']')
      .replace(/\\cdot/g, '*').replace(/\\times/g, '*').replace(/\\div/g, '/')
      .replace(/\\%/g, '%').replace(/\\,/g, ' ').replace(/\\;/g, ' ').replace(/\\ /g, ' ');
    // \frac{a}{b} -> (a)/(b)
    s = latexFractions(s);
    s = s.replace(/\\sqrt\[3\]\{([^}]*)\}/g, 'cbrt($1)')
      .replace(/\\sqrt\{([^}]*)\}/g, 'sqrt($1)')
      .replace(/\\(sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|log|ln|abs|exp)\s*\{([^}]*)\}/g, '$1($2)')
      .replace(/\\(sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|log|ln|abs|exp)\s*\(/g, '$1(')
      .replace(/\\pi/g, 'pi').replace(/\\tau/g, 'tau').replace(/\\phi/g, 'phi')
      .replace(/\\alpha/g, 'alpha').replace(/\\theta/g, 'theta')
      .replace(/\^\{([^}]*)\}/g, '^($1)')
      .replace(/_\{([^}]*)\}/g, '_$1')
      .replace(/\\text\{([^}]*)\}/g, '$1');
    s = s.replace(/[{}]/g, '');
    return s.replace(/\s+/g, ' ').trim();
  }

  function latexFractions(s) {
    let out = s;
    let guard = 0;
    while (out.includes('\\frac') && guard++ < 20) {
      const idx = out.indexOf('\\frac');
      let j = idx + 5;
      while (out[j] === ' ') j++;
      if (out[j] !== '{') break;
      const [a, endA] = balancedBrace(out, j);
      let k = endA;
      while (out[k] === ' ') k++;
      if (out[k] !== '{') break;
      const [b, endB] = balancedBrace(out, k);
      out = out.slice(0, idx) + '(' + latexToPlain(a) + ')/(' + latexToPlain(b) + ')' + out.slice(endB);
    }
    return out;
  }

  // Render LaTeX into an element with KaTeX when available; otherwise plain-text fallback.
  function renderLatex(latex, el, displayMode) {
    if (!el) return false;
    const src = String(latex || '').replace(/^\$+|\$+$/g, '');
    if (typeof window !== 'undefined' && window.katex) {
      try {
        window.katex.render(src, el, { displayMode: !!displayMode, throwOnError: false });
        el.classList.remove('katex-fallback');
        return true;
      } catch (e) { /* fall through to fallback */ }
    }
    el.textContent = src;
    el.classList.add('katex-fallback');
    return false;
  }

  function isLatexLike(s) {
    return /\\(frac|sqrt|pi|sin|cos|tan|log|sum|int)/.test(String(s || ''));
  }

  return { plainToLatex, latexToPlain, renderLatex, isLatexLike };
});
