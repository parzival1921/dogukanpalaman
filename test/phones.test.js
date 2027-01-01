const test = require('node:test');
const assert = require('node:assert/strict');
const host = require('../js/host.js');
const guest = require('../js/guest.js');
const game = require('../js/game.js');
const rules = require('../js/rules.js');
const real = require('../js/link.js');

/* Elle ilerleyen saat */
function clock() {
  let t = 1e12, next = 1;
  const jobs = new Map(), add = (f, ms, every) => { jobs.set(next, { f, at: t + Math.max(0, ms || 0), every }); return next++; };
  return {
    Date: { now: () => t },
    setTimeout: (f, ms) => add(f, ms), setInterval: (f, ms) => add(f, ms, ms),
    clearTimeout: (id) => jobs.delete(id), clearInterval: (id) => jobs.delete(id),
    run(ms) {
      const end = t + ms;
      for (;;) {
        let id = 0, j = null;
        for (const [k, v] of jobs) if (v.at <= end && (!j || v.at < j.at)) { id = k; j = v; }
        if (!j) break;
        t = Math.max(t, j.at);
        if (j.every) j.at += j.every; else jobs.delete(id);
        j.f();
      }
      t = end;
    },
  };
}
const seeded = (a) => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/* Mesaj kaybeden, kopyalayan ve sırasını karıştıran ağ */
function network(w, o) {
  const ends = new Set(), rnd = seeded((o && o.seed) || 1), n = Object.assign({ loss: 0, twice: 0, slow: 20, log: [] }, o);
  let serial = 0;
  n.link = {
    newCode: real.newCode, cleanCode: real.cleanCode,
    open(c) {
      const e = { c, me: 'oturum' + ++serial, up: true };
      ends.add(e);
      w.setTimeout(() => c.state && c.state(1), 5);
      return {
        me: e.me, get open() { return e.up && !e.cut ? 1 : 0; }, wake() {},
        send(body) {
          if (!e.up || e.cut) return false;
          const copy = JSON.stringify(body);
          n.log.push(copy);
          for (const x of ends) {
            if (x.c.table === c.table || x.c.code !== c.code) continue;
            for (let i = rnd() < n.twice ? 2 : 1; i--;) if (rnd() >= n.loss) w.setTimeout(() => { if (x.up && !x.cut) x.c.heard(JSON.parse(copy), e.me); }, 5 + rnd() * n.slow);
          }
          return true;
        },
        close() { e.up = false; ends.delete(e); },
        end: e,
      };
    },
  };
  return n;
}

/* app.js'in yerine geçen küçük masa */
function table(w, net, kept, old) {
  const a = { g: old || null, phase: old ? 'bet' : 'lobby', people: [{ name: '', color: 0 }, { name: '', color: 1 }], result: null, spins: 0, points: [] };
  a.host = host.create(w, {
    view: () => ({
      phase: a.phase, people: a.people, result: a.result, staked: a.g ? game.staked(a.g, 0) + game.staked(a.g, 1) : 0,
      game: a.g && Object.assign({}, a.g, { pending: null }),
    }),
    move: (p, name, x, y) => { if (a.phase === 'bet') game.play(a.g, p, name, x, y); },
    look: (p, l) => { a.people[p] = l; },
    point: (p, s) => a.points.push([p, s]),
    spin() { a.spins++; game.spin(a.g, a.number === undefined ? 17 : a.number); a.phase = 'spin'; a.host.round(); },
    change() {},
  }, kept, net.link);
  a.host.start();
  a.open = (start) => { a.g = game.create({ start: start || 1000 }); a.phase = 'bet'; a.host.tell(); };
  a.land = () => { const r = game.settle(a.g); a.phase = 'bet'; a.result = { number: r.number, profit: r.profit }; a.host.tell(); return r; };
  return a;
}
function phone(w, net, code, id) {
  const f = guest.create(w, { change() {} }, { code, id }, net.link);
  f.start();
  return f;
}
function seated(o) {
  const w = clock(), net = network(w, o), a = table(w, net), f = [phone(w, net, a.host.code, 'tel-a'), phone(w, net, a.host.code, 'tel-b')];
  w.run(4000);
  f[0].sit({ name: 'Ada', color: 2 }); w.run(6000);
  f[1].sit({ name: 'Can', color: 4 }); w.run(6000);
  return { w, net, a, f };
}

