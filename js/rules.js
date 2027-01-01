/*
 * Avrupa ruletinin kuralları: sayılar, renkler, bahis noktaları ve ödemeler.
 *
 * Masa koordinatları: u yatay (0-1 sıfır, 1-13 sayılar, 13-14 sütun bahisleri),
 * v dikey (0-3 sayı sıraları, 3-4 düzineler, 4-5 bire bir ödeyenler).
 */
(function (root) {
  'use strict';

  /* Tekerdeki sıra, yukarıdan bakınca saat yönünde. */
  const WHEEL = [
    0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
    5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
  ];
  const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const colorOf = (n) => (n === 0 ? 'zero' : RED.has(n) ? 'red' : 'black');
  const COLOR_NAME = { zero: 'Yeşil', red: 'Kırmızı', black: 'Siyah' };

  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  /* Sütun c (0-11) ve sıra r (0 üst: 3, 6, 9...) için sayı. */
  const at = (c, r) => c * 3 + 3 - r;

  const SPOTS = new Map();
  function add(id, kind, nums, u, v, label) {
    nums = nums.slice().sort((a, b) => a - b);
    SPOTS.set(id, { id, kind, nums, u, v, label, pay: 36 / nums.length - 1 });
  }

  add('n0', 'straight', [0], 0.5, 1.5, 'Tek numara: 0');
  for (let c = 0; c < 12; c++) {
    for (let r = 0; r < 3; r++) {
      const n = at(c, r), u = 1.5 + c, v = r + 0.5;
      add('n' + n, 'straight', [n], u, v, 'Tek numara: ' + n);
      if (c < 11) add(`s${n}-${n + 3}`, 'split', [n, n + 3], u + 0.5, v, `İkili: ${n}, ${n + 3}`);
      if (r < 2) add(`s${n - 1}-${n}`, 'split', [n - 1, n], u, v + 0.5, `İkili: ${n - 1}, ${n}`);
      if (c < 11 && r < 2) {
        add(`c${n - 1}-${n + 3}`, 'corner', [n - 1, n, n + 2, n + 3], u + 0.5, v + 0.5,
          `Dörtlü: ${n - 1}, ${n}, ${n + 2}, ${n + 3}`);
      }
    }
    const a = c * 3 + 1;
    add('t' + a, 'street', range(a, a + 2), 1.5 + c, 3, `Üçlü: ${a}, ${a + 1}, ${a + 2}`);
    if (c < 11) add('l' + a, 'line', range(a, a + 5), 2 + c, 3, `Altılı: ${a}–${a + 5}`);
  }
  for (let r = 0; r < 3; r++) add('s0-' + (3 - r), 'split', [0, 3 - r], 1, r + 0.5, `İkili: 0, ${3 - r}`);
  add('t0-2', 'street', [0, 2, 3], 1, 1, 'Üçlü: 0, 2, 3');
  add('t0-1', 'street', [0, 1, 2], 1, 2, 'Üçlü: 0, 1, 2');
  add('c0', 'corner', [0, 1, 2, 3], 1, 3, 'İlk dört: 0, 1, 2, 3');
  for (let i = 0; i < 3; i++) {
    add('d' + (i + 1), 'dozen', range(i * 12 + 1, i * 12 + 12), 3 + i * 4, 3.5, `${i + 1}. düzine: ${i * 12 + 1}–${i * 12 + 12}`);
    add('k' + (i + 1), 'column', range(0, 11).map((c) => c * 3 + 1 + i), 13.5, 2.5 - i, `${i + 1}. sütun`);
  }
  const all = range(1, 36);
  add('low', 'even', range(1, 18), 2, 4.5, 'Küçük: 1–18');
  add('even', 'even', all.filter((n) => n % 2 === 0), 4, 4.5, 'Çift sayılar');
  add('red', 'even', all.filter((n) => RED.has(n)), 6, 4.5, 'Kırmızı');
  add('black', 'even', all.filter((n) => !RED.has(n)), 8, 4.5, 'Siyah');
  add('odd', 'even', all.filter((n) => n % 2 === 1), 10, 4.5, 'Tek sayılar');
  add('high', 'even', range(19, 36), 12, 4.5, 'Büyük: 19–36');

  const SUFFIX = { 35: "35'e 1", 17: "17'ye 1", 11: "11'e 1", 8: "8'e 1", 5: "5'e 1", 2: "2'ye 1", 1: "1'e 1" };
  const payText = (spot) => SUFFIX[spot.pay];

  const EVENS = ['low', 'even', 'red', 'black', 'odd', 'high'];

  /**
   * Dokunulan noktaya karşılık gelen bahis. e: hücre kenarında ikili, dörtlü gibi
   * bahislerin yakalandığı payın hücreye oranı. f: hücre kare değilse v yönündeki pay.
   */
  function spotAt(u, v, e, f) {
    e = e || 0.24;
    f = f || e;
    if (u < 0 || u > 14 || v < 0 || v > 5) return null;
    if (v >= 3) {
      if (u < 1 - e || u > 13) return null;
      // Alt çizginin üstüne taşan üçlü ve altılı bölgesi
      if (v < 3 + f * 0.9) return spotAt(u, 2.999, e, f);
      if (u < 1) return null;
      if (v < 4) return SPOTS.get('d' + (Math.floor((u - 1) / 4) + 1)) || null;
      return SPOTS.get(EVENS[Math.floor((u - 1) / 2)]) || null;
    }
    if (u >= 13) return SPOTS.get('k' + (3 - Math.floor(v)));
    const r = Math.floor(v), fv = v - r;
    if (u < 1 + e) {
      if (u < 1 - e) return SPOTS.get('n0');
      if (fv < f && r > 0) return SPOTS.get(r === 1 ? 't0-2' : 't0-1');
      if (fv > 1 - f) return SPOTS.get(['t0-2', 't0-1', 'c0'][r]);
      return SPOTS.get('s0-' + (3 - r));
    }
    const c = Math.min(11, Math.floor(u - 1)), fu = u - 1 - c;
    const du = fu < e && c > 0 ? -1 : fu > 1 - e && c < 11 ? 1 : 0;
    const dv = fv < f && r > 0 ? -1 : fv > 1 - f ? 1 : 0;
    const left = du < 0 ? c - 1 : c;
    if (dv > 0 && r === 2) return SPOTS.get((du ? 'l' : 't') + (left * 3 + 1));
    const top = dv < 0 ? r - 1 : r;
    const n = at(left, top);
    if (du && dv) return SPOTS.get(`c${n - 1}-${n + 3}`);
    if (du) return SPOTS.get(`s${n}-${n + 3}`);
    if (dv) return SPOTS.get(`s${n - 1}-${n}`);
    return SPOTS.get('n' + n);
  }

  /* 0-36 arası, her sayı eşit olasılıklı. 222 ve üstü baytlar atılır ki sapma olmasın. */
  function draw() {
    const c = root.crypto || (typeof require !== 'undefined' && require('crypto').webcrypto);
    const b = new Uint8Array(1);
    do c.getRandomValues(b); while (b[0] >= 222);
    return b[0] % 37;
  }

  const api = { WHEEL, RED, SPOTS, EVENS, COLOR_NAME, colorOf, payText, spotAt, draw, at };
  root.Rulet = root.Rulet || {};
  root.Rulet.rules = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
