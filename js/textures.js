/*
 * Bütün dokular burada, çalışma anında çizilir: ahşap, çuha, teker bandı, fiş yüzleri.
 */
(function (root) {
  'use strict';
  const T = root.THREE;
  const rules = root.Rulet.rules;

  const INK = {
    ivory: '#efe0c0', red: '#8c0f17', black: '#0e0b0a', zero: '#0a5c3b',
    brass: '#d3a75a', felt: '#0e5a42',
  };
  const DISPLAY = 'Limelight, "Playfair Display", Georgia, serif';

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return [c, c.getContext('2d')];
  }

  function texture(c, opt) {
    const o = opt || {};
    const t = new T.CanvasTexture(c);
    t.colorSpace = o.data ? T.NoColorSpace : T.SRGBColorSpace;
    t.anisotropy = o.aniso === undefined ? 8 : o.aniso;
    if (o.repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
    return t;
  }

  /* Tekrarlanabilir rastgelelik: dokular her açılışta aynı çıksın. */
  function seeded(a) {
    return () => {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* Kenarları birleşen bir boyutlu yumuşak gürültü */
  function noise1(rand, n) {
    const v = Array.from({ length: n }, rand);
    return (x) => {
      x = ((x % 1) + 1) % 1 * n;
      const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
      return v[i % n] * (1 - s) + v[(i + 1) % n] * s;
    };
  }

  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  /* Damarları y ekseni boyunca uzanan ahşap */
  function wood(dark, light, seed, size) {
    const s = size || 512;
    const [c, g] = canvas(s, s);
    const img = g.createImageData(s, s), d = img.data;
    const r = seeded(seed);
    const broad = noise1(r, 7), mid = noise1(r, 31), fine = noise1(r, 190), wave = noise1(r, 5), wave2 = noise1(r, 9);
    const A = hex(dark), B = hex(light);
    for (let y = 0; y < s; y++) {
      const v = y / s, bend = (wave(v) - 0.5) * 0.05 + (wave2(v) - 0.5) * 0.018;
      for (let x = 0; x < s; x++) {
        const u = x / s + bend;
        let k = broad(u) * 0.46 + mid(u + bend * 0.5) * 0.34 + fine(u) * 0.2;
        k = Math.max(0, Math.min(1, (k - 0.22) * 1.65)) + (r() - 0.5) * 0.06;
        const q = mix(A, B, k), i = (y * s + x) * 4;
        d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2]; d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  /* Çuha: ince lifli, neredeyse düz bir yüzey */
  function felt() {
    const s = 512, [c, g] = canvas(s, s);
    const r = seeded(11);
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 15000; i++) {
      const x = r() * s, y = r() * s, a = r() * Math.PI, l = 3 + r() * 7, k = r() < 0.5 ? 255 : 150;
      g.strokeStyle = `rgba(${k},${k},${k},${0.05 + r() * 0.12})`;
      g.lineWidth = 0.7;
      for (const [ox, oy] of [[0, 0], [x > s - 10 ? -s : 0, y > s - 10 ? -s : 0]]) {
        g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke();
      }
    }
    return c;
  }

  /* Rotorun sayı bandı: soldan sağa tekerdeki sırayla 37 dilim, üst kenar dışa bakar. */
  function numberBand(width) {
    const h = Math.round(width / 37 * 1.17);
    const [c, g] = canvas(width, h);
    const w = width / 37;
    rules.WHEEL.forEach((n, i) => {
      const x = i * w, col = rules.colorOf(n);
      g.fillStyle = INK[col];
      g.fillRect(Math.floor(x), 0, Math.ceil(w) + 1, h);
      const sh = g.createLinearGradient(0, 0, 0, h);
      sh.addColorStop(0, 'rgba(255,255,255,.07)'); sh.addColorStop(1, 'rgba(0,0,0,.28)');
      g.fillStyle = sh; g.fillRect(Math.floor(x), 0, Math.ceil(w) + 1, h);
    });
    rules.WHEEL.forEach((n, i) => {
      const x = i * w;
      g.fillStyle = INK.brass;
      g.fillRect(x - w * 0.014, 0, w * 0.028, h);
      g.fillStyle = INK.ivory;
      g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = `${Math.round(h * 0.66)}px ${DISPLAY}`;
      g.save();
      g.translate(x + w / 2, h * 0.735);
      const m = g.measureText(n).width, fit = Math.min(1, w * 0.84 / m);
      g.scale(fit, 1);
      g.fillText(n, 0, 0);
      g.restore();
    });
    return c;
  }

  /*
   * Teker göbeği ve çanak için ışınlı kakma. Bandın üstü dış kenar.
   * rays adet uzun üçgen, aralarında kısa üçgenler.
   */
  function sunburst(o) {
    const [c, g] = canvas(o.w, o.h);
    const fill = (tile, scale) => {
      const p = g.createPattern(tile, 'repeat');
      p.setTransform(new DOMMatrix().scale(scale, o.h / tile.height));
      return p;
    };
    g.fillStyle = fill(o.base, 0.5); g.fillRect(0, 0, o.w, o.h);
    const s = o.w / o.rays;
    const tri = (cx, half, y0, y1) => {
      g.beginPath(); g.moveTo(cx - half, y0); g.lineTo(cx, y1); g.lineTo(cx + half, y0); g.closePath();
    };
    for (let i = 0; i <= o.rays; i++) {
      if (o.short) {
        tri((i + 0.5) * s, s * o.short[0], 0, o.h * o.short[1]);
        g.fillStyle = fill(o.mid, 0.4); g.fill();
        g.strokeStyle = o.line; g.lineWidth = o.lw * 0.7; g.stroke();
      }
    }
    for (let i = 0; i <= o.rays; i++) {
      tri(i * s, s * o.long[0], 0, o.h * o.long[1]);
      g.fillStyle = fill(o.light, 0.4); g.fill();
      g.strokeStyle = o.line; g.lineWidth = o.lw; g.stroke();
    }
    return c;
  }

  root.Rulet.tex = { INK, DISPLAY, canvas, texture, seeded, wood, felt, numberBand, sunburst, hex, mix };
})(window);