test('telefonlar sırayla oturur, ad ve renkleri masaya geçer', () => {
  const { w, a, f } = seated();
  assert.deepEqual(a.people, [{ name: 'Ada', color: 2 }, { name: 'Can', color: 4 }]);
  assert.deepEqual(f.map((x) => [x.seat, x.status]), [[0, 'lobby'], [1, 'lobby']]);
  a.open(); w.run(200);
  assert.deepEqual(f.map((x) => x.status), ['play', 'play']);
  assert.equal(f[1].game.players[1].balance, 1000);
  f[0].look({ name: 'Adacık', color: 3 }); w.run(100);
  assert.equal(a.people[0].name, 'Adacık');
});

test('hamle telefonda hemen görünür, masada bir kez işlenir', () => {
  const { w, a, f } = seated({ twice: 0.5 });
  a.open(); w.run(200);
  assert.ok(f[0].act('bet', 'n17', 25));
  assert.deepEqual(f[0].game.bets, { n17: [25, 0] });
  assert.deepEqual(a.g.bets, {});
  w.run(3000);
  assert.deepEqual(a.g.bets, { n17: [25, 0] });
  assert.deepEqual(f[1].game.bets, { n17: [25, 0] });
  assert.equal(f[0].act('bet', 'n17', 26), false, 'fiş olmayan tutar');
  assert.equal(f[0].act('bet', 'yok', 25), false);
  assert.ok(f[0].act('bet', 'red', 500)); assert.equal(f[0].act('bet', 'red', 500), false, 'bakiye yetmez');
});

test('kötü hatta rastgele oynanan oyun bütün uçlarda aynı biter', () => {
  const spots = [...rules.SPOTS.keys()];
  for (let seed = 1; seed <= 12; seed++) {
    const { w, net, a, f } = seated({ loss: 0.35, twice: 0.3, slow: 900, seed }), rnd = seeded(seed * 77);
    a.open(5000);
    for (let i = 0; i < 260; i++) {
      const p = rnd() < 0.5 ? 0 : 1, k = rnd();
      if (a.phase === 'spin') { if (rnd() < 0.3) { a.number = Math.floor(rnd() * 37); a.land(); } } else if (k < 0.62) f[p].act('bet', spots[Math.floor(rnd() * spots.length)], game.CHIPS[Math.floor(rnd() * 5)]);
      else if (k < 0.92) f[p].act(['undo', 'clear', 'double', 'repeat', 'rebuy'][Math.floor(rnd() * 5)]);
      else f[p].act('ready', rnd() < 0.8);
      w.run(rnd() * 400);
    }
    if (a.phase === 'spin') a.land();
    w.run(15000); net.loss = 0; w.run(6000);
    assert.ok(a.g.rounds > 0);
    const clean = (g) => ({ bets: g.bets, players: g.players, groups: g.groups, last: g.last, rounds: g.rounds });
    for (const x of f) { assert.equal(x.lost, false); assert.deepEqual(clean(x.game), clean(game.restore(a.g)), 'tohum ' + seed); }
    for (const q of a.g.players) assert.ok(q.balance >= 0);
  }
});

test('ikisi de hazır olunca top bir kez atılır, vazgeçilirse atılmaz', () => {
  const { w, a, f } = seated();
  a.open(); w.run(200);
  f[0].act('bet', 'n17', 25); f[0].act('ready', true); w.run(3000);
  assert.equal(a.spins, 0, 'öbür oyuncu bekleniyor');
  assert.equal(f[0].act('bet', 'n5', 25), false, 'hazırken bahis değişmez');
  f[1].act('ready', true); w.run(200); f[0].act('ready', false); w.run(3000);
  assert.equal(a.spins, 0, 'vazgeçildi');
  f[0].act('ready', true); w.run(5000);
  assert.equal(a.spins, 1);
  assert.equal(a.phase, 'spin');
  assert.equal(f[1].act('bet', 'n5', 25), false, 'top dönerken bahis olmaz');
  a.land(); w.run(5000);
  assert.equal(a.spins, 1, 'hazır işaretleri kalkar');
  assert.deepEqual(f.map((x) => x.ready), [false, false]);
  assert.equal(f[0].game.players[0].balance, 1875);
});

test('bahis yokken hazır olmak topu atmaz', () => {
  const { w, a, f } = seated();
  a.open(); w.run(200);
  f.forEach((x) => x.act('ready', true)); w.run(5000);
  assert.equal(a.spins, 0);
});

