/*
 * Telefondaki bahis masası: büyük ekrandakiyle aynı baskı, yanan kutular, iki
 * oyuncunun fişleri ve parmağın altındaki bahis. Düz (2B) çizimdir.
 */
(function (root) {
  'use strict';
  const { rules, game: G, board: B, chips: C, tex } = root.Rulet;
  const EDGE = 5;       // baskının kenar boşluğu (piksel)
  const POP = 170;      // konan fişin yerine oturma süresi (ms)
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  function create(box) {
    const [under, print] = tex.canvas(1, 1), [over, live] = tex.canvas(1, 1);
    under.setAttribute('aria-hidden', 'true');
    over.setAttribute('aria-hidden', 'true');
    box.append(under, over);

    const dim = { zw: 1.05, cw: 1, kw: 0.95, rh: 2.4, dh: 1.9, eh: 1.9 };
    const { X, Z, cell, logical } = B.plan(dim);
    let unit = 1, tall = true, left = 0, top = 0, dpr = 1, margin = [0.24, 0.24];
    let bets = {}, colors = [0, 1], me = 0, lit = null, frame = 0;
    const faces = new Map(), born = new Map();

    /* Çizim birimi bir sayı hücresinin kısa kenarı; dikeyde eksenler çeyrek tur döner */
    function aim(g) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, box.clientWidth, box.clientHeight);
      g.translate(left, top);
      if (tall) g.rotate(Math.PI / 2);
      g.scale(unit, unit);
    }
    /* Masa ölçüsü -> kutunun içindeki piksel */
    const spot = (x, z) => (tall ? [left - z * unit, top + x * unit] : [left + x * unit, top + z * unit]);

    function layout() {
      const W = box.clientWidth, H = box.clientHeight;
      if (!W || !H) return;
      dpr = Math.min(3, root.devicePixelRatio || 1);
      tall = H * 1.12 > W;      // hücrenin dar kenarı parmağa hangi duruşta daha büyükse
      const long = (tall ? H : W) - EDGE * 2, short = (tall ? W : H) - EDGE * 2;
      unit = long / (dim.zw + 12 + dim.kw);
      dim.rh = clamp(short / unit / 4.56, 0.9, tall ? 3 : 1.7);
      dim.dh = dim.eh = dim.rh * 0.78;
      const span = Z(5) * unit;
      if (tall) { left = W / 2 + span / 2; top = EDGE; } else { left = EDGE; top = (H - span) / 2; }
      margin = [clamp(8 / unit, 0.2, 0.28), clamp(13 / (dim.rh * unit), 0.1, 0.24)];
      for (const c of [under, over]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      aim(print);
      B.paint(print, dim, tall, clamp(1.35 / (0.026 * unit), 1, 2));
      faces.clear();
      draw();
    }

    /* Kutudaki piksel -> bahis. Kenardan az taşan parmak da masada sayılır. */
    function at(px, py) {
      const x = tall ? py - top : px - left, z = tall ? left - px : py - top, slack = 14;
      const w = X(14) * unit, h = Z(5) * unit;
      if (x < -slack || z < -slack || x > w + slack || z > h + slack) return null;
      const q = logical(clamp(x, 0, w) / unit, clamp(z, 0, h) / unit);
      return rules.spotAt(clamp(q.u, 0, 14), clamp(q.v, 0, 5), margin[0], margin[1]);
    }

    /* ---- fişler ---- */
    function face(color, value, size) {
      const key = color + ':' + value;
      let c = faces.get(key);
      if (!c) { if (faces.size > 50) faces.clear(); c = C.face(color, value, size); faces.set(key, c); }
      return c;
    }
    const size = () => clamp(Math.min(unit * 0.96, dim.rh * unit * 0.5), 18, 46);
    function chip(p, value, x, y, scale) {
      const d = size() * scale, r = d / 2, n = Math.min(5, G.breakdown(value).length);
      const c = C.COLORS[colors[p]], g = live;
      g.save();
      g.shadowColor = 'rgba(0, 0, 0, .55)'; g.shadowBlur = 5 * dpr; g.shadowOffsetY = 2 * dpr;
      for (let i = 0; i < n; i++) {
        g.fillStyle = i % 2 ? c.base : c.deep;
        g.beginPath(); g.arc(x, y + (n - 1 - i) * 1.5, r, 0, Math.PI * 2); g.fill();
        g.shadowColor = 'transparent';
      }
      g.drawImage(face(colors[p], value, Math.round(size() * dpr * 1.1)), x - r, y - r, d, d);
      g.restore();
    }

    function draw() {
      frame = 0;
      aim(live);
      if (lit) {
        const on = new Set(lit.nums.map((n) => 'n' + n));
        if (!lit.id.startsWith('n')) on.add(lit.id);
        live.fillStyle = 'rgba(244, 232, 205, .5)';
        for (const id of B.CELLS) {
          if (!on.has(id)) continue;
          const [u0, v0, u1, v1] = cell(id);
          live.fillRect(X(u0) + 0.03, Z(v0) + 0.03, X(u1) - X(u0) - 0.06, Z(v1) - Z(v0) - 0.06);
        }
      }
      live.setTransform(dpr, 0, 0, dpr, 0, 0);
      const t = root.performance.now();
      let more = false;
      // Kendi fişleriniz üstte kalır
      for (const p of [1 - me, me]) {
        for (const id of Object.keys(bets)) {
          const v = bets[id][p], s = rules.SPOTS.get(id);
          if (!v || !s) continue;
          const [x, y] = spot(X(s.u), Z(s.v)), both = bets[id][1 - p] > 0 ? size() * 0.24 * (p === me ? 1 : -1) : 0;
          const k = born.has(id + p) ? (t - born.get(id + p)) / POP : 1;
          if (k < 1) more = true; else born.delete(id + p);
          chip(p, v, x + both, y + both, 1 + 0.4 * Math.pow(1 - Math.min(1, k), 2));
        }
      }
      if (more) plan();
    }
    const plan = () => { if (!frame) frame = root.requestAnimationFrame(draw); };

    return {
      layout, at, size,
      get tall() { return tall; },
      /* next: { nokta: [tutar, tutar] }; who: bu telefonun yeri */
      show(next, look, who) {
        for (const id of Object.keys(next)) next[id].forEach((v, p) => { if (v > ((bets[id] || [0, 0])[p] || 0)) born.set(id + p, root.performance.now()); });
        if (String(look) !== String(colors)) faces.clear();
        bets = {};
        for (const id of Object.keys(next)) bets[id] = next[id].slice();
        colors = look.slice(); me = who;
        plan();
      },
      light(s) { if (s !== lit) { lit = s; plan(); } },
      /* Bahsin ekrandaki yeri */
      place(id) { const s = rules.SPOTS.get(id), r = box.getBoundingClientRect(), q = spot(X(s.u), Z(s.v)); return { x: r.left + q[0], y: r.top + q[1] }; },
    };
  }

  root.Rulet.mat = { create };
})(window);
