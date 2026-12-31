/*
 * Sahne: çizici, ışıklar, yansıma ortamı ve kamera.
 */
(function (root) {
  'use strict';
  const T = root.THREE;

  /* Yansımalar için küçük bir "salon": sıcak tavan panelleri ve avize ampulleri */
  function salon(renderer) {
    const s = new T.Scene();
    const glow = (color, k) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), side: T.DoubleSide });
    const room = new T.Mesh(new T.BoxGeometry(20, 12, 20), [
      glow('#3a1c10', 0.3), glow('#3a1c10', 0.3), glow('#3a1c10', 0.25), glow('#0c4a36', 0.3), glow('#3a1c10', 0.32), glow('#2a130b', 0.3),
    ]);
    room.material.forEach((m) => { m.side = T.BackSide; });
    s.add(room);
    const box = (w, h, d, x, y, z, color, k) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), glow(color, k));
      m.position.set(x, y, z);
      s.add(m);
    };
    box(9, 0.2, 1.8, -1, 5.6, -5, '#ffdcae', 4.6);
    box(1.6, 0.2, 6, -7, 5.2, 1, '#ffcf98', 4.5);
    box(6, 0.2, 1.2, 3, 5.6, 5.5, '#ffe6c8', 2.2);
    box(0.3, 3.4, 5, 9.6, 1.4, -2, '#ffc58a', 2.2);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2;
      box(0.42, 0.42, 0.42, Math.cos(a) * 2.6, 4.6, Math.sin(a) * 2.6, '#fff1d8', 26);
    }
    const pm = new T.PMREMGenerator(renderer);
    const map = pm.fromScene(s, 0.018).texture;
    pm.dispose();
    return map;
  }

  function create(canvas) {
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;

    const scene = new T.Scene();
    scene.background = new T.Color('#04120d');
    scene.environment = salon(renderer);

    const key = new T.DirectionalLight('#ffe6c2', 2.1);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.012;
    key.shadow.radius = 4;
    key.shadow.camera.up.set(0, 0, -1);
    const dir = new T.Vector3(-0.42, 1, -0.5).normalize();
    scene.add(key, key.target);

    const lamp = new T.SpotLight('#ffdcaa', 1.5, 0, 0.62, 1, 0);
    scene.add(lamp, lamp.target);
    scene.add(new T.HemisphereLight('#ffe7c6', '#0a3b2b', 0.3));

    const camera = new T.PerspectiveCamera(26, 1, 0.5, 200);

    return {
      renderer, scene, camera,
      maxTexture: renderer.capabilities.maxTextureSize,
      /* Gölgenin keskin olacağı bölge */
      focus(center, halfW, halfH) {
        const far = Math.max(halfW, halfH);
        key.target.position.copy(center);
        key.position.copy(center).addScaledVector(dir, far * 3);
        const c = key.shadow.camera;
        c.left = -halfW; c.right = halfW; c.bottom = -halfH; c.top = halfH;
        c.near = far; c.far = far * 6;
        c.updateProjectionMatrix();
        key.shadow.needsUpdate = true;
      },
      light(center, height, spread) {
        lamp.position.set(center.x, height, center.z - height * 0.15);
        lamp.target.position.copy(center);
        lamp.angle = spread;
      },
      rebuildEnvironment() { scene.environment = salon(renderer); },
    };
  }

  root.Rulet.stage = { create };
})(window);
