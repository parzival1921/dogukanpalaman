/*
 * Çuhaya basılı 3B masa: düzenin baskısı, vurgulanan hücreler ve dokunma hesabı.
 * Dikey ekranda masa saat yönünde çeyrek tur döner, yazılar dik kalır.
 */
(function (root) {
  'use strict';
  const T = root.THREE;
  const { tex, board } = root.Rulet;
  const PAD = 0.26;

  function create(maxTexture) {
    const group = new T.Group();
    const dim = { zw: 1, cw: 1, kw: 1, rh: 1.1, dh: 0.8, eh: 0.8, W: 14, H: 4.9 };
    const { X, Z, cell, logical } = board.plan(dim);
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
    for (const id of board.CELLS) {
      const m = new T.Mesh(plane, new T.MeshBasicMaterial({ color: '#d79a3c', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.007;
      m.renderOrder = 2;
      m.visible = false;
      glow.set(id, { mesh: m, value: 0, target: 0 });
      group.add(m);
    }

    function draw() {
      const w = dim.W + PAD * 2, h = dim.H + PAD * 2;
      const px = Math.min(292, Math.min(maxTexture, 4096) / w);
      const [c, g] = tex.canvas(Math.round(w * px), Math.round(h * px));
      g.scale(px, px);
      g.translate(PAD, PAD);
      board.paint(g, dim, vertical);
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
        return logical(local.x + dim.W / 2, local.z + dim.H / 2);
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
