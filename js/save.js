/*
 * Kayıt. Oyun her hamlede tarayıcıya yazılır. Sayfa Claude'un içinde açıldıysa
 * ayrıca sayfanın veritabanında, yalnızca o kişinin görebildiği bir belgede
 * durur; iPad sayfayı bellekten atsa da oyun kaldığı yerden sürer.
 */
(function (root) {
  'use strict';
  const KEY = 'iki-kisilik-rulet';
  const PAUSE = 1200;      // art arda hamleler tek yazmada toplanır (ms)
  const AGAIN = 5000;      // geçici hatadan sonra bekleme (ms)

  /* win: pencere (testte sahtesi). found(kayıt): uzakta daha yeni bir oyun bulundu */
  function create(win, found) {
    let doc = null, known = false, latest = null, sent = '', dirty = false, writing = false, timer = 0;

    const read = () => { try { return JSON.parse(win.localStorage.getItem(KEY)); } catch (_) { return null; } };
    const newest = () => (latest || read() || { at: 0 }).at || 0;

    function plan(ms) {
      win.clearTimeout(timer);
      timer = win.setTimeout(flush, ms);
    }
    /* Belgeye aynı anda tek yazma gider; uzak kayıt okunmadan hiç yazılmaz. */
    async function flush() {
      if (!doc || !known || !dirty || writing) return;
      writing = true; dirty = false;
      try {
        await doc.set({ at: latest.at, oyun: JSON.stringify(latest) });
      } catch (e) {
        if (e && (e.code === 'unavailable' || e.code === 'resource_exhausted')) { dirty = true; plan(AGAIN); } else doc = null;
        writing = false;
        return;
      }
      writing = false;
      if (dirty) plan(PAUSE);
    }

    async function connect() {
      const claude = win.claude;
      if (!claude || !claude.use) return;
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      const id = user && await user.id();
      if (!db || !id) return;
      doc = db.collection('data/users/' + id).doc('oyun');
      let stop = null;
      stop = doc.onSnapshot((snap) => {
        if (known || snap.metadata.fromCache) return;
        known = true;
        win.setTimeout(() => stop && stop(), 0);
        let far = null;
        try { far = snap.exists ? JSON.parse(snap.data().oyun) : null; } catch (_) { /* okunamayan kayıt yok sayılır */ }
        if (far && far.at > newest()) found(far);
        else if (latest) { dirty = true; plan(0); }
      }, () => { doc = null; });
    }

    return {
      read,
      connect: () => connect().catch(() => { doc = null; }),
      /* now: beklemeden gönder (top atıldı, tur bitti, sayfa gizleniyor) */
      write(data, now) {
        const body = JSON.stringify(data);
        if (body !== sent) {
          sent = body;
          latest = Object.assign({}, JSON.parse(body), { at: Date.now() });
          try { win.localStorage.setItem(KEY, JSON.stringify(latest)); } catch (_) { /* kapalıysa oyun yine oynanır */ }
          dirty = true;
        }
        if (dirty) plan(now ? 0 : PAUSE);
      },
    };
  }

  const api = { create, KEY };
  root.Rulet = root.Rulet || {};
  root.Rulet.save = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
