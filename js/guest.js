/*
 * Telefon tarafı: masadan gelen durumu tutar, hamleleri numaralayıp masa
 * onaylayana kadar yineler. Hamle hemen görünsün diye onayı beklemeden gelen
 * durumun üstüne işlenir; son söz her zaman masanındır.
 */
(function (root) {
  'use strict';
  const LINK = (root.Rulet && root.Rulet.link) || require('./link.js');
  const G = (root.Rulet && root.Rulet.game) || require('./game.js');

  const QUIET = 11000;    // masadan bu kadar süre ses çıkmazsa bağlantı kopmuştur (ms)
  const BEAT = 4000;      // "buradayım" aralığı
  const AGAIN = 1200;     // onaylanmayan hamlenin yinelenme aralığı
  const ASK = 2500;       // yanıtsız selamın yinelenme aralığı

  /* o: { code, id }; on.change(): gösterilen bir şey değişti */
  function create(win, on, o, link) {
    const now = () => win.Date.now();
    let wire = null, base = null, game = null, seat = -1, ready = false;
    let q = 0, waiting = [], resend = 0, pulse = 0;
    let at = 0, asked = 0, spoke = 0, mine = false, elsewhere = false, wish = null, awake = true, lost = true, aim = null, aimed = 0, aimer = 0;

    const send = (k, more) => { spoke = now(); return wire.send(Object.assign({ k, id: o.id }, more)); };
    function hello() { asked = now(); send('hello', { q }); }
    function ask() { asked = now(); send('sit', { q, look: wish.look, p: wish.p }); }

    /* ---- hamleler ---- */
    function apply([, name, a, b]) {
      if (name === 'ready') { ready = !!a; return true; }
      if (name === 'go') return ready;
      return !ready && G.play(game, seat, name, a, b);
    }
    function push() {
      win.clearTimeout(resend);
      if (!waiting.length || !awake) return;
      send('moves', { l: waiting.slice(0, 60) });
      resend = win.setTimeout(push, AGAIN);
    }
    /* Masanın son durumu + henüz onaylanmamış hamleler */
    function predict() {
      game = base.game ? G.restore(base.game) : null;
      ready = seat >= 0 && !!base.seats[seat].ready;
      if (game && seat >= 0 && base.phase === 'bet') waiting.forEach(apply);
    }

    function heard(m) {
      if (!m || m.k !== 'table' || !Array.isArray(m.seats) || m.seats.length !== 2) return;
      // Eski mesaj. Masanın saati geri alınmışsa da uzun sessizlikten sonra yeniden dinlenir.
      if (base && (m.born === base.born ? m.no <= base.no : m.born < base.born && !lost)) return;
      base = m; at = now(); lost = false;
      const i = m.seats.findIndex((s) => s && s.id === o.id);
      if (i >= 0 && m.seats[i].sid === wire.me) {
        seat = i; mine = true; elsewhere = false; wish = null;
        waiting = waiting.filter((c) => c[0] > m.seats[i].ack);
        if (!waiting.length) win.clearTimeout(resend);
        // Hat koptuğunda masa bizi gitmiş saymış: hemen ses ver
        if (awake && !m.seats[i].here && now() - spoke > 300) send('here');
      } else {
        seat = -1;
        // Yer bizim ama başka bir oturumun elinde: sayfa yeni açıldıysa geri al, yoksa başka sekmededir
        if (i >= 0 && !(mine && m.seats[i].sid)) { if (now() - asked > 600) hello(); } else if (i >= 0) elsewhere = true;
        else { mine = elsewhere = false; waiting = []; }
        if (wish && i < 0) {
          const taken = (s) => s.id && s.here;
          if (wish.p === undefined ? m.seats.every((s) => s.id) : taken(m.seats[wish.p])) wish = null;
        }
      }
      predict();
      on.change();
    }

    function tick() {
      if (!awake) return;
      const t = now(), was = lost;
      lost = !base || t - at > QUIET;
      if (wire.open) {
        if (wish) { if (t - asked > ASK) ask(); } else if (lost && t - asked > ASK) hello();
        if (seat >= 0 && t - spoke > BEAT) send('here');
      }
      if (was !== lost) on.change();
    }

    return {
      get table() { return base; },
      get game() { return game; },
      get seat() { return seat; },
      get ready() { return ready; },
      get lost() { return lost; },
      get asking() { return !!wish; },
      get lines() { return wire ? wire.open : 0; },
      /* wait: masa bekleniyor, off: fişler masadan konuyor, away: başka sekmede, join, full, lobby, play */
      get status() {
        if (!base) return 'wait';
        if (base.phase === 'off') return 'off';
        if (elsewhere) return 'away';
        if (seat >= 0) return base.phase === 'lobby' ? 'lobby' : 'play';
        if (base.seats.some((s) => s.id === o.id)) return 'wait';
        return base.seats.some((s) => !s.id) ? 'join' : 'full';
      },
      start() {
        if (wire) return;
        wire = (link || LINK).open({
          code: o.code, table: false, heard,
          state: (n) => { if (n && awake) { if (wish) ask(); else hello(); push(); } on.change(); },
          fail: () => on.fail && on.fail(),
        });
        pulse = win.setInterval(tick, 1000);
      },
      stop() { if (wire) { win.clearInterval(pulse); win.clearTimeout(resend); win.clearTimeout(aimer); wire.close(); wire = null; } },
      /* look: { name, color }; p verilirse yalnızca o yer */
      sit(look, p) { wish = { look, p }; ask(); on.change(); },
      look(look) { if (seat >= 0) send('sit', { q, look }); },
      leave() { if (seat >= 0) send('leave'); },
      claim() { mine = elsewhere = false; hello(); },
      act(name, a, b) {
        if (!game || seat < 0 || lost || base.phase !== 'bet') return false;
        const c = [q + 1, name];
        if (a !== undefined) c.push(a);
        if (b !== undefined) c.push(b);
        if (!apply(c)) return false;
        q += 1;
        waiting.push(c);
        push();
        on.change();
        return true;
      },
      /* Parmağın üstündeki bahis masada da yansın; yalnızca değişince, seyrek gider */
      point(id) {
        if (seat < 0) { aim = null; return; }
        if (id === aim) return;
        aim = id;
        if (aimer) return;
        aimer = win.setTimeout(() => { aimer = 0; aimed = now(); if (wire) send('point', { s: aim }); }, Math.max(0, 90 - (now() - aimed)));
      },
      sleep() { awake = false; win.clearTimeout(resend); if (wire && seat >= 0) send('sleep'); },
      wake() { awake = true; if (wire) { wire.wake(); mine = elsewhere = false; if (wire.open) { hello(); push(); } } },
    };
  }

  const api = { create, QUIET };
  root.Rulet = root.Rulet || {};
  root.Rulet.guest = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
