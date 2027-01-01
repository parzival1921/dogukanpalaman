/*
 * Ana ekranda telefonla oyun: kare kod, oturanlar ve hazır işaretleri. Masanın
 * telefonlarla konuşması host.js'te, oyunun kendisi app.js'tedir.
 */
(function (root) {
  'use strict';
  const { link: L, host: H, qr, chips: C } = root.Rulet;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const PATIENCE = 8000;    // bu kadar sürede bağlanılamazsa söylenir (ms)

  /* Claude'un içinde ya da başka bir sayfaya gömülüyken dışarıyla bağlantı kurulamaz */
  const able = !root.claude && root.top === root.self && L.supported();
  const address = (code) => new URL('t/', root.location.href.split('#')[0]).href + '#' + code;

  /*
   * on: view, move, look, point, spin (bkz. host.js); ayrıca
   * name(p), pick(nereden), change(), ready(p), show() (ayarları açar)
   */
  function create(on) {
    let host = null, kept = null, late = false, timer = 0, was = [false, false];

    /* ---- kare kod ve adres ---- */
    function draw() {
      const url = address(host.code), code = host.code.slice(0, 4) + ' ' + host.code.slice(4);
      $$('.invite').forEach((box) => {
        $('.qr', box).innerHTML = qr.svg(url);
        const b = document.createElement('b');
        b.textContent = code;
        // Uzun adres yalnızca eğik çizgiden bölünsün
        const parts = url.split('#')[0].split('/').slice(2, -1).flatMap((s) => [s + '/', document.createElement('wbr')]);
        $('.addr', box).replaceChildren('Kamera açmazsa telefona yazın: ', ...parts, b);
      });
    }

    function words() {
      const here = host.seats.filter((s) => s.here).length;
      if (!host.lines) return late ? 'Bağlantı kurulamadı. İnternetinizi denetleyin ya da bu ekranda oynayın.' : 'Bağlantı kuruluyor…';
      if (!here) return 'Telefonlarınızın kamerasını bu koda tutun.';
      return here === 1 ? 'Öbür telefonun kamerasını da bu koda tutun.' : 'İkiniz de masadasınız.';
    }
    function paint() {
      if (!host) return;
      const text = words();
      $$('.invite').forEach((box) => {
        box.classList.toggle('open', host.lines > 0);
        box.classList.toggle('late', late && !host.lines);
        const say = $('.say', box);
        if (say.textContent !== text) say.textContent = text;
        $$('.sat li', box).forEach((li, p) => {
          const s = host.seats[p];
          li.className = s.here ? 'here' : '';
          li.style.setProperty('--c', C.COLORS[on.view().people[p].color].base);
          li.textContent = s.here ? on.name(p) : s.id ? `${on.name(p)}, telefonu bağlı değil` : `${p + 1}. telefon bekleniyor`;
        });
      });
      $$('.seat .state').forEach((b, p) => {
        const s = host.seats[p];
        b.hidden = false;
        b.className = 'state' + (s.here ? (s.ready ? ' ready' : ' idle') : '');
        b.textContent = s.here ? 'Hazır' : s.id ? 'Telefonu bağlı değil' : 'Telefon bağlayın';
      });
    }

    function change() {
      paint();
      host && host.seats.forEach((s, p) => { if (s.ready && !was[p]) on.ready(p); was[p] = s.ready; if (!s.here) on.point(p, null); });
      on.change();
    }

    function open() {
      host = H.create(root, {
        view: on.view, move: on.move, point: on.point, spin: on.spin, change,
        look: (p, look) => on.look(p, look, !!host.seats[1 - p].id),
      }, kept);
      late = false;
      timer = root.setTimeout(() => { late = true; paint(); }, PATIENCE);
      host.start();
      draw();
    }
    function shut() {
      kept = host.kept();
      root.clearTimeout(timer);
      host.stop();
      host = null;
      was = [false, false];
      $$('.seat .state').forEach((b) => { b.hidden = true; });
    }

    $$('.how').forEach((f) => { f.hidden = !able; });
    $$('.how input').forEach((i) => { i.onchange = () => on.pick(i.value); });
    $$('.seat .state').forEach((b) => { b.onclick = () => on.show(); });

    return {
      able,
      get on() { return !!host; },
      /* En az bir telefon masada mı */
      get any() { return !!host && host.seats.some((s) => s.here); },
      /* Saklanan masa kodu ve yerler; oyunla birlikte kaydedilir */
      load(k) { if (!host) kept = k || null; },
      kept: () => (host ? host.kept() : kept),
      use(how) {
        const far = able && how === 'phones';
        document.body.dataset.how = far ? 'phones' : 'here';
        $$('.how input').forEach((i) => { i.checked = i.value === document.body.dataset.how; });
        $$('.invite').forEach((b) => { b.hidden = !far; });
        if (far && !host) open(); else if (!far && host) shut();
        paint();
      },
      /* Üstteki yönlendirme: sıradaki adım ne? */
      hint(staked) {
        const ready = host.seats.findIndex((s) => s.ready), other = host.seats[1 - ready];
        if (!host.lines) return 'Telefonlarla bağlantı kuruluyor…';
        if (!staked) return 'Bahislerinizi telefonunuzdan koyun.';
        if (ready < 0) return 'Bitince telefonunuzdan “Hazırım” deyin.';
        if (other.ready) return 'Bahisler kapanıyor.';
        return other.here ? `${on.name(ready)} hazır, ${on.name(1 - ready)} bekleniyor.` : `${on.name(ready)} hazır.`;
      },
      paint,
      tell() { if (host) host.tell(); },
      round() { if (host) { host.round(); paint(); was = [false, false]; } },
      wake() { if (host) host.wake(); },
    };
  }

  root.Rulet.phones = { create, able, address };
})(window);
