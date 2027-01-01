/*
 * Masa tarafı: telefonların oturduğu iki yer, telefonlardan gelen hamleler ve
 * telefonlara giden durum. Ekranla ilgisi yoktur; oyunu app.js yürütür.
 */
(function (root) {
  'use strict';
  const LINK = (root.Rulet && root.Rulet.link) || require('./link.js');

  const AWAY = 11000;     // bu kadar süre ses çıkmayan telefon bağlı sayılmaz (ms)
  const BEAT = 4000;      // değişiklik olmasa da durum bu aralıkla yinelenir
  const IDLE = 60000;     // hiç telefon duyulmuyorsa yineleme durur
  const HOLD = 700;       // herkes hazır olunca topun atılmasına kadar geçen süre

  const int = (x) => (Number.isInteger(x) && x >= 0 ? x : 0);
  const text = (s, n) => (typeof s === 'string' ? s : '').trim().slice(0, n);

  /*
   * on.view()               { phase, people: [{ name, color }, ...], game, staked, result }
   * on.move(p, ad, a, b)    oyuncunun hamlesi (bet, undo, clear, double, repeat, rebuy)
   * on.look(p, { name, color })   telefondan gelen ad ve renk
   * on.point(p, bahis|null) parmağın o an üstünde durduğu bahis
   * on.spin()               herkes hazır, top atılabilir
   * on.change()             yerler ya da bağlantı değişti
   */
  function create(win, on, kept, link) {
    const L = link || LINK, now = () => win.Date.now(), born = now();
    const code = L.cleanCode(kept && kept.code) || L.newCode();
    const seats = [0, 1].map((p) => {
      const k = (kept && Array.isArray(kept.seats) && kept.seats[p]) || {}, id = typeof k.id === 'string' && k.id ? k.id : null;
      return { id, sid: (id && k.sid) || null, ack: int(k.ack), seen: 0, here: false, ready: false };
    });
    let wire = null, no = 0, queued = 0, pulse = 0, go = 0, last = 0, lately = 0;

    /* ---- telefonlara giden durum ---- */
    function say(phase) {
      if (!wire) return;
      const v = on.view();
      last = now();
      wire.send({
        k: 'table', born, no: ++no, phase: phase || v.phase, game: v.game, result: v.result,
        seats: seats.map((s, p) => ({ id: s.id, sid: s.sid, ack: s.ack, here: s.here, ready: s.ready, name: v.people[p].name, color: v.people[p].color })),
      });
    }
    /* Art arda değişiklikler tek mesajda toplanır */
    function tell() {
      if (wire && !queued) queued = win.setTimeout(() => { queued = 0; say(); }, 30);
    }

    /* ---- hazır durumu ---- */
    function weigh() {
      const v = on.view(), sat = seats.filter((s) => s.id);
      const all = v.phase === 'bet' && v.staked > 0 && sat.length > 0 && sat.every((s) => s.ready);
      if (all && !go) go = win.setTimeout(() => { go = 0; on.spin(); }, HOLD);
      else if (!all && go) { win.clearTimeout(go); go = 0; }
    }

    /* ---- gelenler ---- */
    function come(s) {
      s.seen = now();
      if (!s.here) { s.here = true; on.change(); tell(); }
    }
    function claim(s, from, q) {
      if (s.sid !== from) { s.sid = from; s.ack = int(q); }
    }
    function sit(m, from, had) {
      let p = had;
      if (p < 0 && (m.p === 0 || m.p === 1)) p = !seats[m.p].id || !seats[m.p].here ? m.p : -1;
      else if (p < 0) p = seats.findIndex((s) => !s.id);
      if (p < 0) return;
      const s = seats[p];
      if (s.id !== m.id) Object.assign(s, { id: m.id, sid: null, here: false, ready: false });
      claim(s, from, m.q);
      if (m.look && typeof m.look === 'object') on.look(p, { name: text(m.look.name, 14), color: int(m.look.color) % 6 });
      come(s);
      on.change();
    }
    function run(p, c) {
      const s = seats[p], name = c[1];
      if (name === 'ready') s.ready = !!c[2] && on.view().phase === 'bet';
      else if (name === 'go') { if (s.ready && on.view().staked > 0) on.spin(); }
      else if (!s.ready) on.move(p, name, c[2], c[3]);
    }
    function heard(m, from) {
      if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !m.id || m.id.length > 32) return;
      lately = now();
      const p = seats.findIndex((s) => s.id === m.id), s = seats[p];
      if (m.k === 'sit') sit(m, from, p);
      else if (m.k === 'hello') { if (s) { claim(s, from, m.q); come(s); } }
      else if (s && s.sid === from) {
        if (m.k === 'sleep') { s.here = false; on.change(); } else come(s);
        if (m.k === 'here') return;
        if (m.k === 'point') { on.point(p, typeof m.s === 'string' ? m.s : null); return; }
        if (m.k === 'leave') { Object.assign(s, { id: null, sid: null, ack: 0, here: false, ready: false }); on.change(); }
        // Onaylanmamış hamlelerin hepsi her seferinde baştan gelir; işlenenler atlanır
        if (m.k === 'moves' && Array.isArray(m.l)) {
          for (const c of m.l) if (Array.isArray(c) && Number.isInteger(c[0]) && c[0] > s.ack) { s.ack = c[0]; run(p, c); }
          on.change();
        }
      }
      weigh();
      tell();
    }
    function tick() {
      const t = now(), gone = seats.filter((s) => s.here && t - s.seen > AWAY);
      gone.forEach((s) => { s.here = false; });
      if (gone.length) { on.change(); tell(); } else if (t - last > BEAT && t - lately < IDLE) say();
    }

    return {
      code, seats,
      get open() { return !!wire; },
      get lines() { return wire ? wire.open : 0; },
      start() {
        if (wire) return;
        wire = L.open({ code, table: true, heard, state: (n) => { if (n) say(); on.change(); }, fail: () => on.change() });
        pulse = win.setInterval(tick, 1000);
      },
      /* Fişler yeniden bu ekrandan konacak: telefonlara haber verip hattı kapatır */
      stop() {
        if (!wire) return;
        say('off');
        wire.close(); wire = null;
        win.clearInterval(pulse); win.clearTimeout(queued); win.clearTimeout(go);
        queued = go = 0;
        seats.forEach((s) => { s.here = false; s.ready = false; });
      },
      tell() { weigh(); tell(); },
      /* Top atıldı: hazır işaretleri kalkar */
      round() {
        win.clearTimeout(go); go = 0;
        seats.forEach((s) => { s.ready = false; });
        tell();
      },
      wake() { if (wire) { wire.wake(); tell(); } },
      kept: () => ({ code, seats: seats.map(({ id, sid, ack }) => ({ id, sid, ack })) }),
    };
  }

  const api = { create, AWAY, HOLD };
  root.Rulet = root.Rulet || {};
  root.Rulet.host = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
