const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../js/rules.js');
const game = require('../js/game.js');

test('teker 0-36 arasındaki her sayıyı bir kez içerir, renkler sırayla değişir', () => {
  assert.deepEqual([...rules.WHEEL].sort((a, b) => a - b), Array.from({ length: 37 }, (_, i) => i));
  assert.equal(rules.RED.size, 18);
  for (let i = 1; i < 36; i++) assert.notEqual(rules.colorOf(rules.WHEEL[i]), rules.colorOf(rules.WHEEL[i + 1]));
});

test('bahis noktalarının sayısı ve ödemeleri Avrupa ruletiyle aynı', () => {
  const count = {}, pay = {};
  for (const s of rules.SPOTS.values()) {
    count[s.kind] = (count[s.kind] || 0) + 1;
    (pay[s.kind] = pay[s.kind] || new Set()).add(s.pay);
  }
  assert.deepEqual(count, { straight: 37, split: 60, street: 14, corner: 23, line: 11, dozen: 3, column: 3, even: 6 });
  const expected = { straight: 35, split: 17, street: 11, corner: 8, line: 5, dozen: 2, column: 2, even: 1 };
  for (const k of Object.keys(expected)) assert.deepEqual([...pay[k]], [expected[k]], k);
  for (const s of rules.SPOTS.values()) assert.ok(rules.payText(s), s.id);
});

test('her bahis noktasında kasanın payı 1/37', () => {
  for (const s of rules.SPOTS.values()) {
    let back = 0;
    for (let n = 0; n <= 36; n++) if (s.nums.includes(n)) back += s.pay + 1;
    assert.equal(back, 36, s.id);
  }
});

test('ikili, dörtlü ve altılılar masada gerçekten komşu sayılardan oluşur', () => {
  const pos = (n) => [Math.ceil(n / 3) - 1, (3 - (n % 3 || 3))];
  for (const s of rules.SPOTS.values()) {
    if (!['split', 'corner', 'street', 'line'].includes(s.kind) || s.nums[0] === 0) continue;
    const p = s.nums.map(pos);
    const w = Math.max(...p.map((x) => x[0])) - Math.min(...p.map((x) => x[0])) + 1;
    const h = Math.max(...p.map((x) => x[1])) - Math.min(...p.map((x) => x[1])) + 1;
    assert.equal(w * h, s.nums.length, s.id);
    assert.equal(new Set(s.nums).size, s.nums.length, s.id);
  }
});

test('her noktanın kendi koordinatına dokununca o nokta bulunur', () => {
  // Telefonda hücreler basık; iki yöndeki pay ayrı
  for (const [e, f] of [[undefined, undefined], [0.34, 0.1], [0.2, 0.24]]) {
    for (const s of rules.SPOTS.values()) assert.equal(rules.spotAt(s.u, s.v, e, f)?.id, s.id);
  }
});

test('masadaki her dokunuş, o hücreyi kapsayan bir bahse denk gelir', () => {
  for (let u = 1.005; u < 13; u += 0.03) {
    for (let v = 0.005; v < 3; v += 0.03) {
      const n = rules.at(Math.floor(u - 1), Math.floor(v));
      const s = rules.spotAt(u, v);
      assert.ok(s && s.nums.includes(n), `${u.toFixed(2)},${v.toFixed(2)} ${n} ${s && s.id}`);
    }
  }
  for (let u = 0; u <= 14; u += 0.05) for (let v = 0; v <= 5; v += 0.05) assert.notEqual(rules.spotAt(u, v), undefined);
  assert.equal(rules.spotAt(-0.1, 1), null);
  assert.equal(rules.spotAt(0.4, 4), null);
});

test('çekiliş her sayıya eşit davranır (ki-kare)', () => {
  const c = new Array(37).fill(0), N = 370000;
  for (let i = 0; i < N; i++) c[rules.draw()]++;
  const chi = c.reduce((s, x) => s + (x - N / 37) ** 2 / (N / 37), 0);
  assert.ok(chi < 80, 'ki-kare ' + chi); // 36 serbestlik derecesi, p < 0.00005
});

