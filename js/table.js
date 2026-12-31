/*
 * Bahis masası: çuhaya basılı düzen, vurgulanan hücreler ve dokunma hesabı.
 * Dikey ekranda masa saat yönünde çeyrek tur döner, yazılar dik kalır.
 */
(function (root) {
  'use strict';
  const T = root.THREE;
  const { rules, tex } = root.Rulet;
  const { INK, DISPLAY } = tex;
  const PAD = 0.26;

  const OUTSIDE = { d1: '1–12', d2: '13–24', d3: '25–36', low: '1–18', even: 'ÇİFT', odd: 'TEK', high: '19–36' };

  function create(maxTexture) {
    const group = new T.Group();
    const dim = { zw: 1, cw: 1, kw: 1, rh: 1.1, dh: 0.8, eh: 0.8, W: 14, H: 4.9 };
    let vertical = false;

    const print = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshStandardMaterial({ transparent: true, roughness: 0.95, envMapIntensity: 0.35, depthWrite: false }));
    print.rotation.x = -Math.PI / 2;
    print.position.y = 0.004;
    print.receiveShadow = true;
    print.renderOrder = 1;
    group.add(print);

    /* Hücre vurguları: sayılar ve dış bahisler için birer ışıklı düzlem */
    const glow = new Map();
    const plane = new T.PlaneGeometry(1, 1);
    for (const s of rules.SPOTS.values()) {
      if (!['straight', 'dozen', 'column', 'even'].includes(s.kind)) continue;
      const m = new T.Mesh(plane, new T.MeshBasicMaterial({ color: '#d79a3c', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.007;
      m.renderOrder = 2;
      m.visible = false;
      glow.set(s.id, { mesh: m, value: 0, target: 0 });
      group.add(m);
    }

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

    function draw() {
      const w = dim.W + PAD * 2, h = dim.H + PAD * 2;
      const px = Math.min(292, Math.min(maxTexture, 4096) / w);
      const [c, g] = tex.canvas(Math.round(w * px), Math.round(h * px));
      g.scale(px, px);
      g.translate(PAD, PAD);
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
      g.lineWidth = 0.026;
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
        gem(1); g.fillStyle = INK[id]; g.fill(); g.lineWidth = 0.022; g.stroke();
        gem(0.68); g.lineWidth = 0.012; g.stroke();
      }
      return c;
    }

    let current = null, ink = 1;
    function layout(o) {
      const key = JSON.stringify(o);
      if (key === current) return;
      current = key;
      Object.assign(dim, o.dim);
      vertical = !!o.vertical;
      dim.W = X(14); dim.H = Z(5);
      group.rotation.y = vertical ? -Math.PI / 2 : 0;
      if (print.material.map) print.material.map.dispose();
      print.material.map = tex.texture(draw(), { aniso: 16 });
      print.material.needsUpdate = true;
      print.scale.set(dim.W + PAD * 2, dim.H + PAD * 2, 1);
      for (const [id, e] of glow) {
        const [u0, v0, u1, v1] = cell(id), i = 0.03;
        e.mesh.scale.set(X(u1) - X(u0) - i, Z(v1) - Z(v0) - i, 1);
        e.mesh.position.x = (X(u0) + X(u1)) / 2 - dim.W / 2;
        e.mesh.position.z = (Z(v0) + Z(v1)) / 2 - dim.H / 2;
      }
    }

    const local = new T.Vector3();
    return {
      group, dim, layout,
      get vertical() { return vertical; },
      /* Mantıksal koordinat -> dünya */
      world(u, v, out) {
        return (out || new T.Vector3()).set(X(u) - dim.W / 2, 0, Z(v) - dim.H / 2).applyAxisAngle(T.Object3D.DEFAULT_UP, group.rotation.y).add(group.position);
      },
      /* Dünya -> mantıksal koordinat */
      logical(p) {
        local.copy(p).sub(group.position).applyAxisAngle(T.Object3D.DEFAULT_UP, -group.rotation.y);
        const x = local.x + dim.W / 2, z = local.z + dim.H / 2, a = dim.zw, b = a + 12 * dim.cw, c = 3 * dim.rh;
        const u = x < a ? x / dim.zw : x < b ? 1 + (x - a) / dim.cw : 13 + (x - b) / dim.kw;
        const v = z < c ? z / dim.rh : z < c + dim.dh ? 3 + (z - c) / dim.dh : 4 + (z - c - dim.dh) / dim.eh;
        return { u, v };
      },
      corners() {
        const p = PAD * 0.4;
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new T.Vector3(a * (dim.W / 2 + p), 0, b * (dim.H / 2 + p)).applyAxisAngle(T.Object3D.DEFAULT_UP, group.rotation.y).add(group.position));
      },
      /* Verilen hücreleri yakar, gerisini söndürür */
      highlight(levels) {
        for (const [id, e] of glow) e.target = levels[id] || 0;
      },
      /* Açılışta dikey ekranda baskı gizlenir, oyun başlarken belirir */
      show(on, now) { ink = on ? 1 : 0; if (now) print.material.opacity = ink; },
      update(dt) {
        let busy = false;
        const p = print.material;
        if (Math.abs(ink - p.opacity) > 0.004) { p.opacity += (ink - p.opacity) * Math.min(1, dt * 5); busy = true; } else p.opacity = ink;
        print.visible = p.opacity > 0;
        for (const e of glow.values()) {
          const d = e.target - e.value;
          if (Math.abs(d) < 0.004) e.value = e.target;
          else { e.value += d * Math.min(1, dt * (d > 0 ? 22 : 9)); busy = true; }
          e.mesh.visible = e.value > 0.004;
          e.mesh.material.opacity = e.value;
        }
        return busy;
      },
    };
  }

  root.Rulet.table = { create };
})(window);
