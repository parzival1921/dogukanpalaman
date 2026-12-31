const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/physics.js');

function seeded(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

test('her atış bir yuvada durur ve izlenebilir uzunlukta olur', () => {
  for (let i = 0; i < 60; i++) {
    const s = P.launch(seeded(i * 7919 + 1));
    assert.ok(s, 'atış ' + i);
    assert.ok(s.duration > 5 && s.duration < 12, `süre ${s.duration}`);
    assert.ok(s.pocket >= 0 && s.pocket < 37);
    assert.ok(Math.abs(s.rest.off) < P.STEP * 0.3, 'bölmenin içinde');
    assert.ok(s.rest.r > P.FRET.r0 && s.rest.r < P.FRET.r1 + P.BALL);
    assert.ok(Math.abs(s.rest.h - P.BALL) < 0.0015, 'yuvanın tabanında');
  }
});

test('top hiçbir karede sıçrama yapmaz ve tekerin içinden geçmez', () => {
  for (let i = 0; i < 25; i++) {
    const s = P.launch(seeded(i * 104729 + 5));
    for (let k = 1; k < s.count; k++) {
      const [x, y, h] = s.path.slice(k * 4, k * 4 + 3), [a, b, c] = s.path.slice(k * 4 - 4, k * 4 - 1);
      assert.ok(Math.hypot(x - a, y - b, h - c) < 5.5 / P.RATE, 'hız sınırı');
      const r = Math.hypot(x, y);
      const floor = r < 0.264 ? P.heightOn(P.ROTOR, r) : P.heightOn(P.STATOR, Math.min(r, 0.345));
      if (r < 0.345) assert.ok(h > floor + P.BALL * 0.6, `yüzeyin altında r=${r} h=${h}`);
    }
  }
});

test('son karedeki açı bildirilen yuvayla aynı', () => {
  for (let i = 0; i < 40; i++) {
    const s = P.launch(seeded(i * 15485863 + 9));
    const k = (s.count - 1) * 4, t = (s.count - 1) / P.RATE;
    const rel = Math.atan2(s.path[k + 1], s.path[k]) - s.phi(t);
    assert.equal(((Math.round(rel / P.STEP) % 37) + 37) % 37, s.pocket);
  }
});
