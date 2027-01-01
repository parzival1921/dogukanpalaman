/*
 * Bahis düzeninin ölçüleri ve baskısı. 3B masa ile telefondaki masa aynı çizimi
 * kullanır. Birim, bir sayı hücresinin boyudur: x sıfırdan 36'ya, z sayılardan
 * dış bahislere doğru artar.
 */
(function (root) {
  'use strict';
  const { rules, tex } = root.Rulet;
  const { INK, DISPLAY } = tex;

  const OUTSIDE = { d1: '1–12', d2: '13–24', d3: '25–36', low: '1–18', even: 'ÇİFT', odd: 'TEK', high: '19–36' };

  /* dim: { zw, cw, kw, rh, dh, eh }. Nesnenin içeriği değişirse ölçüler de değişir. */
  function plan(dim) {
    const X = (u) => (u < 1 ? u * dim.zw : u < 13 ? dim.zw + (u - 1) * dim.cw : dim.zw + 12 * dim.cw + (u - 13) * dim.kw);
    const Z = (v) => (v < 3 ? v * dim.rh : v < 4 ? 3 * dim.rh + (v - 3) * dim.dh : 3 * dim.rh + dim.dh + (v - 4) * dim.eh);

    /* Bahis noktasının kapladığı hücre, mantıksal koordinatla */
    function cell(id) {
      const s = rules.SPOTS.get(id);
      if (id === 'n0') return [0, 0, 1, 3];
      if (s.kind === 'straight') return [s.u - 0.5, s.v - 0.5, s.u + 0.5, s.v + 0.5];
      if (s.kind === 'column') return [13, s.v - 0.5, 14, s.v + 0.5];
      if (s.kind === 'dozen') return [s.u - 2, 3, s.u + 2, 4];
      return [s.u - 1, 4, s.u + 1, 5];
    }
    /* Ölçü -> mantıksal koordinat */
    function logical(x, z) {
      const a = dim.zw, b = a + 12 * dim.cw, c = 3 * dim.rh;
      const u = x < a ? x / dim.zw : x < b ? 1 + (x - a) / dim.cw : 13 + (x - b) / dim.kw;
      const v = z < c ? z / dim.rh : z < c + dim.dh ? 3 + (z - c) / dim.dh : 4 + (z - c - dim.dh) / dim.eh;
      return { u, v };
    }
    return { X, Z, cell, logical };
  }

  /* Kendi hücresi olan, vurgulanabilen noktalar */
  const CELLS = [...rules.SPOTS.values()].filter((s) => ['straight', 'dozen', 'column', 'even'].includes(s.kind)).map((s) => s.id);

  /* Düzeni g'ye çizer; vertical ise yazılar, çizim çeyrek tur dönünce dik duracak yönde */
  function paint(g, dim, vertical, weight) {
    const { X, Z, cell } = plan(dim), w = weight || 1;
    g.lineJoin = 'miter';

    const text = (s, x, y, size, max, color) => {
      g.save();
      g.translate(x, y);
      if (vertical) g.rotate(-Math.PI / 2);
      g.font = `100px ${DISPLAY}`;
      const m = g.measureText(s);
      const k = Math.min(size / 100, max / m.width);
      g.scale(k, k);
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillStyle = color || INK.ivory;
      g.fillText(s, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      g.restore();
    };
    /* Köşeleri içe oyuk levha */
    const plaque = (x0, y0, x1, y1, inset, notch) => {
      x0 += inset; y0 += inset; x1 -= inset; y1 -= inset;
      g.beginPath();
      g.moveTo(x0 + notch, y0);
      g.lineTo(x1 - notch, y0); g.arc(x1, y0, notch, Math.PI, Math.PI / 2, true);
      g.lineTo(x1, y1 - notch); g.arc(x1, y1, notch, -Math.PI / 2, Math.PI, true);
      g.lineTo(x0 + notch, y1); g.arc(x0, y1, notch, 0, -Math.PI / 2, true);
      g.lineTo(x0, y0 + notch); g.arc(x0, y0, notch, Math.PI / 2, 0, true);
      g.closePath();
    };
    const across = (x0, y0, x1, y1) => (vertical ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0]);

    // Sayılar
    for (let n = 1; n <= 36; n++) {
      const [u0, v0, u1, v1] = cell('n' + n), x0 = X(u0), x1 = X(u1), y0 = Z(v0), y1 = Z(v1);
      plaque(x0, y0, x1, y1, 0.055, 0.13);
      g.fillStyle = INK[rules.colorOf(n)];
      g.fill();
      const [cw, ch] = across(x0, y0, x1, y1);
      text(String(n), (x0 + x1) / 2, (y0 + y1) / 2, Math.min(0.66 * ch, 0.72), cw * 0.72);
    }
    // Sıfır
    const zb = Z(3), zx = X(1), tip = Math.min(0.42, dim.zw * 0.42);
    const zero = (i) => {
      g.beginPath();
      g.moveTo(zx - i, i); g.lineTo(tip + i * 0.4, i); g.lineTo(i * 1.15, tip * 1.1 + i * 0.4);
      g.lineTo(i * 1.15, zb - tip * 1.1 - i * 0.4); g.lineTo(tip + i * 0.4, zb - i); g.lineTo(zx - i, zb - i);
      g.closePath();
    };
    zero(0.055); g.fillStyle = INK.zero; g.fill();
    text('0', zx * 0.53, zb / 2, 0.95, 0.72);

    // Çizgiler
    g.strokeStyle = INK.ivory;
    g.lineWidth = 0.026 * w;
    const line = (a, b, c2, d) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c2, d); g.stroke(); };
    for (let i = 0; i <= 12; i++) line(X(1 + i), 0, X(1 + i), zb);
    for (let i = 0; i <= 3; i++) line(X(1), i * dim.rh, X(14), i * dim.rh);
    line(X(14), 0, X(14), zb);
    zero(0); g.stroke();
    for (let i = 0; i <= 3; i++) line(X(1 + i * 4), zb, X(1 + i * 4), Z(5));
    for (let i = 1; i < 6; i += 2) line(X(1 + i * 2), Z(4), X(1 + i * 2), Z(5));
    line(X(1), Z(4), X(13), Z(4));
    line(X(1), Z(5), X(13), Z(5));

    // Dış bahisler
    for (let i = 1; i <= 3; i++) {
      const [u0, v0, u1, v1] = cell('k' + i), [cw] = across(X(u0), Z(v0), X(u1), Z(v1));
      text('2:1', (X(u0) + X(u1)) / 2, (Z(v0) + Z(v1)) / 2, 0.5, cw * 0.7);
    }
    for (const id of Object.keys(OUTSIDE)) {
      const [u0, v0, u1, v1] = cell(id), [cw, ch] = across(X(u0), Z(v0), X(u1), Z(v1));
      text(OUTSIDE[id], (X(u0) + X(u1)) / 2, (Z(v0) + Z(v1)) / 2, Math.min(0.52, ch * 0.62), cw * 0.8);
    }
    for (const id of ['red', 'black']) {
      const [u0, v0, u1, v1] = cell(id), cx = (X(u0) + X(u1)) / 2, cy = (Z(v0) + Z(v1)) / 2;
      const hw = (X(u1) - X(u0)) * 0.4, hh = (Z(v1) - Z(v0)) * 0.37;
      const gem = (k) => { g.beginPath(); g.moveTo(cx - hw * k, cy); g.lineTo(cx, cy - hh * k); g.lineTo(cx + hw * k, cy); g.lineTo(cx, cy + hh * k); g.closePath(); };
      gem(1); g.fillStyle = INK[id]; g.fill(); g.lineWidth = 0.022 * w; g.stroke();
      gem(0.68); g.lineWidth = 0.012 * w; g.stroke();
    }
  }

  root.Rulet.board = { plan, paint, CELLS };
})(window);
