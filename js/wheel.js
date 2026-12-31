/*
 * 3B rulet tekeri. Ölçüler physics.js'teki kesitten gelir, böylece hesaplanan
 * top ile çizilen yüzeyler birbirine oturur. Birim metre; dışarıdan ölçeklenir.
 */
(function (root) {
  'use strict';
  const T = root.THREE;
  const { physics: P, rules, tex } = root.Rulet;

  /*
   * Kesiti (içten dışa, yukarıdan aşağıya) eksen etrafında döndürür. u saat yönünde
   * artar ve 0. yuvanın sol kenarından başlar; v içten dışa 0-1.
   */
  function turn(profile, segs, smooth) {
    const pos = [], nor = [], uv = [], idx = [];
    const dir = [];
    let total = 0;
    const len = [0];
    for (let j = 1; j < profile.length; j++) {
      const dr = profile[j][0] - profile[j - 1][0], dh = profile[j][1] - profile[j - 1][1];
      const l = Math.hypot(dr, dh) || 1e-9;
      dir.push([-dh / l, dr / l]);
      total += l; len.push(total);
    }
    const rows = [];
    for (let j = 1; j < profile.length; j++) {
      const n0 = dir[j - 1];
      const soft = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
      rows.push([
        [profile[j - 1], smooth && j > 1 ? soft(dir[j - 2], n0) : n0, len[j - 1] / total],
        [profile[j], smooth && j < profile.length - 1 ? soft(n0, dir[j]) : n0, len[j] / total],
      ]);
    }
    rows.forEach((pair) => {
      const base = pos.length / 3;
      pair.forEach(([p, n, v]) => {
        for (let i = 0; i <= segs; i++) {
          const a = P.STEP / 2 - i / segs * P.TAU, c = Math.cos(a), s = -Math.sin(a);
          pos.push(p[0] * c, p[1], p[0] * s);
          nor.push(n[0] * c, n[1], n[0] * s);
          uv.push(i / segs, v);
        }
      });
      for (let i = 0; i < segs; i++) {
        const a = base + i, b = a + 1, c = a + segs + 1, d = c + 1;
        idx.push(a, b, d, a, d, c);
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }

  /* Yuvalar: rengi ve köşelerdeki gölgesi tepe noktalarına işlenmiş çanakçıklar */
  function pockets() {
    const prof = [[0.1665, 0.0150], [0.1690, 0.0025], [0.1715, 0.0000], [0.1800, 0], [0.1950, 0], [0.2040, 0], [0.2095, 0], [0.2125, 0.0025], [0.2145, 0.0125]];
    const shade = [0.95, 0.42, 0.34, 0.62, 0.8, 0.66, 0.44, 0.5, 1];
    const pos = [], col = [], idx = [], k = 6;
    rules.WHEEL.forEach((n, i) => {
      const c = new T.Color(tex.INK[rules.colorOf(n)]);
      if (n && rules.colorOf(n) === 'black') c.set('#171210');
      const base = pos.length / 3;
      prof.forEach((p, j) => {
        for (let q = 0; q <= k; q++) {
          const a = P.STEP / 2 - (i + q / k) * P.STEP;
          pos.push(p[0] * Math.cos(a), p[1], -p[0] * Math.sin(a));
          const edge = Math.abs(q / k - 0.5) * 2, m = shade[j] * (1 - 0.45 * edge * edge * edge);
          col.push(c.r * m, c.g * m, c.b * m);
        }
      });
      for (let j = 0; j < prof.length - 1; j++) {
        for (let q = 0; q < k; q++) {
          const a = base + j * (k + 1) + q, b = a + 1, c2 = a + k + 1, d = c2 + 1;
          idx.push(a, b, d, a, d, c2);
        }
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function create(maxTexture) {
    const group = new T.Group(), rotor = new T.Group();
    group.add(rotor);

    const brass = new T.MeshStandardMaterial({ color: '#e0ac57', metalness: 1, roughness: 0.2 });
    const steel = new T.MeshStandardMaterial({ color: '#e9d9b8', metalness: 1, roughness: 0.26 });
    const wood = (map, extra) => new T.MeshPhysicalMaterial(Object.assign({ map, roughness: 0.46, metalness: 0, clearcoat: 0.75, clearcoatRoughness: 0.09, envMapIntensity: 0.85 }, extra));

    const dark = tex.wood('#2a0d07', '#6b2a16', 3);
    const mid = tex.wood('#4a1a0d', '#8f4322', 5);
    const light = tex.wood('#8a4a22', '#c98a4b', 8);

    const mesh = (geo, mat, parent, cast) => {
      const m = new T.Mesh(geo, mat);
      m.castShadow = !!cast; m.receiveShadow = true;
      (parent || group).add(m);
      return m;
    };

    // Çanak: kakmalı eğim, topun kanalı, pervaz
    const slope = P.STATOR.slice(0, 3);
    mesh(turn(slope, 148), wood(tex.texture(tex.sunburst({
      w: 4096, h: 384, rays: 32, base: dark, mid, light, line: '#d9b36a', lw: 5, long: [0.17, 0.86], short: [0.2, 0.42],
    }))), group);
    const rimWood = tex.texture(tex.wood('#260b06', '#5e2412', 21), { repeat: [1, 1] });
    rimWood.rotation = Math.PI / 2; rimWood.repeat.set(1, 9);
    mesh(turn(P.STATOR.slice(2), 148, true), wood(tex.texture(tex.wood('#170604', '#3d150b', 13), { repeat: [14, 1] }), { roughness: 0.3 }), group);
    mesh(turn([[0.3760, 0.1075], [0.3772, 0.1110], [0.3800, 0.1134], [0.3860, 0.1146], [0.3950, 0.1146], [0.4040, 0.1130], [0.4100, 0.1085], [0.4125, 0.1010], [0.4125, 0.0000]], 148, true), wood(rimWood), group, true);
    mesh(turn([[0.3885, 0.1149], [0.3892, 0.1156], [0.3922, 0.1156], [0.3929, 0.1149]], 148, true), brass, group);
    mesh(turn([[0.2648, 0.0180], [0.2650, 0.0228], [0.2662, 0.0238], [0.2690, 0.0246]], 148, true), brass, group);
    mesh(turn([[0.3462, 0.0628], [0.3470, 0.0640], [0.3490, 0.0648], [0.3502, 0.0642]], 148, true), brass, group);

    // Saptırıcılar: baklava kesimli pirinç
    const gem = new T.OctahedronGeometry(1, 0);
    P.DEFLECTORS.forEach((d) => {
      const m = mesh(gem, brass, group, true);
      m.position.set(d.x, d.h + 0.001, -d.y);
      m.scale.set(0.0255, 0.0068, 0.0092);
      const e = new T.Matrix4(), ax = new T.Vector3(d.axis[0], d.axis[2], -d.axis[1]).normalize();
      const up = new T.Vector3(-Math.cos(d.angle) * d.slope, 1, Math.sin(d.angle) * d.slope).normalize();
      const side = new T.Vector3().crossVectors(ax, up).normalize();
      e.makeBasis(ax, up, side);
      m.quaternion.setFromRotationMatrix(e);
    });

    // Rotor
    const band = tex.texture(tex.numberBand(Math.min(8140, Math.floor(maxTexture / 37) * 37)), { aniso: 16 });
    mesh(turn([[0.2145, 0.0125], [0.2620, 0.0215]], 222), new T.MeshStandardMaterial({ map: band, roughness: 0.55, envMapIntensity: 0.3 }), rotor);
    mesh(turn([[0.2612, 0.0214], [0.2618, 0.0224], [0.2640, 0.0224], [0.2643, 0.0150]], 148, true), brass, rotor);
    mesh(turn([[0.2132, 0.0118], [0.2138, 0.0130], [0.2154, 0.0132], [0.2160, 0.0126]], 148, true), brass, rotor);
    mesh(pockets(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, envMapIntensity: 0.35 }), rotor);

    const F = P.FRET;
    const fret = new T.InstancedMesh(new T.BoxGeometry(F.r1 - F.r0 + 0.001, F.h, F.half * 2), steel, 37);
    fret.castShadow = fret.receiveShadow = true;
    const M = new T.Matrix4(), Q = new T.Quaternion(), Y = new T.Vector3(0, 1, 0), ONE = new T.Vector3(1, 1, 1);
    for (let i = 0; i < 37; i++) {
      const a = (i + 0.5) * P.STEP, r = (F.r0 + F.r1) / 2;
      M.compose(new T.Vector3(r * Math.cos(a), F.h / 2, -r * Math.sin(a)), Q.setFromAxisAngle(Y, a), ONE);
      fret.setMatrixAt(i, M);
    }
    rotor.add(fret);

    mesh(turn([[0.1600, 0.0190], [0.1612, 0.0202], [0.1648, 0.0186], [0.1668, 0.0146]], 148, true), brass, rotor);
    mesh(turn([[0.0440, 0.0566], [0.1604, 0.0190]], 148), wood(tex.texture(tex.sunburst({
      w: 4096, h: 512, rays: 16, base: dark, mid, light, line: '#e2bd74', lw: 6, long: [0.36, 0.97], short: [0.3, 0.55],
    }))), rotor);

    // Kule
    mesh(turn([
      [0.0001, 0.1500], [0.0040, 0.1488], [0.0068, 0.1450], [0.0072, 0.1405], [0.0050, 0.1362], [0.0040, 0.1340],
      [0.0078, 0.1322], [0.0084, 0.1306], [0.0066, 0.1290], [0.0070, 0.1240], [0.0120, 0.1180], [0.0170, 0.1130],
      [0.0182, 0.1080], [0.0172, 0.1030], [0.0128, 0.0990], [0.0110, 0.0950], [0.0110, 0.0800], [0.0140, 0.0740],
      [0.0220, 0.0700], [0.0300, 0.0680], [0.0320, 0.0650], [0.0320, 0.0620], [0.0400, 0.0606], [0.0470, 0.0585], [0.0480, 0.0540],
    ], 64, true), brass, rotor, true);
    const arm = new T.CylinderGeometry(0.0030, 0.0038, 0.0560, 16), knob = new T.SphereGeometry(0.0074, 24, 16), collar = new T.CylinderGeometry(0.0056, 0.0056, 0.0050, 20);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, g = new T.Group();
      const put = (geo, x) => { const m = mesh(geo, brass, g, true); m.position.x = x; m.rotation.z = -Math.PI / 2; };
      put(arm, 0.0400); put(collar, 0.0190); put(collar, 0.0640); put(knob, 0.0720);
      g.position.y = 0.1080; g.rotation.y = a;
      rotor.add(g);
    }

    const ball = mesh(new T.SphereGeometry(P.BALL, 32, 24), new T.MeshPhysicalMaterial({ color: '#fbf6ea', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06 }), group, true);

    /* Yuva sırası (tekerdeki dizin) için rotor içindeki açı */
    const pocketAngle = (number) => -rules.WHEEL.indexOf(number) * P.STEP;

    return {
      group, rotor, ball, radius: 0.4125, height: 0.1146,
      setRotor(a) { rotor.rotation.y = a; },
      /* Topu tekerin sabit çerçevesinde yerleştirir (x sağ, y ekranda yukarı) */
      setBall(x, y, h) { ball.position.set(x, h, -y); },
      restBall(number, angle, rest) {
        const a = angle + pocketAngle(number) + (rest ? rest.off : 0), r = rest ? rest.r : 0.2040;
        ball.position.set(r * Math.cos(a), rest ? rest.h : P.BALL, -r * Math.sin(a));
      },
    };
  }

  root.Rulet.wheel = { create, turn };
})(window);
