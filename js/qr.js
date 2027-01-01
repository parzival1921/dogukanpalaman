/*
 * Kare kod (QR): metni bayt kipinde, orta düzey (M) hata düzeltmeyle çizer.
 * 1-9 arası sürümler, yani 180 bayta kadar metin; masa adresi için fazlasıyla yeter.
 */
(function (root) {
  'use strict';

  /* Sürüm başına: bloktaki düzeltme baytı, sonra [blok sayısı, bloktaki veri baytı] */
  const BLOCKS = [null,
    [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
    [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]],
  ];
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];

  /* GF(256) çarpımı ve Reed-Solomon kalanı */
  const EXP = new Uint8Array(510), LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x > 127 ? 0x11d : 0); }
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  function check(data, n) {
    let gen = [1];
    for (let i = 0; i < n; i++) { const g = gen; gen = g.concat(0).map((c, j) => c ^ mul(j ? g[j - 1] : 0, EXP[i])); }
    const out = new Array(n).fill(0);
    for (const d of data) {
      const k = d ^ out.shift();
      out.push(0);
      for (let j = 0; j < n; j++) out[j] ^= mul(gen[j + 1], k);
    }
    return out;
  }

  function codewords(bytes, version) {
    const [fix, ...groups] = BLOCKS[version], room = groups.reduce((s, [n, d]) => s + n * d, 0);
    const all = [0x40 | bytes.length >> 4];
    let low = bytes.length & 15;
    for (const b of bytes) { all.push(low << 4 | b >> 4); low = b & 15; }
    all.push(low << 4);
    for (let i = 0; all.length < room; i++) all.push(i % 2 ? 0x11 : 0xec);
    const data = [], extra = [];
    let at = 0;
    for (const [n, d] of groups) for (let i = 0; i < n; i++) { data.push(all.slice(at, at + d)); at += d; }
    for (const d of data) extra.push(check(d, fix));
    const out = [];
    for (const set of [data, extra]) {
      const len = Math.max(...set.map((b) => b.length));
      for (let i = 0; i < len; i++) for (const b of set) if (i < b.length) out.push(b[i]);
    }
    return out;
  }

  const MASKS = [
    (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
    (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0, (r, c) => (r * c) % 2 + (r * c) % 3 === 0,
    (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0,
  ];

  /* Okumayı zorlaştıran desenlerin cezası; en az cezalı maske seçilir */
  function penalty(m) {
    const n = m.length, turned = m.map((_, i) => m.map((row) => row[i]));
    let sum = 0, dark = 0;
    for (const grid of [m, turned]) {
      for (const row of grid) {
        let run = 1;
        for (let i = 1; i <= n; i++) {
          if (i < n && row[i] === row[i - 1]) run++;
          else { if (run >= 5) sum += run - 2; run = 1; }
        }
        const s = row.map((x) => (x ? 1 : 0)).join('');
        for (let i = 0; i + 11 <= n; i++) { const w = s.substr(i, 11); if (w === '10111010000' || w === '00001011101') sum += 40; }
      }
    }
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (m[r][c]) dark++;
        if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) sum += 3;
      }
    }
    return sum + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  }

  /* Satır satır doğru/yanlış dizisi: doğru olan kareler koyu */
  function make(text) {
    const bytes = new TextEncoder().encode(text);
    const version = BLOCKS.findIndex((b, v) => v && bytes.length + 2 <= b.slice(1).reduce((s, [n, d]) => s + n * d, 0));
    if (version < 1) throw new Error('kare koda sığmayan metin');
    const n = 17 + 4 * version, m = Array.from({ length: n }, () => new Array(n).fill(false)), fixed = m.map((row) => row.slice());
    const put = (r, c, on) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = !!on; fixed[r][c] = true; } };

    for (let i = 0; i < n; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
    for (const [r0, c0] of [[3, 3], [3, n - 4], [n - 4, 3]]) {
      for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) { const d = Math.max(Math.abs(r), Math.abs(c)); put(r0 + r, c0 + c, d !== 2 && d !== 4); }
    }
    const spots = ALIGN[version], last = spots.length - 1;
    spots.forEach((r0, i) => spots.forEach((c0, j) => {
      if ((!i && !j) || (!i && j === last) || (i === last && !j)) return;
      for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) put(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    }));
    if (version > 6) {
      let rest = version;
      for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >> 11) * 0x1f25);
      const bits = version << 12 | rest;
      for (let i = 0; i < 18; i++) { const on = bits >> i & 1, a = Math.floor(i / 3), b = n - 11 + i % 3; put(a, b, on); put(b, a, on); }
    }
    const format = (mask) => {
      let rest = mask;    // M düzeyinin bitleri 00
      for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
      const bits = (mask << 10 | rest) ^ 0x5412, bit = (i) => bits >> i & 1;
      for (let i = 0; i < 6; i++) { put(i, 8, bit(i)); put(8, 5 - i, bit(9 + i)); }
      put(7, 8, bit(6)); put(8, 8, bit(7)); put(8, 7, bit(8));
      for (let i = 0; i < 8; i++) put(8, n - 1 - i, bit(i));
      for (let i = 8; i < 15; i++) put(n - 15 + i, 8, bit(i));
      put(n - 8, 8, true);
    };
    format(0);

    const words = codewords(bytes, version);
    let at = 0;
    for (let right = n - 1; right > 0; right -= 2) {
      if (right === 6) right = 5;
      for (let k = 0; k < n; k++) {
        const r = (right + 1) & 2 ? k : n - 1 - k;
        for (const c of [right, right - 1]) {
          if (fixed[r][c]) continue;
          m[r][c] = at < words.length * 8 && !!(words[at >> 3] >> (7 - (at & 7)) & 1);
          at++;
        }
      }
    }
    const flip = (mask) => { for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!fixed[r][c] && MASKS[mask](r, c)) m[r][c] = !m[r][c]; };
    let best = 0, least = Infinity;
    for (let k = 0; k < 8; k++) {
      flip(k); format(k);
      const p = penalty(m);
      if (p < least) { least = p; best = k; }
      flip(k);
    }
    flip(best); format(best);
    return m;
  }

  /* Ölçeklenebilir çizim; kenardaki boşluğu saran kutu verir */
  function svg(text) {
    const m = make(text);
    let d = '';
    m.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (!row[c]) continue;
        const from = c;
        while (row[c + 1]) c++;
        d += `M${from} ${r}h${c - from + 1}v1h-${c - from + 1}z`;
      }
    });
    return `<svg viewBox="0 0 ${m.length} ${m.length}" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" stroke="none" d="${d}"/></svg>`;
  }

  const api = { make, svg };
  root.Rulet = root.Rulet || {};
  root.Rulet.qr = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
