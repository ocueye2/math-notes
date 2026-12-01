// Math Notes v2 — ink canvas (freehand drawing, one block per canvas element).
// Browser only. Strokes are plain data: [{ color, size, erase, points: [[x,y], ...] }]
// so they can be saved in a note / vault sidecar file and redrawn anywhere.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MathNotesCanvas = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function createInkCanvas(canvas, strokes, opts) {
    const o = opts || {};
    const ctx = canvas.getContext('2d');
    let color = o.color || '#1c1c1e';
    let size = o.size || 4;
    let erasing = false;
    let drawing = false;
    let current = null;

    function redraw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      (strokes || []).forEach((s) => {
        if (!s.points || !s.points.length) return;
        ctx.save();
        ctx.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over';
        ctx.strokeStyle = s.color || '#1c1c1e';
        ctx.lineWidth = s.size || 4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(s.points[0][0], s.points[0][1]);
        for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i][0], s.points[i][1]);
        if (s.points.length === 1) ctx.lineTo(s.points[0][0] + 0.1, s.points[0][1] + 0.1);
        ctx.stroke();
        ctx.restore();
      });
    }

    function pos(e) {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
    }
    function onDown(e) {
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      drawing = true;
      current = { color, size, erase: erasing, points: [pos(e)] };
      strokes.push(current);
    }
    function onMove(e) {
      if (!drawing || !current) return;
      e.preventDefault();
      const p = pos(e);
      const last = current.points[current.points.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 2) return;
      if (e.pressure && e.pressure > 0) current.size = Math.max(1, size * (0.5 + e.pressure));
      current.points.push(p);
      redraw();
    }
    function onUp() {
      if (!drawing) return;
      drawing = false;
      current = null;
      redraw();
      if (o.onChange) o.onChange();
    }

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    redraw();

    return {
      redraw,
      setColor(c) { color = c; erasing = false; },
      setSize(n) { size = n; },
      setErasing(v) { erasing = !!v; },
      isErasing() { return erasing; },
      undo() { strokes.pop(); redraw(); if (o.onChange) o.onChange(); },
      clear() { strokes.length = 0; redraw(); if (o.onChange) o.onChange(); },
      destroy() {
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onUp);
      },
    };
  }

  // Draw a graph of y = f(x) on a canvas, using MathNotes.sampleFunction.
  function drawGraph(canvas, expr, vars, degrees) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    let points = [];
    try { points = root.MathNotes.sampleFunction(expr, vars || {}, { degrees, xMin: -10, xMax: 10, steps: 240 }); } catch (e) { return { ok: false, error: e.message }; }
    if (!points.length) return { ok: false, error: "Couldn't plot that — check it uses x, e.g. x^2" };
    let yMin = Math.min.apply(null, points.map(p => p.y));
    let yMax = Math.max.apply(null, points.map(p => p.y));
    if (yMax - yMin < 1e-9) { yMin -= 1; yMax += 1; }
    const pad = (yMax - yMin) * 0.15; yMin -= pad; yMax += pad;
    yMin = Math.max(yMin, -100); yMax = Math.min(yMax, 100);
    const toPx = (x, y) => [(x + 10) / 20 * W, H - (y - yMin) / (yMax - yMin) * H];
    ctx.strokeStyle = '#f3f4f6'; ctx.lineWidth = 1;
    for (let gx = -10; gx <= 10; gx++) { const px = toPx(gx, 0)[0]; ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke(); }
    for (let gy = Math.ceil(yMin); gy <= yMax; gy++) { const py = toPx(0, gy)[1]; ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(W, py); ctx.stroke(); }
    const ox = toPx(0, 0)[0], oy = toPx(0, 0)[1];
    ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(ox, 0); ctx.lineTo(ox, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, oy); ctx.lineTo(W, oy); ctx.stroke();
    ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
    ctx.beginPath();
    let penDown = false;
    points.forEach((p, i) => {
      const px = toPx(p.x, p.y)[0], py = toPx(p.x, p.y)[1];
      const gap = i > 0 && Math.abs(p.x - points[i - 1].x) > 0.2;
      if (!penDown || gap) { ctx.moveTo(px, py); penDown = true; } else ctx.lineTo(px, py);
    });
    ctx.stroke();
    return { ok: true };
  }

  return { createInkCanvas, drawGraph };
});