test('öbür telefon bağlı değilse hazır olan beklemeden çevirebilir', () => {
  const { w, a, f } = seated();
  a.open(); w.run(200);
  f[0].act('bet', 'red', 25); f[1].sleep(); f[0].act('ready', true); w.run(4000);
  assert.equal(a.spins, 0);
  assert.equal(f[0].table.seats[1].here, false);
  f[0].act('go'); w.run(500);
  assert.equal(a.spins, 1);
});

test('çekilen sayı top durmadan hiçbir mesajda yer almaz', () => {
  const { w, net, a, f } = seated();
  a.open(); w.run(200); a.number = 29;
  f[0].act('bet', 'red', 25); f.forEach((x) => x.act('ready', true));
  net.log.length = 0;
  w.run(20000);
  assert.equal(a.phase, 'spin');
  assert.ok(net.log.length > 3);
  for (const m of net.log) assert.ok(!/29/.test(m.replace(/"(born|no|q|ack|id|sid)":"?[\w-]+"?/g, '')), m);
});

test('masa yeniden açılınca telefonlar yerinde kalır, hamle iki kez işlenmez', () => {
  const { w, net, a, f } = seated();
  a.open(); w.run(200);
  f[0].act('bet', 'n17', 25); w.run(300);
  // Masa hamleyi işleyip kaydeder ama onayı telefona varmadan kapanır
  const loss = net.loss;
  f[0].act('bet', 'n18', 25); w.run(28); net.loss = 1; w.run(400);
  const kept = JSON.parse(JSON.stringify(a.host.kept())), old = game.restore(JSON.parse(JSON.stringify(a.g)));
  assert.deepEqual(old.bets, { n17: [25, 0], n18: [25, 0] });
  a.host.stop(); w.run(9000); net.loss = loss;
  const b = table(w, net, kept, old); b.people = a.people;
  w.run(6000);
  assert.deepEqual(f.map((x) => x.status), ['play', 'play']);
  assert.deepEqual(b.g.bets, { n17: [25, 0], n18: [25, 0] });
  assert.ok(f[0].act('bet', 'n19', 25)); w.run(500);
  assert.deepEqual(b.g.bets, { n17: [25, 0], n18: [25, 0], n19: [25, 0] });
});

test('onayı kayda geçmemiş bir hamleden sonra masa yenilense de oyun kilitlenmez', () => {
  const { w, net, a, f } = seated();
  a.open(); w.run(200);
  const kept = JSON.parse(JSON.stringify(a.host.kept())), old = game.restore(JSON.parse(JSON.stringify(a.g)));
  f[0].act('ready', true); w.run(200); f[0].act('ready', false); w.run(200);
  a.host.stop(); w.run(300);
  const b = table(w, net, kept, old);
  w.run(6000);
  assert.ok(f[0].act('bet', 'n19', 25)); w.run(500);
  assert.deepEqual(b.g.bets, { n19: [25, 0] });
});

test('yenilenen telefon yerini geri alır, ikinci sekme ilkini susturur', () => {
  const { w, net, a, f } = seated();
  a.open(); w.run(200);
  f[0].act('bet', 'n17', 25); w.run(300);
  const again = phone(w, net, a.host.code, 'tel-a');
  w.run(3000);
  assert.equal(again.status, 'play');
  assert.deepEqual(again.game.bets, { n17: [25, 0] });
  assert.equal(f[0].status, 'away');
  assert.equal(f[0].act('bet', 'n1', 25), false);
  assert.ok(again.act('undo')); w.run(300);
  assert.deepEqual(a.g.bets, {});
  f[0].wake(); w.run(500);
  assert.equal(f[0].status, 'play');
  assert.equal(again.status, 'away');
});

test('dolu masaya oturulamaz, uyuyan telefonun yerine geçilebilir', () => {
  const { w, net, a, f } = seated();
  a.open(); w.run(200);
  const c = phone(w, net, a.host.code, 'tel-c');
  w.run(500);
  assert.equal(c.status, 'full');
  c.sit({ name: 'Ece', color: 0 }); w.run(3000);
  assert.equal(c.status, 'full'); assert.equal(c.asking, false);
  c.sit(undefined, 1); w.run(3000);
  assert.equal(c.status, 'full', 'yerinde oturan kaldırılmaz');
  f[1].sleep(); w.run(500);
  c.sit(undefined, 1); w.run(1000);
  assert.equal(c.seat, 1); assert.equal(a.people[1].name, 'Can', 'ad ve bakiye kalır');
  f[1].wake(); w.run(1000);
  assert.equal(f[1].status, 'full');
  c.leave(); w.run(500);
  assert.equal(c.status, 'join'); assert.equal(f[1].status, 'join');
});

