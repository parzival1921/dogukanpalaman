const test = require('node:test');
const assert = require('node:assert/strict');
const save = require('../js/save.js');

/* Sahte pencere: elle ilerletilen saat, bellekte depo, istenirse Claude veritabanı */
function world(opt) {
  const o = opt || {};
  const timers = new Map();
  let next = 1, live = 0, most = 0;
  const w = {
    disk: o.disk || {}, remote: o.remote || null, sets: [], paths: [], fail: [],
    localStorage: o.noStorage ? { getItem() { throw new Error('kapalı'); }, setItem() { throw new Error('kapalı'); } } : {
      getItem: (k) => (k in w.disk ? w.disk[k] : null), setItem: (k, v) => { w.disk[k] = v; },
    },
    setTimeout: (f, ms) => { timers.set(next, { f, ms }); return next++; },
    clearTimeout: (id) => timers.delete(id),
    async run() { for (let i = 0; i < 20; i++) { await null; const now = [...timers]; timers.clear(); now.forEach(([, t]) => t.f()); } for (let i = 0; i < 20; i++) await null; },
    due: () => [...timers.values()].map((t) => t.ms),
    get most() { return most; },
  };
  const snap = (cache) => ({ exists: !!w.remote, data: () => w.remote, metadata: { fromCache: cache } });
  if (o.claude !== undefined) {
    w.claude = { use: async (name) => (name === 'user' ? (o.claude ? { id: async () => o.id === undefined ? 'u1' : o.id } : null) : o.claude ? {
      collection: (path) => ({ doc: (id) => { w.paths.push(path + '/' + id); return {
        onSnapshot(cb, err) { w.answer = (cache) => cb(snap(cache)); w.refuse = () => err({ code: 'revoked' }); return () => { w.stopped = true; }; },
        async set(d) {
          live++; most = Math.max(most, live);
          await null; await null;
          live--;
          const code = w.fail.shift();
          if (code) throw { code };
          w.remote = d; w.sets.push(JSON.parse(d.oyun));
        },
      }; } }),
    } : null) };
  }
  return w;
}

test('Claude dışında yalnızca tarayıcıya yazar', async () => {
  const w = world(), s = save.create(w, () => assert.fail('uzak kayıt yok'));
  await s.connect();
  s.write({ game: { rounds: 3 } });
  assert.equal(s.read().game.rounds, 3);
  assert.ok(s.read().at > 0);
});

test('depo kapalıysa ya da veritabanı verilmezse hata vermez', async () => {
  const w = world({ noStorage: true, claude: false }), s = save.create(w, () => {});
  await s.connect();
  s.write({ game: 1 }, true);
  await w.run();
  assert.equal(s.read(), null);
  const v = world({ claude: true, id: null }), z = save.create(v, () => {});
  await z.connect();
  assert.deepEqual(v.paths, [], 'kimlik yoksa ortak yola yazılmaz');
});

test('uzak kayıt okunmadan yazmaz; okununca son hâli kişiye özel yola yazar', async () => {
  const w = world({ claude: true }), s = save.create(w, () => assert.fail('uzakta oyun yok'));
  await s.connect();
  s.write({ game: 1 }, true); s.write({ game: 2 }, true);
  await w.run();
  assert.equal(w.sets.length, 0);
  w.answer(true);
  await w.run();
  assert.equal(w.sets.length, 0, 'önbellekten gelen yanıt kesin değildir');
  w.answer(false);
  await w.run();
  assert.deepEqual(w.sets.map((x) => x.game), [2]);
  assert.deepEqual(w.paths, ['data/users/u1/oyun']);
  assert.ok(w.stopped);
});

test('uzaktaki oyun daha yeniyse onu verir ve üstüne yazmaz', async () => {
  const far = { game: 'uzak', at: Date.now() + 5000 };
  const w = world({ claude: true, remote: { at: far.at, oyun: JSON.stringify(far) }, disk: { [save.KEY]: JSON.stringify({ game: 'yerel', at: 5 }) } });
  let got = null;
  const s = save.create(w, (d) => { got = d; });
  await s.connect();
  w.answer(false);
  await w.run();
  assert.equal(got.game, 'uzak');
  assert.equal(w.sets.length, 0);
});

test('yereldeki daha yeniyse uzaktaki sunulmaz, bozuk belge oyunu durdurmaz', async () => {
  const w = world({ claude: true, remote: { at: 1, oyun: JSON.stringify({ game: 'eski', at: 1 }) } });
  const s = save.create(w, () => assert.fail('eski kayıt sunulmamalı'));
  s.write({ game: 'yeni' });
  await s.connect();
  w.answer(false);
  await w.run();
  assert.equal(w.sets.at(-1).game, 'yeni');
  const v = world({ claude: true, remote: { at: 9, oyun: '{bozuk' } }), z = save.create(v, () => assert.fail());
  await z.connect();
  v.answer(false);
  z.write({ game: 7 });
  await v.run();
  assert.equal(v.sets.at(-1).game, 7);
});

test('aynı anda tek yazma, değişmeyen durum yeniden yazılmaz', async () => {
  const w = world({ claude: true }), s = save.create(w, () => {});
  await s.connect(); w.answer(false);
  for (let i = 0; i < 8; i++) { s.write({ game: i }, true); await null; }
  await w.run();
  assert.equal(w.most, 1);
  assert.equal(w.sets.at(-1).game, 7);
  const n = w.sets.length;
  s.write({ game: 7 }, true);
  await w.run();
  assert.equal(w.sets.length, n);
});

test('geçici hatada yeniden dener, kalıcı hatada bırakır', async () => {
  const w = world({ claude: true }), s = save.create(w, () => {});
  await s.connect(); w.answer(false);
  w.fail = ['unavailable'];
  s.write({ game: 1 }, true);
  await w.run();
  assert.deepEqual(w.sets.map((x) => x.game), [1]);
  w.fail = ['invalid_argument'];
  s.write({ game: 2 }, true);
  await w.run();
  s.write({ game: 3 }, true);
  await w.run();
  assert.equal(w.sets.length, 1);
  assert.equal(s.read().game, 3, 'tarayıcı kaydı sürer');
});
