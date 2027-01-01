const test = require('node:test');
const assert = require('node:assert/strict');
const link = require('../js/link.js');
const qr = require('../js/qr.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f) => { for (let i = 0; i < 400; i++) { if (f()) return; await wait(5); } assert.fail('beklenen olmadı: ' + f); };
const { packet, publish, reader } = link.wire;

/* Bellekte küçük bir aktarma sunucusu; WebSocket'in yerine geçer */
function relays(t) {
  const old = { ws: globalThis.WebSocket, urls: link.RELAYS.slice() }, hubs = {};
  globalThis.WebSocket = class {
    constructor(url, protocol) {
      assert.equal(protocol, 'mqtt');
      const hub = this.hub = hubs[url] || (hubs[url] = { all: new Set(), down: false, seen: [], chop: 0 });
      setTimeout(() => { if (hub.down) { if (this.onclose) this.onclose(); return; } hub.all.add(this); if (this.onopen) this.onopen(); }, 1);
      this.topics = new Set();
      this.read = reader((head, body) => {
        if (head === 0x10) this.reply(packet(0x20, [[0, 0]]));
        if (head === 0x82) { this.topics.add(Buffer.from(body.slice(4, -1)).toString()); this.reply(packet(0x90, [body.slice(0, 2), [0]])); }
        if (head === 0xc0) this.reply(packet(0xd0, []));
        if (head === 0x30) {
          const n = body[0] << 8 | body[1], topic = Buffer.from(body.slice(2, 2 + n)).toString();
          hub.seen.push([topic, Buffer.from(body.slice(2 + n))]);
          for (const s of hub.all) if (s.topics.has(topic)) s.reply(publish(topic, body.slice(2 + n)));
        }
      });
    }
    reply(bytes) {
      const step = this.hub.chop || bytes.length;
      for (let i = 0; i < bytes.length; i += step) { const part = bytes.slice(i, i + step); setTimeout(() => this.onmessage && this.onmessage({ data: part.buffer }), 1); }
    }
    send(b) { this.read(b); }
    close() { this.hub.all.delete(this); }
  };
  t.after(() => { globalThis.WebSocket = old.ws; link.RELAYS.splice(0, 9, ...old.urls); });
  return {
    hubs, use(...urls) { link.RELAYS.splice(0, 9, ...urls); },
    drop(url) { const h = hubs[url]; h.down = true; for (const s of [...h.all]) { h.all.delete(s); if (s.onclose) s.onclose(); } },
  };
}
function ends(t, code) {
  const make = (table) => { const e = { got: [] }; e.wire = link.open({ code, table, heard: (m, f) => e.got.push([m, f]) }); t.after(() => e.wire.close()); return e; };
  return [make(true), make(false)];
}

test('masa kodu karışan harf içermez, elle yazılanı düzeltir', () => {
  const all = new Set(Array.from({ length: 500 }, link.newCode));
  assert.equal(all.size, 500);
  for (const c of all) assert.match(c, /^[2-9A-HJ-NP-Z]{8}$/);
  assert.equal(link.cleanCode(' k7qf-2mxp '), 'K7QF2MXP');
  for (const bad of ['', null, 'K7QF2MX', 'K7QF2MXPP', 'K7QF2MX0', 'K7QF2MXO', {}]) assert.equal(link.cleanCode(bad), null);
});

test('mesaj iki yönde gider, sunucu içeriği göremez, başka kod duymaz', async (t) => {
  const net = relays(t); net.use('a');
  const code = link.newCode(), [masa, tel] = ends(t, code), [, other] = ends(t, link.newCode());
  await until(() => masa.wire.open && tel.wire.open && other.wire.open);
  tel.wire.send({ ad: 'Şirin', bahis: 'n17' }); masa.wire.send({ bakiye: 1000 });
  await until(() => masa.got.length && tel.got.length);
  assert.deepEqual(masa.got, [[{ ad: 'Şirin', bahis: 'n17' }, tel.wire.me]]);
  assert.deepEqual(tel.got[0][0], { bakiye: 1000 });
  await wait(30);
  assert.equal(other.got.length, 0);
  for (const [topic, body] of net.hubs.a.seen) {
    assert.ok(!topic.includes(code));
    for (const s of ['irin', 'bahis', 'n17', 'bakiye', '1000']) assert.ok(!body.includes(s), s);
  }
});

test('aynı koddan aynı kanal ve anahtar, başka koddan başkası çıkar', async () => {
  const [a, b, c] = await Promise.all(['K7QF2MXP', 'K7QF2MXP', 'K7QF2MXQ'].map(link.derive));
  assert.equal(a.topic, b.topic);
  assert.notEqual(a.topic, c.topic);
});

test('dört sunucudan gelen kopyalar bir kez ve sırayla işlenir', async (t) => {
  const net = relays(t); net.use('a', 'b', 'c', 'd');
  const [masa, tel] = ends(t, link.newCode());
  await until(() => masa.wire.open === 4 && tel.wire.open === 4);
  for (let i = 0; i < 60; i++) tel.wire.send(i);
  await until(() => masa.got.length >= 60); await wait(30);
  assert.deepEqual(masa.got.map((x) => x[0]), Array.from({ length: 60 }, (_, i) => i));
});

test('paketler parça parça gelse de birleşir', async (t) => {
  const net = relays(t); net.use('a');
  const [masa, tel] = ends(t, link.newCode());
  await until(() => masa.wire.open && tel.wire.open);
  net.hubs.a.chop = 7;
  const long = 'çip '.repeat(900);
  tel.wire.send(long); tel.wire.send('son');
  await until(() => masa.got.length === 2);
  assert.deepEqual(masa.got.map((x) => x[0]), [long, 'son']);
});

test('bir sunucu çökünce mesajlar sürer, açılınca hat geri gelir', async (t) => {
  const net = relays(t); net.use('a', 'b');
  const [masa, tel] = ends(t, link.newCode());
  await until(() => masa.wire.open === 2 && tel.wire.open === 2);
  net.drop('a');
  assert.equal(masa.wire.open, 1);
  tel.wire.send('buradayım');
  await until(() => masa.got.length === 1);
  net.hubs.a.down = false;
  await until(() => masa.wire.open === 2 && tel.wire.open === 2);
});

test('bozulmuş ya da kaydedilip yinelenen mesaj işlenmez', async (t) => {
  const net = relays(t); net.use('a');
  const [masa, tel] = ends(t, link.newCode());
  await until(() => masa.wire.open && tel.wire.open);
  tel.wire.send(1);
  await until(() => masa.got.length === 1);
  const [topic, body] = net.hubs.a.seen[0], evil = Buffer.from(body);
  evil[20] ^= 1; evil[0] ^= 1;
  const s = [...net.hubs.a.all][0];
  for (const b of [body, evil, Buffer.alloc(5), Buffer.alloc(200)]) s.send(publish(topic, b));
  tel.wire.send(2);
  await until(() => masa.got.length >= 2); await wait(20);
  assert.deepEqual(masa.got.map((x) => x[0]), [1, 2]);
});

test('kare kod: bilinen adres doğru çizilir', () => {
  const m = qr.make('https://ornek.github.io/rulet/t/#K7QF2MXP');
  assert.equal(m.length, 29);
  // Üç köşedeki 7x7 işaretler
  for (const [r, c] of [[0, 0], [0, 22], [22, 0]]) assert.equal(m.slice(r, r + 7).map((row) => row.slice(c, c + 7).map(Number).join('')).join(' '), '1111111 1000001 1011101 1011101 1011101 1000001 1111111');
  // Aynı çizimi bağımsız bir okuyucu (jsQR) çözdü; değişirse yeniden okutun
  const bits = Buffer.from(m.flat().map(Number).join(''));
  assert.equal(require('node:crypto').createHash('sha256').update(bits).digest('hex').slice(0, 16), 'eb138daedae5dfc7');
  assert.throws(() => qr.make('x'.repeat(181)));
  assert.match(qr.svg('a'), /^<svg viewBox="0 0 21 21"/);
});
