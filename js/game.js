/*
 * Oyunun durumu: iki oyuncu, bakiyeler, masadaki bahisler ve turlar.
 * Ekranla ilgisi yoktur; app.js bunu çağırır ve sonucu çizer.
 */
(function (root) {
  'use strict';
  const rules = (root.Rulet && root.Rulet.rules) || require('./rules.js');

  const CHIPS = [5, 25, 50, 100, 500];
  const HISTORY = 200;

  const player = (name, color, start) => ({ name, color, balance: start, bought: start, best: 0 });

  function create(opts) {
    const o = opts || {};
    const start = o.start || 1000;
    return {
      version: 1,
      start,
      players: [player(o.names ? o.names[0] : '', o.colors ? o.colors[0] : 0, start),
        player(o.names ? o.names[1] : '', o.colors ? o.colors[1] : 1, start)],
      bets: {},
      groups: [[], []],
      last: [[], []],
      history: [],
      rounds: 0,
      pending: null,
    };
  }

  const staked = (g, p) => Object.values(g.bets).reduce((sum, b) => sum + b[p], 0);
  const net = (g, p) => g.players[p].balance + staked(g, p) - g.players[p].bought;

  function put(g, p, spot, amount) {
    const b = g.bets[spot] || (g.bets[spot] = [0, 0]);
    b[p] += amount;
    g.players[p].balance -= amount;
    if (!b[0] && !b[1]) delete g.bets[spot];
  }

  /* moves: [[nokta, tutar], ...] tek hamle sayılır, "Geri al" hepsini birden alır. */
  function place(g, p, moves) {
    const total = moves.reduce((s, m) => s + m[1], 0);
    if (g.pending !== null || !total || total > g.players[p].balance) return false;
    if (moves.some((m) => !rules.SPOTS.has(m[0]))) return false;
    moves.forEach((m) => put(g, p, m[0], m[1]));
    g.groups[p].push(moves);
    return true;
  }

  function undo(g, p) {
    if (g.pending !== null) return null;
    const moves = g.groups[p].pop();
    if (!moves) return null;
    moves.forEach((m) => put(g, p, m[0], -m[1]));
    return moves;
  }

  const betsOf = (g, p) => Object.keys(g.bets).filter((id) => g.bets[id][p] > 0).map((id) => [id, g.bets[id][p]]);

  function clear(g, p) {
    if (g.pending !== null) return null;
    const moves = betsOf(g, p);
    moves.forEach((m) => put(g, p, m[0], -m[1]));
    g.groups[p] = [];
    return moves.length ? moves : null;
  }

  const sum = (moves) => moves.reduce((s, m) => s + m[1], 0);
  const canRepeat = (g, p) => !staked(g, p) && g.last[p].length > 0 && sum(g.last[p]) <= g.players[p].balance;
  const canDouble = (g, p) => staked(g, p) > 0 && staked(g, p) <= g.players[p].balance;
  const repeat = (g, p) => canRepeat(g, p) && place(g, p, g.last[p].map((m) => m.slice()));
  const double = (g, p) => canDouble(g, p) && place(g, p, betsOf(g, p));

  /* Sayı top atılmadan belirlenir ve kaydedilir; sayfa kapansa bile sonuç değişmez. */
  function spin(g, number) {
    g.pending = number === undefined ? rules.draw() : number;
    return g.pending;
  }

  /* number gelirse oyuncunun masadan alacağı toplam */
  const worth = (g, p, number) => betsOf(g, p).reduce((sum, [id, amount]) => {
    const s = rules.SPOTS.get(id);
    return sum + (s.nums.includes(number) ? amount * (s.pay + 1) : 0);
  }, 0);

  /* Bekleyen sayıya göre ödemeleri yapar ve dökümünü döner. */
  function settle(g) {
    const number = g.pending;
    if (number === null) return null;
    const result = { number, wins: [], losses: [], paid: [0, 0], staked: [staked(g, 0), staked(g, 1)], profit: [0, 0] };
    for (const id of Object.keys(g.bets)) {
      const spot = rules.SPOTS.get(id);
      const won = spot.nums.includes(number);
      g.bets[id].forEach((amount, p) => {
        if (!amount) return;
        if (won) {
          const back = amount * (spot.pay + 1);
          result.wins.push({ p, id, amount, back });
          result.paid[p] += back;
        } else result.losses.push({ p, id, amount });
      });
    }
    for (const p of [0, 1]) {
      const b = betsOf(g, p);
      if (b.length) g.last[p] = b;
      result.profit[p] = result.paid[p] - result.staked[p];
      g.players[p].balance += result.paid[p];
      g.players[p].best = Math.max(g.players[p].best, result.profit[p]);
      g.groups[p] = [];
    }
    g.bets = {};
    g.history.unshift(number);
    g.history.length = Math.min(g.history.length, HISTORY);
    g.rounds += 1;
    g.pending = null;
    return result;
  }

  const broke = (g, p) => g.players[p].balance < CHIPS[0] && !staked(g, p);
  function rebuy(g, p) {
    if (!broke(g, p)) return false;
    g.players[p].balance += g.start;
    g.players[p].bought += g.start;
    return true;
  }

  /* Telefondan adıyla gelen hamle; geçersizse hiçbir şey değişmez ve false döner. */
  const MOVES = { undo, clear, double, repeat, rebuy };
  function play(g, p, name, spot, amount) {
    if (name === 'bet') return CHIPS.includes(amount) && place(g, p, [[spot, amount]]);
    return Object.prototype.hasOwnProperty.call(MOVES, name) && !!MOVES[name](g, p);
  }

  /* Tutarı en az sayıda fişe böler; üstte en küçük fiş durur. */
  function breakdown(amount) {
    const out = [];
    for (const c of [5000, 1000].concat(CHIPS.slice().reverse())) {
      while (amount >= c) { out.push(c); amount -= c; }
    }
    return out;
  }

  /* Kayıttan gelen veriyi doğrular; bozuksa null döner. */
  function restore(data) {
    try {
      if (!data || data.version !== 1 || data.players.length !== 2) return null;
      const g = create({ start: data.start });
      const int = (x) => (Number.isFinite(x) && x >= 0 ? Math.round(x) : 0);
      data.players.forEach((s, p) => {
        const d = g.players[p];
        d.name = String(s.name || '').slice(0, 14);
        d.color = int(s.color) % 6;
        d.balance = int(s.balance);
        d.bought = int(s.bought) || g.start;
        d.best = int(s.best);
      });
      const moves = (list) => (Array.isArray(list) ? list : []).filter((m) => rules.SPOTS.has(m[0]) && m[1] > 0).map((m) => [m[0], int(m[1])]);
      for (const id of Object.keys(data.bets || {})) {
        if (rules.SPOTS.has(id)) g.bets[id] = [int(data.bets[id][0]), int(data.bets[id][1])];
      }
      g.groups = [0, 1].map((p) => (data.groups[p] || []).map(moves));
      g.last = [0, 1].map((p) => moves(data.last[p]));
      g.history = (data.history || []).filter((n) => Number.isInteger(n) && n >= 0 && n <= 36).slice(0, HISTORY);
      g.rounds = int(data.rounds);
      g.pending = Number.isInteger(data.pending) && data.pending >= 0 && data.pending <= 36 ? data.pending : null;
      return g;
    } catch (_) {
      return null;
    }
  }

  const api = { CHIPS, create, restore, place, undo, clear, repeat, double, canRepeat, canDouble, spin, settle, staked, worth, net, broke, rebuy, betsOf, breakdown, play };
  root.Rulet = root.Rulet || {};
  root.Rulet.game = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
