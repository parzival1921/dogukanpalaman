'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const qr = require('../js/qr.js');

const bits = (m) => m.map((r) => Array.from(r, (x) => (x ? 1 : 0)).join('')).join('\n');

// Parmak izleri, bağımsız bir okuyucuyla (jsQR) doğru okunduğu görülmüş kodlardan alındı
test('kare kodlar okunduğu bilinen hâliyle aynı çıkar', () => {
  const known = [
    ['A', 21, 'bc9009ae87ca68f1'],
    ['https://example.com/oyun/t/#ABCD2345', 29, '3c28587820256fa3'],
    ['https://uzun-bir-kullanici-adi.github.io/uzun-bir-depo-adi/t/#ZZZZ9999', 37, 'ca5bad8e037318ad'],
  ];
  for (const [text, size, mark] of known) {
    const m = qr.make(text);
    assert.equal(m.length, size, text);
    assert.equal(crypto.createHash('sha256').update(bits(m)).digest('hex').slice(0, 16), mark, text);
  }
});

test('üç köşede bulucu kare durur, sığmayan metin reddedilir', () => {
  const m = qr.make('https://example.com/oyun/t/#ABCD2345'), n = m.length;
  for (const [y, x] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
      const ring = Math.max(Math.abs(i - 3), Math.abs(j - 3));
      assert.equal(!!m[y + i][x + j], ring !== 2, `${y + i},${x + j}`);
    }
  }
  assert.throws(() => qr.make('x'.repeat(400)));
});
