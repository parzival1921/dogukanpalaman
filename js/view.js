/*
 * Sahnenin tamamı: masa, teker ve fişler tek bir 3B dünyada durur. Ekrandaki
 * dikdörtgenler (HTML yerleşimi) dünyaya geri izdüşürülür; teker ve oyuncu
 * fişleri her ekran boyunda tam o noktaya oturur.
 */
(function (root) {
  'use strict';
  const T = root.THREE;
  const R = root.Rulet;
  const { physics: P, rules } = R;

  const SINK = 0.060;           // tekerin masaya gömülme payı (metre)
  const IDLE = 0.2;             // boştaki dönüş hızı (rad/sn)
  const SPINUP = 1.35;          // rotorun hızlanma süresi
  const THROW = 0.3;            // topun elden çıkış süresi
  const ease = {
    io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    out: (t) => 1 - Math.pow(1 - t, 3),
    in: (t) => t * t,
    line: (t) => t,
  };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const wrap = (a) => ((a % P.TAU) + P.TAU) % P.TAU;

  /* Kamera duruşu: hedefe D uzaklıkta, ufuktan e derece yukarıda; ox/oy görüntü kayması */
  function pose(target, e, az, fov, D, ox, oy) {
    const er = e * Math.PI / 180, ar = az * Math.PI / 180;
    const back = new T.Vector3(Math.sin(ar) * Math.cos(er), Math.sin(er), Math.cos(ar) * Math.cos(er));
    return { p: target.clone().addScaledVector(back, D), t: target.clone(), fov, ox: ox || 0, oy: oy || 0 };
  }
  function frame(ps) {
    const f = ps.t.clone().sub(ps.p).normalize();
    const r = new T.Vector3().crossVectors(f, T.Object3D.DEFAULT_UP).normalize();
    return { f, r, u: new T.Vector3().crossVectors(r, f) };
  }

  function create(canvas, sound) {
    const st = R.stage.create(canvas);
    const wheel = R.wheel.create(st.maxTexture);
    const table = R.table.create(st.maxTexture);
    const chips = R.chips.create(st.scene);
    st.scene.add(wheel.group, table.group);

    const feltMat = new T.MeshStandardMaterial({ color: '#0b4a37', map: R.tex.texture(R.tex.felt(), { repeat: [0.34, 0.34] }), roughness: 0.96, envMapIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 });
    const pool = { value: new T.Vector4(0, 0, 4, 14) };
    feltMat.onBeforeCompile = (s) => {
      s.uniforms.pool = pool;
      s.vertexShader = 'varying vec2 vGround;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;');
      s.fragmentShader = 'uniform vec4 pool;\nvarying vec2 vGround;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nfloat far = smoothstep(pool.z, pool.w, length((vGround - pool.xy) * vec2(0.78, 1.0)));\ndiffuseColor.rgb *= mix(vec3(1.5, 1.34, 1.12), vec3(0.4, 0.5, 0.56), far);');
    };
    const cloth = new T.Mesh(new T.BufferGeometry(), feltMat);
    cloth.receiveShadow = true;
    st.scene.add(cloth);

    const size = { w: 1, h: 1 };
    const poses = {};
    let L = null, now = pose(new T.Vector3(), 60, 0, 24, 20), move = null, mode = 'title', close = 0, closeTo = 0;
    let time = 0, acc = 0, hold = 0;
    const tweens = new Set();
    let phi = 0, omega = -IDLE, turnDir = 1, grabbed = null;
    let rest = null, shot = null;
    const center = new T.Vector3();

    /* ---- izdüşüm ---- */
    const focal = (ps) => size.h / 2 / Math.tan(ps.fov * Math.PI / 360);
    function project(ps, v) {
      const b = frame(ps), d = v.clone().sub(ps.p), z = d.dot(b.f), f = focal(ps);
      return { x: size.w / 2 + ps.ox + f * d.dot(b.r) / z, y: size.h / 2 + ps.oy - f * d.dot(b.u) / z, z, ppu: f / z };
    }
    function onPlane(ps, x, y, h) {
      const b = frame(ps), f = focal(ps);
      const d = b.f.clone().addScaledVector(b.r, (x - size.w / 2 - ps.ox) / f).addScaledVector(b.u, -(y - size.h / 2 - ps.oy) / f);
      return ps.p.clone().addScaledVector(d, (h - ps.p.y) / d.y);
    }
    /* Noktaların görüntüsünü verilen dikdörtgene sığdıran duruş */
    function fit(points, target, e, az, fov, rect, grow) {
      let D = 30;
      const box = (ps) => {
        const q = points.map((v) => project(ps, v)), xs = q.map((a) => a.x), ys = q.map((a) => a.y);
        return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      };
      let ps, b;
      for (let i = 0; i < 14; i++) {
        ps = pose(target, e, az, fov, D);
        b = box(ps);
        D *= Math.max((b.x1 - b.x0) / rect.w, (b.y1 - b.y0) / rect.h) / (grow || 1);
      }
      ps = pose(target, e, az, fov, D);
      b = box(ps);
      ps.ox = rect.x + rect.w / 2 - (b.x0 + b.x1) / 2;
      ps.oy = rect.y + rect.h / 2 - (b.y0 + b.y1) / 2;
      return { pose: ps, box: b };
    }

    /*
     * o: { w, h, dpr, vertical, table: dikdörtgen, wheel: {x, y, r}, spin: dikdörtgen, title: {rect, e, az, grow, table, pile, piles} }
     */
    function layout(o) {
      L = o;
      size.w = o.w; size.h = o.h;
      st.renderer.setPixelRatio(o.dpr);
      st.renderer.setSize(o.w, o.h, false);

      // Masa: satır yüksekliği, dikdörtgeni dolduracak kadar
      let rh = 1.1;
      const dims = () => ({ zw: 0.92, cw: 1, kw: 0.86, rh, dh: clamp(rh * 0.74, 0.62, 0.98), eh: clamp(rh * 0.74, 0.62, 0.98) });
      const corners = (d) => {
        const w = d.zw + 12 + d.kw + 0.2, h = 3 * d.rh + d.dh + d.eh + 0.2;
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => (o.vertical ? new T.Vector3(-b * h / 2, 0, a * w / 2) : new T.Vector3(a * w / 2, 0, b * h / 2)));
      };
      let f;
      for (let i = 0; i < 6; i++) {
        f = fit(corners(dims()), new T.Vector3(), 76, 0, 20, o.table);
        const bw = f.box.x1 - f.box.x0, bh = f.box.y1 - f.box.y0;
        const slack = o.vertical ? (o.table.w / bw) / (o.table.h / bh) : (o.table.h / bh) / (o.table.w / bw);
        rh = clamp(rh * slack, 0.78, o.vertical ? 1.75 : 1.32);
      }
      f = fit(corners(dims()), new T.Vector3(), 76, 0, 20, o.table);
      poses.bet = f.pose;
      table.layout({ dim: dims(), vertical: o.vertical });

      // Teker: istenen çembere oturacak yer ve ölçek
      let S = 8;
      for (let i = 0; i < 4; i++) {
        const lift = (wheel.height - SINK) * S;
        center.copy(onPlane(poses.bet, o.wheel.x, o.wheel.y, lift));
        S = o.wheel.r / project(poses.bet, center).ppu / wheel.radius;
      }
      wheel.group.scale.setScalar(S);
      wheel.group.position.set(center.x, -SINK * S, center.z);
      center.y = 0;
      const rim = Array.from({ length: 28 }, (_, i) => {
        const a = i / 28 * P.TAU;
        return new T.Vector3(center.x + Math.cos(a) * wheel.radius * S, (wheel.height - SINK) * S, center.z + Math.sin(a) * wheel.radius * S);
      });
      poses.spin = fit(rim, center, 56, 0, 30, o.spin).pose;
      poses.title = fit(rim, center, o.title.e, o.title.az, 34, o.title.rect, o.title.grow).pose;

      // Çuha: tekerin oturduğu yer delik
      const E = 70, s = new T.Shape();
      s.moveTo(-E, -E); s.lineTo(E, -E); s.lineTo(E, E); s.lineTo(-E, E); s.closePath();
      const hole = new T.Path();
      hole.absarc(center.x, -center.z, wheel.radius * S * 0.985, 0, P.TAU, true);
      s.holes.push(hole);
      cloth.geometry.dispose();
      cloth.geometry = new T.ShapeGeometry(s, 90);
      cloth.geometry.rotateX(-Math.PI / 2);

      if (!move) now = clone(poses[mode === 'spin' ? 'spin' : mode]);
      lights();
      placeTrays();
      restack();
      hold = 0;
    }
    const clone = (a) => ({ p: a.p.clone(), t: a.t.clone(), fov: a.fov, ox: a.ox, oy: a.oy });

    function lights() {
      const S = wheel.group.scale.x;
      if (mode === 'bet') {
        // Ekranda görünen bütün alan gölge bölgesinin içinde kalsın
        const q = [[0, 0], [size.w, 0], [size.w, size.h], [0, size.h]].map(([x, y]) => onPlane(poses.bet, x, y, 0));
        const x0 = Math.min(...q.map((v) => v.x)), x1 = Math.max(...q.map((v) => v.x)), z0 = Math.min(...q.map((v) => v.z)), z1 = Math.max(...q.map((v) => v.z));
        st.focus(new T.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), (x1 - x0) / 2 + 0.8, (z1 - z0) / 2 + 1.6);
        st.light(new T.Vector3(center.x * 0.3, 0, center.z * 0.32), 17, 0.62);
        pool.value.set((x0 + x1) / 2, (z0 + z1) / 2 - (z1 - z0) * 0.1, 0, Math.hypot((x1 - x0) * 0.39, (z1 - z0) / 2) * 1.12);
      } else {
        const r = wheel.radius * S, box = new T.Box3().setFromCenterAndSize(center, new T.Vector3(r * 3, 0, r * 3.2));
        if (mode === 'title' && L.title.piles) {
          L.title.pile.forEach((q) => {
            const w = onPlane(poses.title, q.x, q.y, 0);
            box.expandByPoint(w).expandByPoint(w.addScalar(-1.6)).expandByPoint(w.addScalar(3.2));
          });
        }
        const mid = box.getCenter(new T.Vector3()).setY(0), half = box.getSize(new T.Vector3()).multiplyScalar(0.5);
        st.focus(mid, half.x, half.z);
        st.light(center, 15, mode === 'title' ? 0.8 : 0.5);
        pool.value.set(center.x, center.z, r * 0.7, r * 3.1);
      }
    }

    /* ---- canlandırma ---- */
    function tween(dur, fn, o) {
      const t = { t: -((o && o.delay) || 0), dur, fn, e: ease[(o && o.ease) || 'out'], done: o && o.done };
      tweens.add(t);
      if (t.t >= 0) fn(t.e(0));
      return t;
    }
    const later = (delay, done) => tween(0.0001, () => {}, { delay, done });

    function go(next, dur) {
      const same = mode === next, title = mode === 'title' || next === 'title';
      mode = next;
      table.show(next !== 'title' || L.title.table, !dur);
      if (next !== 'spin') closeTo = 0;
      const to = poses[next];
      if (!dur) { now = clone(to); move = null; lights(); placeTrays(); return; }
      if (same && !move) return;
      if (title) dealTrays(dur * 0.8);
      const from = clone(now);
      if (move) tweens.delete(move);
      const mid = { lit: false };
      move = tween(dur, (k) => {
        const g = poses[next];
        now.p.lerpVectors(from.p, g.p, k); now.t.lerpVectors(from.t, g.t, k);
        now.fov = from.fov + (g.fov - from.fov) * k;
        now.ox = from.ox + (g.ox - from.ox) * k; now.oy = from.oy + (g.oy - from.oy) * k;
        if (!mid.lit && k > 0.5) { mid.lit = true; lights(); }
      }, { ease: 'io', done: () => { move = null; now = clone(poses[next]); } });
    }

    /* ---- fişler ---- */
    const trays = [[], []];
    let active = { p: 0, i: 1 };
    const halo = new T.Mesh(new T.RingGeometry(R.chips.RADIUS * 1.07, R.chips.RADIUS * 1.18, 56).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#f7ecd2', toneMapped: false }));
    halo.visible = false;
    st.scene.add(halo);
    function ringSelected() {
      const c = trays[active.p][active.i];
      halo.visible = mode === 'bet' && !!c && c.actor.visible;
      if (!halo.visible) return;
      halo.position.copy(c.actor.pos); halo.position.y += R.chips.HEIGHT * c.actor.scale * c.actor.count;
      halo.scale.setScalar(c.actor.scale);
    }
    const stacks = new Map();
    const trayPos = (p, i) => {
      const a = L.trays[p][i], y = 0;
      const w = onPlane(poses.bet, a.x, a.y, y), k = project(poses.bet, w).ppu;
      return { pos: w, scale: a.r / k / R.chips.RADIUS };
    };
    const PILE = [4, 7, 5, 6, 3];
    function placeTrays() {
      [0, 1].forEach((p) => {
        L.trays[p].forEach((a, i) => {
          let c = trays[p][i];
          if (!c) { c = trays[p][i] = { actor: chips.spawn(p, R.game.CHIPS[i], 3), lift: 0, on: true, n: 3 }; }
          let t = trayPos(p, i);
          if (mode === 'title') {
            const q = L.title.pile[p], w = onPlane(poses.title, q.x, q.y, 0), size = q.d / project(poses.title, w).ppu;
            const d = [[-0.5, 0], [0.54, -0.12], [0.06, 0.88], [-1, 0.9], [1.1, 0.76]][i], k = size * 1.03;
            const b = frame(poses.title), away = new T.Vector3(b.f.x, 0, b.f.z).normalize();
            w.addScaledVector(b.r, d[0] * k).addScaledVector(away, -d[1] * k);
            t = { pos: w, scale: size / 2 / R.chips.RADIUS };
          }
          c.actor.scale = t.scale; c.actor.pos.copy(t.pos);
          c.actor.count = mode === 'title' ? PILE[(i + p * 2) % 5] : c.n;
          c.actor.visible = inTray(p, i);
          c.actor.touch();
        });
      });
    }
    const inTray = (p, i) => (mode === 'title' ? L.title.piles : !L.trays[p][i].hidden && trays[p][i].on);
    /* Açılıştaki küme oyuncuların önüne dağılır (ya da geri toplanır). Telefonla oynanırken ekrandan çıkar. */
    function dealTrays(dur) {
      const from = trays.map((row) => row.map((c) => ({ pos: c.actor.pos.clone(), s: c.actor.scale, seen: c.actor.visible })));
      placeTrays();
      const to = trays.map((row) => row.map((c) => ({ pos: c.actor.pos.clone(), s: c.actor.scale })));
      trays.forEach((row, p) => row.forEach((c, i) => {
        const a = from[p][i], b = to[p][i];
        c.actor.visible = a.seen;
        tween(dur, (k) => {
          c.actor.visible = a.seen || inTray(p, i);
          c.actor.pos.lerpVectors(a.pos, b.pos, k);
          c.actor.pos.y += Math.sin(k * Math.PI) * 0.5;
          c.actor.scale = a.s + (b.s - a.s) * k;
          c.actor.touch();
        }, { ease: 'io', delay: i * 0.06, done: () => { c.actor.visible = inTray(p, i); c.actor.touch(); } });
      }));
    }
    function setTray(p, balance) {
      trays[p].forEach((c, i) => {
        const v = R.game.CHIPS[i];
        c.on = balance >= v;
        c.n = balance >= v * 3 ? 3 : balance >= v * 2 ? 2 : 1;
        c.actor.visible = inTray(p, i);
        c.actor.set(v, c.n);
      });
    }

    const key = (id, p) => id + '/' + p;
    /* Masada olması gereken tutarlar. Fiş havadayken bahis geri alınabilir; inen fiş bunu aşamaz. */
    const goal = new Map();
    function aim(id, p, change) {
      const v = Math.max(0, (goal.get(key(id, p)) || 0) + change);
      if (v) goal.set(key(id, p), v); else goal.delete(key(id, p));
      return v;
    }
    function spotPos(id, p, both) {
      const s = rules.SPOTS.get(id), w = table.world(s.u, s.v);
      if (both) { const k = p ? 1 : -1; w.x += 0.19 * k; w.z += 0.178 * k; }
      return w;
    }
    /* Masadaki yığın; gösterilen tutar varan fişlerle büyür */
    function stack(id, p) {
      const k = key(id, p);
      let s = stacks.get(k);
      if (!s) {
        s = { id, p, value: 0, actor: chips.spawn(p, 0, 1), k: 0 };
        s.actor.visible = false;
        s.actor.pos.copy(spotPos(id, p, false));
        stacks.set(k, s);
      }
      return s;
    }
    const count = (v) => clamp(R.game.breakdown(v).length, 1, 9);
    function refresh(s) {
      const other = stacks.get(key(s.id, 1 - s.p));
      const both = !!(other && other.value > 0 && s.value > 0);
      [s, other].forEach((q) => {
        if (!q || q.value <= 0) return;
        const to = spotPos(q.id, q.p, both), from = q.actor.pos.clone();
        q.actor.visible = true;
        if (from.distanceTo(to) > 0.001) {
          if (q.fresh) q.actor.pos.copy(to);
          else tween(0.18, (k) => { q.actor.pos.lerpVectors(from, to, k); q.actor.touch(); });
        }
        q.fresh = false;
      });
      if (s.value > 0) s.actor.set(s.value, count(s.value));
      else { s.actor.remove(); stacks.delete(key(s.id, s.p)); }
    }
    function restack() {
      for (const s of stacks.values()) {
        const other = stacks.get(key(s.id, 1 - s.p));
        s.actor.pos.copy(spotPos(s.id, s.p, !!(other && other.value > 0)));
        s.actor.touch();
      }
      if (dolly.visible) dolly.position.copy(table.world(...dollyAt));
    }
    function add(id, p, amount) {
      const most = goal.get(key(id, p));
      if (!most) return;
      const s = stack(id, p);
      s.fresh = s.value === 0;
      s.value = Math.min(most, s.value + amount);
      refresh(s);
    }
    const height = (id, p) => { const s = stacks.get(key(id, p)); return s && s.value > 0 ? count(s.value) * chips.HEIGHT : 0; };

    /* Fişi bir yerden bir yere uçurur */
    function fly(p, value, n, from, to, o) {
      const a = chips.spawn(p, value, n);
      const s0 = o.s0 === undefined ? 1 : o.s0, s1 = o.s1 === undefined ? 1 : o.s1, arc = o.arc === undefined ? 1.1 : o.arc;
      a.pos.copy(from); a.scale = s0; a.visible = !o.delay;
      tween(o.dur || 0.34, (k) => {
        a.visible = true;
        a.pos.lerpVectors(from, to, k);
        a.pos.y += Math.sin(k * Math.PI) * arc;
        a.scale = s0 + (s1 - s0) * k;
        a.touch();
      }, { delay: o.delay, ease: o.ease || 'io', done: () => { a.remove(); if (o.done) o.done(); } });
    }

    function place(p, id, amount, o) {
      o = o || {};
      const s = rules.SPOTS.get(id), to = table.world(s.u, s.v);
      to.y = height(id, p);
      const idx = Math.max(0, R.game.CHIPS.indexOf(amount));
      const home = trayPos(p, idx);
      const from = o.from || home.pos;
      aim(id, p, amount);
      fly(p, amount, count(amount), from, to, {
        s0: o.from ? 1 : home.scale, arc: o.from ? 0.02 : 1.3, dur: o.from ? 0.12 : 0.36, delay: o.delay, ease: o.from ? 'in' : 'io',
        done: () => { add(id, p, amount); sound.chip(p); },
      });
    }
    function take(p, moves) {
      moves.forEach(([id, amount], i) => {
        const s = stacks.get(key(id, p)), left = aim(id, p, -amount);
        const idx = R.game.CHIPS.reduce((b, c, j) => (c <= amount ? j : b), 0), home = trayPos(p, idx);
        const from = s ? s.actor.pos.clone() : spotPos(id, p, false);
        if (s) { s.value = Math.min(s.value, left); refresh(s); }
        fly(p, amount, count(amount), from, home.pos, { s1: home.scale, delay: Math.min(0.3, i * 0.035), done: () => sound.chip(p, 0.5) });
      });
    }
    /* Durumla birebir eşitler (yükleme, tur sonu) */
    function sync(bets) {
      for (const s of [...stacks.values()]) { s.actor.remove(); stacks.delete(key(s.id, s.p)); }
      goal.clear();
      for (const id of Object.keys(bets)) bets[id].forEach((v, p) => { if (v > 0) { aim(id, p, v); add(id, p, v); } });
      chips.trim();
    }

    /* Tur sonu: kaybedenler krupiyeye, kazananlara ödeme, sonra oyuncuya */
    function payout(r, done, paid) {
      const dealer = (x) => new T.Vector3(clamp(x * 0.5, -5, 5), 0, table.vertical ? -table.dim.W / 2 - 3 : -table.dim.H / 2 - 3);
      let t = 0.15;
      r.losses.forEach((l, i) => {
        const s = stacks.get(key(l.id, l.p));
        if (!s) return;
        const from = s.actor.pos.clone(), n = count(s.value), v = s.value;
        const d = t + Math.min(0.5, i * 0.03);
        later(d, () => { s.value = 0; refresh(s); });
        fly(l.p, v, n, from, dealer(from.x), { arc: 0, dur: 0.55, delay: d, ease: 'in' });
      });
      if (r.losses.length) { later(t + 0.1, () => sound.sweep(r.losses.length)); t += 0.65; }
      r.wins.forEach((w, i) => {
        const s = stacks.get(key(w.id, w.p));
        if (!s) return;
        const base = s.actor.pos.clone(), prize = w.back - w.amount, d = t + Math.min(0.7, i * 0.14);
        const side = base.clone(); side.x += (w.p ? 1 : -1) * 0.46;
        const idx = R.game.CHIPS.reduce((b, c, j) => (c <= prize ? j : b), 0), home = trayPos(w.p, idx);
        fly(w.p, prize, count(prize), dealer(base.x), side, {
          arc: 0.5, dur: 0.5, delay: d, done: () => {
            sound.chip(w.p);
            const wait = chips.spawn(w.p, prize, count(prize));
            wait.pos.copy(side); wait.touch();
            later(0.75, () => {
              wait.remove();
              s.value = 0; refresh(s);
              fly(w.p, prize, count(prize), side, home.pos, { s1: home.scale, dur: 0.5, done: () => { sound.chip(w.p); paid(w.p); } });
              fly(w.p, w.amount, count(w.amount), base, home.pos, { s1: home.scale, dur: 0.46, delay: 0.06, done: () => sound.chip(w.p, 0.6) });
            });
          },
        });
      });
      if (r.wins.length) t += 1.9 + Math.min(0.7, r.wins.length * 0.14);
      later(t + 0.1, done);
    }

    /* Kazanan sayının üstüne konan pirinç işaret */
    const gold = new T.MeshStandardMaterial({ color: '#f0bd62', metalness: 1, roughness: 0.2 });
    const dolly = new T.Group();
    const band = new T.Mesh(R.wheel.turn([[0.400, 0], [0.404, 0.10], [0.420, 0.125], [0.440, 0.125], [0.456, 0.10], [0.462, 0]], 72, true), gold);
    const beads = new T.InstancedMesh(new T.SphereGeometry(0.036, 14, 10), gold, 16);
    for (let i = 0; i < 16; i++) beads.setMatrixAt(i, new T.Matrix4().makeTranslation(Math.cos(i * Math.PI / 8) * 0.43, 0.145, Math.sin(i * Math.PI / 8) * 0.43));
    band.castShadow = beads.castShadow = true;
    beads.frustumCulled = false;
    dolly.add(band, beads);
    dolly.visible = false;
    st.scene.add(dolly);
    let dollyAt = [0, 0], marked = null;
    function mark(number) {
      marked = number;
      if (number === null) { if (dolly.visible) tween(0.25, (k) => { dolly.scale.setScalar(1 - k); }, { done: () => { dolly.visible = false; } }); return; }
      const s = rules.SPOTS.get('n' + number);
      dollyAt = [s.u, s.v];
      const to = table.world(s.u, s.v);
      dolly.visible = true; dolly.scale.setScalar(1);
      tween(0.34, (k) => { dolly.position.set(to.x, (1 - k) * 2.4, to.z); }, { ease: 'in', done: () => sound.dolly() });
    }

    /* ---- atış ---- */
    let ready = null, readyAsked = false;
    const rand = Math.random;
    function prepare() {
      if (ready || readyAsked) return;
      readyAsked = true;
      setTimeout(() => { readyAsked = false; if (!ready) ready = P.launch(rand); }, 60);
    }
    /* number'a düşecek atışı başlatır; dir topun yönü (+1 saat yönünün tersi) */
    function spin(number, dir, on) {
      const sim = ready || P.launch(rand);
      ready = null;
      const i = rules.WHEEL.indexOf(number), s = dir;
      const w1 = s * sim.omega0, sign = Math.sign(w1);
      const natural = Math.abs((omega * sign + Math.abs(w1)) / 2 * SPINUP);
      const base = (s * sim.pocket + i) * P.STEP, quarter = Math.PI / 2;
      // Rotor, atış anında gereken açıya hızlanırken varır; çeyrek dönüş simetrisi payı küçültür.
      let best = null;
      for (let m = 0; m < 4; m++) {
        const need = wrap((base + m * quarter - phi) * sign);
        const lap = Math.max(0, Math.round((natural - need) / P.TAU));
        const d = need + lap * P.TAU;
        if (!best || Math.abs(d - natural) < Math.abs(best.d - natural)) best = { d, m };
      }
      const start = { phi, omega }, end = phi + best.d * sign, spinSkew = best.m * quarter;
      const p0 = [sim.path[0], sim.path[1] * s], a0 = Math.atan2(p0[1], p0[0]) + spinSkew, r0 = Math.hypot(...p0);
      const v0 = 4.4, lead = v0 * THROW / 2 / r0 * s;
      const from = wheel.ball.position.clone(), wasVisible = wheel.ball.visible;
      shot = { sim, number, s, start, end, w1, t: 0, a0, r0, h0: sim.path[2], lead, skew: spinSkew, from, wasVisible, on, hit: 0, speed: 1, launched: false, landed: false };
      wheel.ball.visible = true;
      rest = null;
    }

    function stepShot(dt) {
      const q = shot, sim = q.sim;
      q.t += dt * q.speed;
      if (q.t < SPINUP) {
        // Hermite: başlangıç ve bitişte açı ile hız sürekli
        const k = q.t / SPINUP, k2 = k * k, k3 = k2 * k;
        phi = (2 * k3 - 3 * k2 + 1) * q.start.phi + (k3 - 2 * k2 + k) * SPINUP * q.start.omega + (-2 * k3 + 3 * k2) * q.end + (k3 - k2) * SPINUP * q.w1;
        const hand = q.a0 - q.lead;
        const lift = clamp(q.t / 0.75, 0, 1), e = ease.io(lift);
        if (q.t < SPINUP - THROW) {
          const S = 1, fx = q.from.x, fy = -q.from.z, fh = q.from.y;
          const tx = q.r0 * Math.cos(hand), ty = q.r0 * Math.sin(hand);
          wheel.setBall(fx + (tx - fx) * e, fy + (ty - fy) * e, fh + (q.h0 - fh) * e + Math.sin(e * Math.PI) * 0.09 * S);
        } else {
          const u = (q.t - SPINUP + THROW) / THROW, a = hand + q.lead * u * u;
          wheel.setBall(q.r0 * Math.cos(a), q.r0 * Math.sin(a), q.h0);
          if (!q.launched) { q.launched = true; sound.roll(1); }
          sound.rolling(u * 4.4 / q.r0, Math.cos(a), 1);
        }
        return;
      }
      const t = q.t - SPINUP;
      if (t < sim.duration) {
        phi = q.end + q.s * sim.phi(t);
        omega = q.s * sim.omega(t);
        const x = t * P.RATE, i = Math.min(sim.count - 2, Math.floor(x)), f = Math.min(1, x - i), a = i * 4, d = sim.path;
        const px = d[a] + (d[a + 4] - d[a]) * f, py = (d[a + 1] + (d[a + 5] - d[a + 1]) * f) * q.s, ph = d[a + 2] + (d[a + 6] - d[a + 2]) * f;
        const c = Math.cos(q.skew), n = Math.sin(q.skew);
        const wx = px * c - py * n, wy = px * n + py * c;
        wheel.setBall(wx, wy, ph);
        const v = Math.hypot(d[a + 4] - d[a], d[a + 5] - d[a + 1]) * P.RATE, r = Math.hypot(px, py);
        sound.rolling(v / Math.max(0.2, r), wx / 0.37, d[a + 3] && t < sim.dropAt + 0.8 ? 1 : 0);
        while (q.hit < sim.hits.length && sim.hits[q.hit].t <= t) {
          const h = sim.hits[q.hit++];
          sound.hit(h.kind, h.v, wx / 0.37);
        }
        if (!q.dropped && t > sim.dropAt) { q.dropped = true; closeTo = 0.55; if (q.on.drop) q.on.drop(); }
        return;
      }
      if (!q.landed) {
        q.landed = true;
        sound.roll(0);
        rest = { number: q.number, r: sim.rest.r, off: sim.rest.off * q.s, h: sim.rest.h };
        turnDir = Math.sign(q.w1);
        closeTo = 1;
        const cb = q.on.land;
        shot = null;
        cb();
      }
    }
    const hurry = () => { if (shot) { shot.speed = 6; sound.roll(0); } };

    /* ---- parmakla çevirme ---- */
    function wheelAt(x, y) {
      const S = wheel.group.scale.x, w = onPlane(now, x, y, (0.03 - SINK) * S);
      const dx = (w.x - center.x) / S, dy = -(w.z - center.z) / S;
      return { r: Math.hypot(dx, dy), a: Math.atan2(dy, dx) };
    }
    function grab(x, y) {
      if (shot) return false;
      const w = wheelAt(x, y);
      if (w.r > wheel.radius || w.r < 0.03) return false;
      grabbed = { a: w.a, w: 0, moved: 0, last: time };
      return true;
    }
    function drag(x, y) {
      if (!grabbed) return;
      const w = wheelAt(x, y);
      let d = w.a - grabbed.a;
      d -= Math.round(d / P.TAU) * P.TAU;
      const dt = Math.max(0.004, time - grabbed.last);
      grabbed.a = w.a; grabbed.last = time; grabbed.moved += Math.abs(d);
      grabbed.w = grabbed.w * 0.6 + clamp(d / dt, -14, 14) * 0.4;
      phi += d;
    }
    /* Bırakınca hız yeterliyse yönünü döner (rotorun yönü), değilse 0 */
    function release() {
      if (!grabbed) return 0;
      const g = grabbed; grabbed = null;
      const fresh = time - g.last < 0.09;
      omega = fresh ? g.w : 0;
      if (Math.abs(omega) > 0.05) turnDir = Math.sign(omega);
      return fresh && Math.abs(omega) > 1.7 && g.moved > 0.12 ? Math.sign(omega) : 0;
    }

    /* ---- kare ---- */
    const ballWorld = new T.Vector3(), look = new T.Vector3(), shift = new T.Vector3(), eye = new T.Vector3();
    function update(dt) {
      time += dt;
      let busy = tweens.size > 0 || !!shot || !!grabbed || Math.abs(omega) > IDLE * 2.5;
      for (const t of [...tweens]) {
        t.t += dt;
        if (t.t < 0) continue;
        const k = Math.min(1, t.t / t.dur);
        t.fn(t.e(k));
        if (k >= 1) { tweens.delete(t); if (t.done) t.done(); }
      }
      if (shot) stepShot(dt);
      else if (!grabbed) {
        omega += (turnDir * IDLE - omega) * Math.min(1, dt / 1.5);
        phi += omega * dt;
      }
      wheel.setRotor(phi);
      if (rest && !shot) wheel.restBall(rest.number, phi, rest);
      if (table.update(dt)) busy = true;
      ringSelected();
      if (chips.update()) busy = true;
      close += (closeTo - close) * Math.min(1, dt * (closeTo > close ? 1.5 : 4));
      if (Math.abs(closeTo - close) > 0.01) busy = true;
      return busy;
    }
    function render() {
      const c = st.camera;
      eye.copy(now.p); look.copy(now.t);
      if (close > 0.002) {
        wheel.group.localToWorld(ballWorld.copy(wheel.ball.position));
        shift.copy(ballWorld).sub(center).multiplyScalar(0.5 * close * close);
        const e = 0.42 * close;
        look.add(shift);
        eye.add(shift).lerp(look, e);
      }
      c.position.copy(eye);
      c.up.set(0, 1, 0);
      c.lookAt(look);
      c.fov = now.fov; c.aspect = size.w / size.h; c.near = 1; c.far = 160;
      c.setViewOffset(size.w, size.h, -now.ox * (1 - close * 0.6), -now.oy * (1 - close * 0.6), size.w, size.h);
      st.renderer.render(st.scene, c);
    }
    /* Boşta 30 kare yeter; hareket varken her kare çizilir */
    function tick(dt) {
      const busy = update(dt);
      acc += dt;
      if (busy || acc > 1 / 31) { acc = 0; render(); }
      return busy;
    }

    return {
      layout, go, tick, render, update, chips, table, wheel, stage: st, place, take, sync, payout, mark, spin, hurry, prepare, setTray, later, tween,
      grab, drag, release, trays,
      get spinning() { return !!shot; },
      setColors: chips.setColors,
      restOn(number) { rest = { number, r: 0.2040, off: 0.005, h: P.BALL }; wheel.ball.visible = true; },
      board: (x, y) => table.logical(onPlane(poses.bet, x, y, 0)),
      above: (x, y, h) => onPlane(poses.bet, x, y, h),
      spotScreen: (id) => { const s = rules.SPOTS.get(id); return project(poses.bet, table.world(s.u, s.v)); },
      select(p, i) {
        active = { p, i };
        trays.forEach((row, a) => row.forEach((c, b) => {
          const up = a === p && b === i ? 1 : 0, y0 = c.lift;
          if (y0 === up) return;
          c.lift = up;
          tween(0.16, (k) => { c.actor.pos.y = (y0 + (up - y0) * k) * 0.2; c.actor.touch(); });
        }));
      },
    };
  }

  root.Rulet.view = { create };
})(window);