test('sesi kesilen telefon bağlı değil görünür, masa susarsa telefon fark eder', () => {
  const { w, a, f } = seated();
  a.open(); w.run(200);
  f[1].stop(); w.run(host.AWAY + 2500);
  assert.deepEqual(a.host.seats.map((s) => s.here), [true, false]);
  a.host.stop(); w.run(200);
  assert.equal(f[0].status, 'off');
});

test('masanın saati geri alınsa da telefonlar yeniden bağlanır', () => {
  const { w, net, a, f } = seated();
  a.open(); w.run(200);
  f[0].act('bet', 'n5', 25); w.run(500);
  const kept = a.host.kept(), g = game.restore(a.g);
  a.host.stop(); w.run(50);
  // Masa bir saat geride kalmış bir saatle yeniden açılıyor; 'kapandı' haberi de önce gelmiş
  const late = Object.assign({}, w, { Date: { now: () => w.Date.now() - 3600000 } });
  const again = table(late, net, kept, g);
  w.run(20000);
  assert.deepEqual(f.map((x) => [x.lost, x.status]), [[false, 'play'], [false, 'play']]);
  assert.ok(f[0].act('bet', 'n6', 25)); w.run(3000);
  assert.deepEqual(again.g.bets, { n5: [25, 0], n6: [25, 0] });
});

test('hat geri gelince masa telefonları hemen yeniden bağlı görür', () => {
  const { w, net, a, f } = seated();
  a.open(); w.run(200);
  net.loss = 1; w.run(20000);
  assert.deepEqual(a.host.seats.map((s) => s.here), [false, false]);
  net.loss = 0; a.host.wake(); w.run(200);
  assert.deepEqual(a.host.seats.map((s) => s.here), [true, true]);
  assert.deepEqual(f.map((x) => x.lost), [false, false]);
  // Uykuya geçtiğini söyleyen telefon kendiliğinden geri gelmez
  f[0].sleep(); w.run(8000);
  assert.deepEqual(a.host.seats.map((s) => s.here), [false, true]);
});

test('parmağın yeri seyrek gider, son konum kaybolmaz', () => {
  const { w, a, f } = seated();
  a.open(); w.run(200);
  for (let i = 1; i <= 36; i++) { f[0].point('n' + i); w.run(10); }
  f[0].point(null); w.run(300);
  assert.ok(a.points.length < 9, String(a.points.length));
  assert.deepEqual(a.points.at(-1), [0, null]);
});

test('bozuk ve yabancı mesajlar masayı bozmaz', () => {
  const { w, net, a, f } = seated();
  a.open(); w.run(200);
  const bad = net.link.open({ code: a.host.code, table: false, heard() {} }), rnd = seeded(5);
  const junk = [null, 1, 'x', [], {}, { id: 'tel-a' }, { k: 'moves', id: 'tel-a', l: [[99, 'bet', 'n1', 5]] }, { k: 'sit', id: 'x'.repeat(50) }, { k: 'moves', id: 'tel-a', l: 'x' }, { k: 'sit', id: 'z', p: 7, look: 5 }, { k: 'hello', id: {} }];
  junk.forEach((m) => bad.send(m)); w.run(500);
  const own = { k: 'hello', id: 'tel-b' };
  bad.send(own); w.run(200);
  const odd = [null, -5, 1.5, 1e9, 'n17', '__proto__', {}, [], true];
  for (let i = 1; i < 300; i++) bad.send({ k: 'moves', id: 'tel-b', l: [[i, ['bet', 'undo', 'constructor', 'toString', 'rebuy', 'go', null][Math.floor(rnd() * 7)], odd[Math.floor(rnd() * 9)], odd[Math.floor(rnd() * 9)]], odd[i % 9]] });
  w.run(2000);
  assert.deepEqual(a.g.bets, {});
  assert.deepEqual(a.g.players.map((p) => p.balance), [1000, 1000]);
  assert.ok(f[0].act('bet', 'n1', 5)); w.run(300);
  assert.deepEqual(a.g.bets, { n1: [5, 0] });
});
