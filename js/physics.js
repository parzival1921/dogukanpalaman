/*
 * Rulet topunun fiziği.
 *
 * Tekerin kesiti (yarıçap, yükseklik) iki kırık çizgiyle tanımlanır; top bu
 * yüzeylere, yuva bölmelerine ve çanaktaki pirinç saptırıcılara çarpan katı bir
 * küre olarak hesaplanır. Birimler metre ve saniye, yükseklik 0 = yuva tabanı.
 *
 * 37 yuva birbirinin aynısı olduğu için topun izlediği yol hangi yuvada hangi
 * sayının yazdığına bağlı değildir. Sayı önce rastgele seçilir (rules.js), top
 * serbestçe yuvarlanır, sonra rotor yalnızca başlangıç açısı kaydırılarak o
 * sayı topun düştüğü yuvaya getirilir. Yani top hiçbir an "çekilmez".
 */
(function (root) {
  'use strict';

  const TAU = Math.PI * 2;
  const POCKETS = 37;
  const STEP = TAU / POCKETS;
  const G = 9.81;
  const BALL = 0.0098;

  /* Kesitler hem fizik hem de 3B model tarafından kullanılır. */
  const ROTOR = [
    [0.000, 0.0600], [0.046, 0.0560], [0.160, 0.0190], [0.1665, 0.0150],
    [0.1690, 0.0025], [0.1715, 0.0000], [0.2095, 0.0000], [0.2125, 0.0025],
    [0.2145, 0.0125], [0.2620, 0.0215],
  ];
  const STATOR = (function () {
    const p = [[0.2655, 0.0225], [0.3400, 0.0590], [0.3480, 0.0632]];
    // Topun döndüğü kanal: eğimi 28 dereceden 90 dereceye çıkan yumuşak bir yay.
    const cx = 0.3560, cy = 0.0935, rad = 0.0262;
    for (let i = 0; i <= 10; i++) {
      const a = (-62 + (62 + 8) * (i / 10)) * Math.PI / 180;
      p.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
    }
    p.push([0.3760, 0.1075]);
    return p;
  })();

  const FRET = { r0: 0.1690, r1: 0.2130, h: 0.0108, half: 0.0009 };
  const DEFLECTOR = { count: 8, r: 0.3080, half: 0.0170, rad: 0.0058, lift: 0.0022 };

  function heightOn(profile, r) {
    for (let i = 1; i < profile.length; i++) {
      const a = profile[i - 1], b = profile[i];
      if (r >= a[0] && r <= b[0] && b[0] > a[0]) {
        return a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0]);
      }
    }
    return 0;
  }

  /* Tek numaralılar teğet, çift numaralılar ışınsal durur (gerçek tekerlerdeki gibi). */
  const DEFLECTORS = (function () {
    const list = [];
    const h = heightOn(STATOR, DEFLECTOR.r) + DEFLECTOR.lift;
    const slope = (heightOn(STATOR, DEFLECTOR.r + 0.01) - heightOn(STATOR, DEFLECTOR.r - 0.01)) / 0.02;
    for (let i = 0; i < DEFLECTOR.count; i++) {
      const a = i * TAU / DEFLECTOR.count;
      const radial = i % 2 === 0;
      const er = [Math.cos(a), Math.sin(a)], et = [-Math.sin(a), Math.cos(a)];
      const k = 1 / Math.hypot(1, slope);
      const axis = radial ? [er[0] * k, er[1] * k, slope * k] : [et[0], et[1], 0];
      list.push({ angle: a, radial, slope, x: er[0] * DEFLECTOR.r, y: er[1] * DEFLECTOR.r, h, axis });
    }
    return list;
  })();

  const DT = 1 / 2400;
  const RATE = 240;
  const EVERY = Math.round(1 / (DT * RATE));

  function flatten(profile, moving) {
    const out = [];
    for (let i = 1; i < profile.length; i++) {
      const [ax, ay] = profile[i - 1], [bx, by] = profile[i];
      const dx = bx - ax, dy = by - ay;
      out.push({ ax, ay, dx, dy, inv: 1 / (dx * dx + dy * dy), lo: Math.min(ax, bx) - BALL, hi: Math.max(ax, bx) + BALL, moving });
    }
    return out;
  }
  const SEGMENTS = flatten(ROTOR, true).concat(flatten(STATOR, false));

  /**
   * Tek bir atışı hesaplar. rand: () => [0,1)
   * Top artı yönde, rotor eksi yönde döner; ayna görüntüsü oynatırken alınır.
   */
  function simulate(rand) {
    const omega0 = -(2.35 + rand() * 0.5);
    const tau = 26 + rand() * 6;
    const startR = 0.3660, startA = rand() * TAU / 4;
    let px = startR * Math.cos(startA), py = startR * Math.sin(startA);
    let ph = heightOn(STATOR, startR) + BALL * 1.12;
    const speed = 4.05 + rand() * 0.75;
    let vx = -Math.sin(startA) * speed, vy = Math.cos(startA) * speed, vh = 0;
    // Yuvarlanarak başlasın: dış duvara değen top düşey eksende döner.
    let wx = 0, wy = 0, wh = -speed / BALL * 0.7;
    const drag = 0.052 + rand() * 0.016;
    const roll = 0.0165 + rand() * 0.006;

    const path = [];
    const hits = [];
    const last = {};
    let phi = 0, omega = omega0, t = 0, still = 0, dropAt = 0, contact = false;

    function touch(nx, ny, nh, depth, sx, sy, bounce, mu, kind) {
      px += nx * depth; py += ny * depth; ph += nh * depth;
      // Temas noktasının yüzeye göre hızı: v + w x (-BALL n) - yüzey
      let ux = vx - sx - BALL * (wy * nh - wh * ny);
      let uy = vy - sy - BALL * (wh * nx - wx * nh);
      let uh = vh - BALL * (wx * ny - wy * nx);
      const un = ux * nx + uy * ny + uh * nh;
      if (un >= 0) return;
      const e = un < -0.07 ? bounce : 0;
      const jn = -(1 + e) * un;
      vx += jn * nx; vy += jn * ny; vh += jn * nh;
      ux -= un * nx; uy -= un * ny; uh -= un * nh;
      const slip = Math.hypot(ux, uy, uh);
      if (slip > 1e-6) {
        const jt = Math.min(mu * jn, slip * 2 / 7);
        const dx = -ux / slip, dy = -uy / slip, dh = -uh / slip;
        vx += jt * dx; vy += jt * dy; vh += jt * dh;
        const k = -jt / (0.4 * BALL);
        wx += k * (ny * dh - nh * dy);
        wy += k * (nh * dx - nx * dh);
        wh += k * (nx * dy - ny * dx);
      }
      // Yuvarlanma direnci
      const rx = vx - sx, ry = vy - sy, rv = Math.hypot(rx, ry);
      if (rv > 1e-5) {
        const f = Math.min(1, roll * jn / rv);
        vx -= rx * f; vy -= ry * f;
      }
      contact = true;
      if (un < -0.11 && !(t - last[kind] < 0.022)) {
        hits.push({ t, kind, v: -un });
        last[kind] = t;
      }
    }

    const limit = 18 / DT;
    for (let i = 0; i < limit; i++) {
      if (i % EVERY === 0) path.push(px, py, ph, contact ? 1 : 0);
      contact = false;
      const v = Math.hypot(vx, vy, vh);
      const d = 1 - drag * v * DT;
      vx *= d; vy *= d; vh = vh * d - G * DT;
      px += vx * DT; py += vy * DT; ph += vh * DT;
      omega = omega0 * Math.exp(-t / tau);
      phi += omega * DT;
      t += DT;

      let r = Math.hypot(px, py);
      let ex = px / r, ey = py / r;

      for (let s = 0; s < SEGMENTS.length; s++) {
        const g = SEGMENTS[s];
        if (r < g.lo || r > g.hi) continue;
        let q = ((r - g.ax) * g.dx + (ph - g.ay) * g.dy) * g.inv;
        q = q < 0 ? 0 : q > 1 ? 1 : q;
        const cr = g.ax + g.dx * q, ch = g.ay + g.dy * q;
        const nr = r - cr, nh = ph - ch, dist = Math.hypot(nr, nh);
        if (dist >= BALL || dist === 0) continue;
        const a = nr / dist, b = nh / dist;
        if (g.moving) touch(ex * a, ey * a, b, BALL - dist, -omega * ey * cr, omega * ex * cr, 0.55, 0.09, 'rotor');
        else touch(ex * a, ey * a, b, BALL - dist, 0, 0, 0.36, 0.22, 'bowl');
        r = Math.hypot(px, py); ex = px / r; ey = py / r;
      }

      if (r < FRET.r1 + BALL + 0.002 && r > FRET.r0 - BALL - 0.002 && ph < FRET.h + BALL + 0.002) {
        const rel = Math.atan2(py, px) - phi;
        const k = Math.round(rel / STEP - 0.5);
        const off = rel - (k + 0.5) * STEP;
        const rho = r * Math.cos(off), tan = r * Math.sin(off);
        const cr = Math.min(FRET.r1, Math.max(FRET.r0, rho));
        const ch = Math.min(FRET.h, ph);
        const a = rho - cr, c = ph - ch, dist = Math.hypot(a, tan, c);
        const reach = BALL + FRET.half;
        if (dist < reach && dist > 0) {
          const ang = (k + 0.5) * STEP + phi, ca = Math.cos(ang), sa = Math.sin(ang);
          const na = a / dist, nt = tan / dist, nh = c / dist;
          touch(ca * na - sa * nt, sa * na + ca * nt, nh, reach - dist, -omega * sa * cr, omega * ca * cr, 0.80, 0.07, 'fret');
          r = Math.hypot(px, py);
        }
      }

      if (r > DEFLECTOR.r - 0.035 && r < DEFLECTOR.r + 0.035) {
        const k = Math.round(Math.atan2(py, px) / (TAU / DEFLECTOR.count));
        const D = DEFLECTORS[(k % DEFLECTOR.count + DEFLECTOR.count) % DEFLECTOR.count];
        const dx = px - D.x, dy = py - D.y, dh = ph - D.h;
        let q = dx * D.axis[0] + dy * D.axis[1] + dh * D.axis[2];
        q = Math.max(-DEFLECTOR.half, Math.min(DEFLECTOR.half, q));
        const nx = dx - D.axis[0] * q, ny = dy - D.axis[1] * q, nh = dh - D.axis[2] * q;
        const dist = Math.hypot(nx, ny, nh), reach = BALL + DEFLECTOR.rad;
        if (dist < reach && dist > 0) touch(nx / dist, ny / dist, nh / dist, reach - dist, 0, 0, 0.65, 0.12, 'deflector');
      }

      if (!dropAt && r < 0.345) dropAt = t;

      if (ph < BALL + 0.0015 && r > 0.17 && r < 0.2135) {
        const wr = Math.hypot(vx + omega * py, vy - omega * px);
        still = wr < 0.03 && Math.abs(vh) < 0.05 ? still + DT : 0;
        if (still > 0.22) break;
      } else still = 0;
      if (r > 0.42 || ph < -0.02 || ph > 0.4) return null;
    }
    if (still <= 0.22) return null;

    const rel = Math.atan2(py, px) - phi;
    const pocket = ((Math.round(rel / STEP) % POCKETS) + POCKETS) % POCKETS;
    const inPocket = rel - Math.round(rel / STEP) * STEP;
    return {
      duration: t,
      dropAt,
      path: Float32Array.from(path),
      count: path.length / 4,
      hits,
      pocket,
      rest: { r: Math.hypot(px, py), off: inPocket, h: ph },
      omega0,
      tau,
      phi: (s) => omega0 * tau * (1 - Math.exp(-s / tau)),
      omega: (s) => omega0 * Math.exp(-s / tau),
    };
  }

  /* İzlemesi keyifli bir atış bulana kadar dener: ne çok kısa, ne çok uzun. */
  function launch(rand) {
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < 30; i++) {
      const s = simulate(rand);
      if (!s) continue;
      const frets = s.hits.filter((h) => h.kind === 'fret').length;
      const tumble = s.duration - s.dropAt;
      if (s.duration < 10.5 && frets >= 5 && tumble > 1.9 && tumble < 5) return s;
      const score = Math.min(frets, 5) + Math.min(tumble, 2) * 2;
      if (score > bestScore) { best = s; bestScore = score; }
    }
    return best;
  }

  const api = { TAU, POCKETS, STEP, BALL, ROTOR, STATOR, FRET, DEFLECTOR, DEFLECTORS, RATE, heightOn, simulate, launch };
  root.Rulet = root.Rulet || {};
  root.Rulet.physics = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
