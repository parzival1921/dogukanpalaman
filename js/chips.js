/*
 * Fişler. Gövdeler oyuncu başına tek bir örneklenmiş ağ, yüzler tutara göre
 * çizilip önbelleğe alınan küçük dokular.
 */
(function (root) {
  'use strict';
  const T = root.THREE;
  const { tex } = root.Rulet;

  const RADIUS = 0.26, HEIGHT = 0.07, SPOTS = 8, SPOT = 0.42;
  const MAX = 700;

  /* Kırmızı, siyah ve yeşilden ayrılan altı oyuncu rengi */
  const COLORS = [
    { name: 'Safir', base: '#1f5fd6', deep: '#0c2f7d' },
    { name: 'Mandalina', base: '#f0861c', deep: '#8f4303' },
    { name: 'Menekşe', base: '#8443d1', deep: '#421a78' },
    { name: 'Pembe', base: '#ee6f9f', deep: '#96234f' },
    { name: 'Turkuaz', base: '#19b7c4', deep: '#06616b' },
    { name: 'Limon', base: '#f3d326', deep: '#7d6500' },
  ];

  /* Fiş yüzü: hem 3B fişlerde hem de arayüzdeki düğmelerde kullanılır */
  function face(color, value, size) {
    const [c, g] = tex.canvas(size, size);
    const { base, deep } = COLORS[color], r = size / 2;
    g.translate(r, r);
    g.fillStyle = base;
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fbf3df';
    for (let i = 0; i < SPOTS; i++) {
      const a = i / SPOTS * Math.PI * 2, h = Math.PI / SPOTS * SPOT;
      g.beginPath(); g.arc(0, 0, r, a - h, a + h); g.arc(0, 0, r * 0.78, a + h * 0.9, a - h * 0.9, true); g.closePath(); g.fill();
    }
    g.strokeStyle = deep; g.lineWidth = r * 0.035;
    g.beginPath(); g.arc(0, 0, r * 0.75, 0, Math.PI * 2); g.stroke();
    const big = value >= 100, gold = value >= 500;
    g.fillStyle = gold ? '#e9c274' : big ? '#191310' : '#fbf3df';
    g.beginPath(); g.arc(0, 0, r * 0.62, 0, Math.PI * 2); g.fill();
    g.strokeStyle = gold ? '#191310' : big ? '#e9c274' : deep; g.lineWidth = r * 0.028;
    g.beginPath(); g.arc(0, 0, r * 0.565, 0, Math.PI * 2); g.stroke();
    if (value) {
      const s = value >= 10000 ? Math.floor(value / 1000) + 'B' : String(value);
      g.font = `100px ${tex.DISPLAY}`;
      const m = g.measureText(s), k = Math.min(r * 0.72 / 72, r * 0.98 / m.width);
      g.scale(k, k);
      g.textAlign = 'center';
      g.fillStyle = big && !gold ? '#fbf3df' : gold ? '#191310' : deep;
      g.fillText(s, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    }
    return c;
  }

  function bodyGeometry(color) {
    const R = RADIUS, H = HEIGHT, b = 0.011, segs = SPOTS * 10;
    const prof = [[0, H], [R - b, H], [R - b * 0.3, H - b * 0.35], [R, H - b], [R, b], [R - b, 0]];
    const base = new T.Color(COLORS[color].base), spot = new T.Color('#fbf3df');
    const pos = [], nor = [], col = [], idx = [];
    const norm = [[0, 1], [0.35, 0.94], [0.8, 0.6], [1, 0.12], [1, -0.12], [0.6, -0.8]];
    prof.forEach((p, j) => {
      for (let i = 0; i <= segs; i++) {
        const a = i / segs * Math.PI * 2, q = ((i / segs * SPOTS + 0.5) % 1) - 0.5;
        const c = Math.abs(q) < SPOT / 2 + 0.001 && p[0] > R * 0.7 ? spot : base;
        pos.push(p[0] * Math.cos(a), p[1], -p[0] * Math.sin(a));
        nor.push(norm[j][0] * Math.cos(a), norm[j][1], -norm[j][0] * Math.sin(a));
        col.push(c.r, c.g, c.b);
      }
    });
    for (let j = 0; j < prof.length - 1; j++) {
      for (let i = 0; i < segs; i++) {
        const a = j * (segs + 1) + i, d = a + segs + 1;
        idx.push(a, d, d + 1, a, d + 1, a + 1);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  }

  function create(scene) {
    const bodyMat = new T.MeshStandardMaterial({ vertexColors: true, color: '#b9b9b9', roughness: 0.5, envMapIntensity: 0.45 });
    const bodies = [0, 1].map(() => {
      const m = new T.InstancedMesh(new T.BufferGeometry(), bodyMat, MAX);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
      return m;
    });
    const disc = new T.CircleGeometry(RADIUS - 0.0105, 48);
    disc.rotateX(-Math.PI / 2);
    const colors = [0, 1];
    const faces = new Map();
    const actors = new Set();
    const pool = [];
    let dirty = true;

    function material(p, value) {
      const key = colors[p] + ':' + value;
      let m = faces.get(key);
      if (!m) {
        m = new T.MeshStandardMaterial({ map: tex.texture(face(colors[p], value, 256)), color: '#b9b9b9', roughness: 0.55, envMapIntensity: 0.45 });
        faces.set(key, m);
      }
      return m;
    }

    function setColors(a, b) {
      [a, b].forEach((c, p) => {
        colors[p] = c;
        bodies[p].geometry.dispose();
        bodies[p].geometry = bodyGeometry(c);
      });
      for (const a2 of actors) a2.top.material = material(a2.p, a2.value);
      dirty = true;
    }

    /* Bir oyuncunun üst üste fişleri. pos en alttaki fişin tabanı. */
    function spawn(p, value, count) {
      const top = pool.pop() || new T.Mesh(disc);
      top.receiveShadow = true;
      top.material = material(p, value);
      scene.add(top);
      const a = {
        p, value, count: count || 1, pos: new T.Vector3(), scale: 1, tilt: 0, seed: Math.random() * 100, yaw: 0, top, visible: true,
        set(v, n) { if (v !== a.value) { a.value = v; a.top.material = material(p, v); } a.count = n; dirty = true; },
        touch() { dirty = true; },
        remove() { if (actors.delete(a)) { scene.remove(top); pool.push(top); dirty = true; } },
      };
      actors.add(a);
      dirty = true;
      return a;
    }

    /* Masada kalmayan tutarların yüzlerini bırakır; uzun oyunda bellek şişmesin */
    function trim() {
      if (faces.size < 40) return;
      const used = new Set([...actors].map((q) => q.top.material));
      for (const [key, m] of faces) if (!used.has(m)) { m.map.dispose(); m.dispose(); faces.delete(key); }
    }

    const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), V = new T.Vector3(), S = new T.Vector3();
    function update() {
      if (!dirty) return false;
      dirty = false;
      const n = [0, 0];
      for (const a of actors) {
        a.top.visible = a.visible;
        if (!a.visible) continue;
        S.setScalar(a.scale);
        for (let i = 0; i < a.count && n[a.p] < MAX; i++) {
          const last = i === a.count - 1;
          const j = last && a.count === 1 ? 0 : 0.014 * a.scale;
          const ox = Math.sin(a.seed + i * 12.9) * j, oz = Math.sin(a.seed * 1.7 + i * 7.3) * j;
          E.set(a.tilt, last ? a.yaw : a.yaw + Math.sin(a.seed + i * 3.1) * 0.5, 0);
          Q.setFromEuler(E);
          V.set(a.pos.x + ox, a.pos.y + i * HEIGHT * a.scale, a.pos.z + oz);
          bodies[a.p].setMatrixAt(n[a.p]++, M.compose(V, Q, S));
          if (last) {
            a.top.position.copy(V).add(S.set(0, (HEIGHT + 0.0012) * a.scale, 0).applyQuaternion(Q));
            a.top.quaternion.copy(Q);
            a.top.scale.setScalar(a.scale);
            S.setScalar(a.scale);
          }
        }
      }
      bodies.forEach((b, p) => { b.count = n[p]; b.instanceMatrix.needsUpdate = true; });
      return true;
    }

    return { spawn, setColors, update, trim, actors, faces, RADIUS, HEIGHT };
  }

  root.Rulet.chips = { create, face, COLORS, RADIUS, HEIGHT };
})(window);