test('bir tur: bahis, geri al, ödeme', () => {
  const g = game.create({ names: ['A', 'B'], start: 1000 });
  assert.ok(game.place(g, 0, [['n17', 25]]));
  assert.ok(game.place(g, 0, [['black', 100]]));
  assert.ok(game.place(g, 1, [['red', 500]]));
  assert.ok(game.place(g, 1, [['n17', 5]]));
  assert.equal(g.players[0].balance, 875);
  game.undo(g, 0);
  assert.equal(g.players[0].balance, 975);
  assert.ok(game.place(g, 0, [['black', 100]]));
  game.spin(g, 17);
  assert.equal(game.place(g, 0, [['n1', 5]]), false, 'top dönerken bahis yok');
  assert.equal(game.undo(g, 0), null);
  const r = game.settle(g);
  assert.equal(r.paid[0], 25 * 36 + 200);
  assert.equal(r.profit[0], 25 * 35 + 100);
  assert.equal(g.players[0].balance, 875 + 900 + 200);
  assert.equal(g.players[1].balance, 495 + 180);
  assert.equal(r.profit[1], 180 - 505);
  assert.deepEqual(g.bets, {});
  assert.deepEqual(g.history, [17]);
  assert.equal(game.net(g, 0), 975);
});

test('sonuç ekranında gösterilen kazanç, ödenenle aynıdır', () => {
  const ids = [...rules.SPOTS.keys()];
  for (let n = 0; n <= 36; n++) {
    const g = game.create({ start: 5000 });
    for (let k = 0; k < 12; k++) game.place(g, k % 2, [[ids[(n * 7 + k * 13) % ids.length], 25]]);
    const shown = [0, 1].map((p) => game.worth(g, p, n));
    game.spin(g, n);
    assert.deepEqual(game.settle(g).paid, shown);
  }
});

test('tekrarla ve ikiye katla bakiyeyi aşamaz', () => {
  const g = game.create({ start: 500 });
  game.place(g, 0, [['n5', 100]]);
  game.place(g, 0, [['s5-8', 50]]);
  game.spin(g, 0);
  game.settle(g);
  assert.equal(g.players[0].balance, 350);
  assert.ok(game.repeat(g, 0));
  assert.equal(game.staked(g, 0), 150);
  assert.equal(game.canRepeat(g, 0), false);
  assert.ok(game.double(g, 0));
  assert.equal(game.staked(g, 0), 300);
  assert.equal(g.players[0].balance, 50);
  assert.equal(game.double(g, 0), false);
  assert.equal(game.undo(g, 0).length, 2);
  assert.equal(game.staked(g, 0), 150);
  game.clear(g, 0);
  assert.equal(g.players[0].balance, 350);
  assert.deepEqual(g.bets, {});
});

test('fişi biten yeniden alabilir, net zarar korunur', () => {
  const g = game.create({ start: 500 });
  game.place(g, 1, [['red', 500]]);
  assert.equal(game.broke(g, 1), false, 'fişi masadayken bitmiş sayılmaz');
  game.spin(g, 2);
  game.settle(g);
  assert.ok(game.broke(g, 1));
  assert.ok(game.rebuy(g, 1));
  assert.equal(game.net(g, 1), -500);
  assert.equal(game.rebuy(g, 1), false);
});

test('rastgele 3000 turda hesap tutar: bakiye + masa = önceki + kâr', () => {
  const g = game.create({ start: 100000 });
  const ids = [...rules.SPOTS.keys()];
  for (let i = 0; i < 3000; i++) {
    const before = g.players.map((p) => p.balance);
    for (let k = 0; k < 6; k++) game.place(g, k % 2, [[ids[Math.floor(Math.random() * ids.length)], game.CHIPS[k % 3]]]);
    game.spin(g);
    const r = game.settle(g);
    [0, 1].forEach((p) => assert.equal(g.players[p].balance, before[p] + r.profit[p]));
    [0, 1].forEach((p) => game.broke(g, p) && game.rebuy(g, p));
    assert.ok(g.players.every((p) => p.balance >= 0 && p.balance % 5 === 0));
  }
  assert.equal(g.rounds, 3000);
  assert.equal(g.history.length, 200);
});

test('fişlere bölme tutarı korur', () => {
  for (let a = 5; a < 9000; a += 5) assert.equal(game.breakdown(a).reduce((x, y) => x + y, 0), a);
});

test('kayıt geri yüklenir, bozuk kayıt reddedilir', () => {
  const g = game.create({ names: ['Ayşe', 'Çağrı'], start: 1000 });
  game.place(g, 0, [['c13-17', 25]]);
  game.spin(g, 14);
  const back = game.restore(JSON.parse(JSON.stringify(g)));
  assert.deepEqual(back, g);
  assert.equal(game.settle(back).paid[0], 225);
  assert.equal(game.restore({}), null);
  assert.equal(game.restore(null), null);
  assert.equal(game.restore({ version: 1, players: [{}] }), null);
});
