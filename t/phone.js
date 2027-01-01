/*
 * Telefon ekranı: masaya oturma, fiş koyma, hazır deme. Oyunu büyük ekran
 * yürütür; burası hamleleri ona yollar (guest.js) ve gelen durumu çizer.
 */
(function (root) {
  'use strict';
  const { rules, game: G, chips: C, tex, link: L, guest, mat } = root.Rulet;
  const KEY = 'rulet-telefon';
  const PATIENCE = 7000;      // masa bu sürede bulunmazsa nedeni söylenir (ms)
  const LIFT = 50;            // sürüklenen fiş parmağın bu kadar üstünde durur
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const fmt = (n) => n.toLocaleString('tr-TR');

  /* ---- bu telefonda kalanlar: kimlik, ad, renk, son masa ---- */
  const mine = (() => {
    let d = null;
    try { d = JSON.parse(root.localStorage.getItem(KEY)); } catch (_) { /* depo kapalı */ }
    d = d && typeof d === 'object' ? d : {};
    const id = typeof d.id === 'string' && /^[0-9a-f]{16}$/.test(d.id) ? d.id : Array.from(root.crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
    return { id, name: String(d.name || '').slice(0, 14), color: C.COLORS[d.color] ? d.color : null, code: L.cleanCode(d.code) };
  })();
  function keep() { try { root.localStorage.setItem(KEY, JSON.stringify(mine)); } catch (_) { /* depo kapalı */ } }

  const board = mat.create($('#board'));
  let table = null, since = 0, page = null, pick = 1, note = null, color = 0, shown = '';

  const nameOf = (p) => table.table.seats[p].name || `${p + 1}. oyuncu`;
  const other = () => table.table.seats[1 - table.seat];

  /* ---- hangi ekran ---- */
  function view() {
    if (!L.supported()) return 'old';
    if (!table || page === 'code') return 'code';
    const s = table.status;
    if (s === 'join') return page !== 'new' && table.table.seats.some((x) => !x.id && x.name) ? 'who' : 'join';
    if (page === 'edit' && (s === 'lobby' || (s === 'play' && table.game))) return 'edit';
    return s === 'play' && !table.game ? 'wait' : s;
  }
  function paint() {
    const v = view(), fresh = v !== shown;
    shown = v;
    document.body.dataset.view = v;
    if (fresh) {
      $$('#talk > *').forEach((el) => el.classList.toggle('on', el.dataset.for === (v === 'edit' ? 'join' : v)));
      if (v !== 'play') drop();
      if (v === 'join' || v === 'edit') openForm(v);
      if (v === 'code') $('#code-error').hidden = true;
      if (v === 'play') { board.layout(); stayAwake(); }
      if (v === 'lobby') stayAwake();
      root.scrollTo(0, 0);
    }
    if (v === 'wait') paintWait();
    else if (v === 'who' || v === 'full') paintPeople(v);
    else if (v === 'join' || v === 'edit') paintForm();
    else if (v === 'lobby') paintLobby();
    else if (v === 'play') paintPlay();
  }

  /* ---- bekleme, seçme ve oturma ekranları ---- */
  function paintWait() {
    const long = Date.now() - since > PATIENCE, code = mine.code.slice(0, 4) + ' ' + mine.code.slice(4);
    $('#wait-text').textContent = !long ? 'Bağlanılıyor…'
      : table.lines ? `${code} kodlu masa yanıt vermiyor. Büyük ekranda oyun açık mı?`
        : 'Bağlantı kurulamadı. İnternetinizi denetleyin, biz denemeyi sürdürüyoruz.';
    $('#wait-code').hidden = !long;
  }
  function coin(el, c, text, size) {
    const d = Math.round(size * Math.min(3, root.devicePixelRatio || 1));
    if (el.dataset.key === c + text + d) return;
    el.dataset.key = c + text + d;
    el.width = el.height = d;
    el.getContext('2d').drawImage(C.face(c, text, d), 0, 0);
  }
  const initial = (name) => name.trim().slice(0, 1).toLocaleUpperCase('tr-TR');
  /* Boş yerler (oyun sürüyorsa adlarıyla) ya da telefonu bağlı olmayanlar */
  function paintPeople(v) {
    const seats = table.table.seats, g = table.game, box = $(`[data-for=${v}] .people`);
    const list = seats.map((s, p) => ({ s, p })).filter(({ s }) => (v === 'who' ? !s.id && s.name : !s.here));
    const key = JSON.stringify([list.map(({ s, p }) => [p, s.name, s.color, g && g.players[p].balance]), table.asking]);
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.replaceChildren(...list.map(({ s, p }) => {
        const b = document.createElement('button'), c = document.createElement('canvas'), n = document.createElement('span');
        b.type = 'button';
        b.disabled = table.asking;
        coin(c, s.color, initial(nameOf(p)), 50);
        n.textContent = nameOf(p);
        b.append(c, n);
        if (g) { const m = document.createElement('small'); m.textContent = fmt(g.players[p].balance); b.append(m); }
        b.onclick = () => { table.sit(undefined, p); };
        return b;
      }));
    }
    if (v === 'who') $('#who-new').hidden = !seats.some((s) => !s.id && !s.name);
    else $('#full-text').textContent = list.length ? 'Telefonu bağlı olmayan birinin yerine geçebilirsiniz:' : 'İki telefon da masada.';
  }
  const taken = () => { const t = table.table; return t.seats.filter((s, p) => s.id && p !== table.seat).map((s) => s.color); };
  function openForm(v) {
    const edit = v === 'edit', s = edit && table.table.seats[table.seat], not = taken();
    $('#join-title').textContent = edit ? 'Adınız ve renginiz' : 'Masaya oturun';
    $('#leave').hidden = !edit;
    $('#name').value = edit ? s.name : mine.name;
    color = edit ? s.color : mine.color !== null ? mine.color : Math.floor(Math.random() * C.COLORS.length);
    while (not.includes(color)) color = (color + 1) % C.COLORS.length;
  }
  function paintForm() {
    const not = taken(), box = $('#colors'), edit = shown === 'edit';
    if (!box.children.length) {
      C.COLORS.forEach((c, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-label', c.name);
        b.style.setProperty('--face', `url(${C.face(i, 0, 120).toDataURL()})`);
        b.onclick = () => { color = i; paintForm(); };
        box.append(b);
      });
    }
    if (not.includes(color)) color = (color + 1) % C.COLORS.length;
    [...box.children].forEach((b, i) => { b.setAttribute('aria-checked', i === color); b.disabled = not.includes(i); });
    coin($('#join-form .coin'), color, initial($('#name').value), 132);
    $('#join-go').disabled = table.asking;
    $('#join-go').textContent = edit ? 'Tamam' : table.asking ? 'Oturuluyor…' : 'Oturun';
  }
  function paintLobby() {
    const s = table.table.seats[table.seat], o = other();
    coin($('[data-for=lobby] .coin'), s.color, initial(nameOf(table.seat)), 132);
    $('#lobby-other').textContent = table.lost ? 'Büyük ekrandan ses gelmiyor. Açık mı?' : o.here ? `${nameOf(1 - table.seat)} da masada.` : 'Öbür telefon bekleniyor.';
  }

  /* ---- oyun ekranı ---- */
  const free = () => shown === 'play' && !table.lost && !table.ready && table.table.phase === 'bet';
  /* Seçili fişe bakiye yetmiyorsa yeten en büyük fiş kullanılır */
  function chip() {
    let i = pick;
    while (i > 0 && table.game.players[table.seat].balance < G.CHIPS[i]) i--;
    return i;
  }
  function tip() {
    const g = table.game, p = table.seat, o = other(), st = G.staked(g, p), all = st + G.staked(g, 1 - p);
    if (table.lost) return table.lines ? 'Büyük ekrandan ses gelmiyor. Açık mı?' : 'Bağlantı koptu, yeniden kuruluyor…';
    if (table.table.phase !== 'bet') return '';
    if (note) return note;
    if (table.ready) {
      if (!all) return 'Masada bahis yok, top atılmaz.';
      if (!o.id || o.ready) return 'Top atılıyor…';
      return o.here ? `Hazırsınız, ${nameOf(1 - p)} bekleniyor.` : `${nameOf(1 - p)}: telefonu bağlı değil.`;
    }
    if (G.broke(g, p)) return 'Fişiniz bitti.';
    if (o.ready) return `${nameOf(1 - p)} hazır, sizi bekliyor.`;
    return st ? 'Bitince “Hazırım” deyin, top atılsın.' : 'Fişinizi seçip masaya dokunun.';
  }
  function say(text) {
    clearTimeout(say.t);
    note = text;
    say.t = setTimeout(() => { note = null; paint(); }, 2200);
    const el = $('#tip');
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    paint();
  }
  function paintPlay() {
    const t = table.table, g = table.game, p = table.seat, me = g.players[p], st = G.staked(g, p), net = G.net(g, p), ready = table.ready, betting = t.phase === 'bet';
    document.body.classList.toggle('lost', table.lost);
    document.body.dataset.phase = betting ? (ready ? 'ready' : 'bet') : t.phase === 'spin' || !t.result ? 'spin' : 'done';
    const c = C.COLORS[me.color].base;
    $('#me i').style.setProperty('--c', c);
    $('#me span').textContent = nameOf(p);
    $('#me').setAttribute('aria-label', `${nameOf(p)}, adı ve rengi değiştir`);
    paintBalance(me.balance);
    $('#line em').textContent = st ? `${fmt(st)} masada` : '';
    $('#line span').textContent = !g.rounds && !net ? '' : net === 0 ? 'başa baş' : net > 0 ? `${fmt(net)} kârda` : `${fmt(-net)} içeride`;
    $('#history').replaceChildren(...g.history.slice(0, 6).map((n) => {
      const li = document.createElement('li');
      li.className = rules.colorOf(n);
      li.textContent = n;
      return li;
    }));
    board.show(g.bets, g.players.map((x) => x.color), p);

    // Fişler
    const now = chip();
    $$('#chips button').forEach((b, i) => {
      coin(b.firstChild, me.color, G.CHIPS[i], 56);
      b.setAttribute('aria-checked', i === now);
      b.disabled = me.balance < G.CHIPS[i];
    });

    // Kararlar: yalnızca o an yapılabilenler görünür
    const o = other(), broke = G.broke(g, p), any = st + G.staked(g, 1 - p) > 0;
    const on = {
      undo: !ready && g.groups[p].length > 0, clear: !ready && st > 0, double: !ready && G.canDouble(g, p), repeat: !ready && G.canRepeat(g, p),
      unready: ready, ready: !ready && any, go: ready && any && o.id && !o.here, rebuy: !ready && broke,
    };
    $$('#acts button').forEach((b) => { b.hidden = !betting || !on[b.dataset.act]; });
    $('[data-act=ready]').textContent = st ? 'Hazırım' : 'Pas geçiyorum';
    $('[data-act=rebuy]').textContent = `${fmt(g.start)} fiş daha alın`;

    paintRound();
    const text = tip();
    if ($('#tip').textContent !== text) $('#tip').textContent = text;
    if (!free()) lift();
  }
  function paintBalance(to) {
    const el = $('#balance'), from = paintBalance.at;
    if (from === to) return;
    paintBalance.at = to;
    cancelAnimationFrame(paintBalance.raf);
    if (from === undefined || document.hidden) { el.textContent = fmt(to); return; }
    const t0 = root.performance.now(), dur = to > from ? 700 : 200;
    (function step(t) {
      const k = Math.min(1, Math.max(0, (t - t0) / dur)), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(k < 1 ? Math.round((from + (to - from) * e) / 5) * 5 : to);
      if (k < 1) paintBalance.raf = requestAnimationFrame(step);
    })(t0);
  }
  /* Top dönerken ve sonuç gelince masanın üstünde duran yazı */
  function paintRound() {
    const t = table.table, r = t.result, p = table.seat, box = $('#round'), key = JSON.stringify([t.phase === 'land' ? 'pay' : t.phase, r, p]);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.hidden = t.phase === 'bet';
    if (box.hidden) return;
    const [big, sum, say2, more] = ['strong', 'b', 'p', 'span'].map((s) => $(s, box));
    if (!r || t.phase === 'spin') {
      box.className = 'wait';
      big.textContent = '';
      sum.textContent = 'Top dönüyor';
      say2.textContent = '';
      more.textContent = 'Gözünüz büyük ekranda olsun.';
      return;
    }
    const win = r.profit[p], q = 1 - p, far = r.profit[q];
    box.className = rules.colorOf(r.number) + (win > 0 ? ' up' : '');
    big.textContent = r.number;
    sum.textContent = !r.staked[p] ? '' : (win > 0 ? '+' : win < 0 ? '−' : '') + fmt(Math.abs(win));
    say2.textContent = !r.staked[p] ? 'Bu el bahsiniz yoktu.' : win > 0 ? 'Kazandınız.' : win < 0 ? 'Bu el olmadı.' : 'Başa baş.';
    more.textContent = !r.staked[q] ? '' : far > 0 ? `${nameOf(q)} ${fmt(far)} kazandı.` : far < 0 ? `${nameOf(q)} ${fmt(-far)} kaybetti.` : `${nameOf(q)} başa baş.`;
    if (root.navigator.vibrate && t.phase === 'land') root.navigator.vibrate(win > 0 ? [30, 60, 30] : 25);
  }

  /* ---- parmak: masaya dokunma ya da fişi sürükleme ---- */
  let finger = null;
  function lift() {
    if (!finger) return;
    if (finger.ghost) finger.ghost.remove();
    finger = null;
    board.light(null);
    table.point(null);
    $('#bubble').hidden = true;
  }
  const drop = () => { if (table) lift(); };
  function aim(x, y) {
    const f = finger, up = f.ghost && f.touch ? LIFT : 0, r = $('#board').getBoundingClientRect();
    const s = board.at(x - r.left, y - up - r.top);
    if (f.ghost) f.ghost.style.transform = `translate(${x - 26}px, ${y - up - 26}px)`;
    if (s !== f.spot) {
      f.spot = s;
      board.light(s);
      table.point(s ? s.id : null);
      const b = $('#bubble');
      b.hidden = !s;
      if (s) {
        const pay = document.createElement('small');
        pay.textContent = rules.payText(s) + ' öder';
        b.replaceChildren(s.label, pay);
      }
    }
    if (s) {
      // Balon parmağın üstünde, ekranın içinde kalır
      const b = $('#bubble'), w = b.offsetWidth, h = b.offsetHeight, W = document.documentElement.clientWidth;
      let top = y - up - h - (f.ghost ? 40 : 46);
      if (top < 4) top = 4;
      b.style.transform = `translate(${Math.max(6, Math.min(W - w - 6, x - w / 2))}px, ${top}px)`;
    }
  }
  function down(e) {
    if (finger || e.button > 0) return;
    const b = e.target.closest('#chips button');
    if (b) {
      if (b.disabled || !free()) return;
      pick = +b.dataset.i;
      paint();
    } else {
      if (!e.target.closest('#board')) return;
      if (!free()) {
        if (table.ready && !table.lost && table.table.phase === 'bet') say('Değiştirmek için önce “Vazgeç” deyin.');
        return;
      }
    }
    finger = { id: e.pointerId, touch: e.pointerType === 'touch', chip: !!b, x: e.clientX, y: e.clientY, spot: null, ghost: null };
    try { (b || $('#board')).setPointerCapture(e.pointerId); } catch (_) { /* eski tarayıcı */ }
    if (!b) aim(e.clientX, e.clientY);
  }
  function move(e) {
    const f = finger;
    if (!f || f.id !== e.pointerId) return;
    if (f.chip && !f.ghost) {
      if (Math.hypot(e.clientX - f.x, e.clientY - f.y) < 9) return;
      f.ghost = document.createElement('canvas');
      f.ghost.className = 'ghost';
      f.ghost.style.width = f.ghost.style.height = '52px';
      coin(f.ghost, table.game.players[table.seat].color, G.CHIPS[chip()], 52);
      document.body.append(f.ghost);
    }
    aim(e.clientX, e.clientY);
  }
  function up(e) {
    const f = finger;
    if (!f || f.id !== e.pointerId) return;
    const s = e.type === 'pointercancel' ? null : f.spot;
    lift();
    if (!s) return;
    const value = G.CHIPS[chip()];
    if (table.act('bet', s.id, value)) { if (root.navigator.vibrate) root.navigator.vibrate(10); } else if (free()) say(`Bakiyeniz ${fmt(value)} fişe yetmiyor.`);
  }

  /* ---- bağlanma ---- */
  function connect(code) {
    if (table) table.stop();
    mine.code = code;
    keep();
    page = null;
    since = Date.now();
    root.history.replaceState(null, '', '#' + code);
    table = guest.create(root, { change: paint, fail: paint }, { code, id: mine.id });
    table.start();
    paint();
  }

  let awake = null;
  function stayAwake() {
    if (awake || document.hidden || !root.navigator.wakeLock || !['play', 'lobby'].includes(shown)) return;
    root.navigator.wakeLock.request('screen').then((l) => { awake = l; l.addEventListener('release', () => { awake = null; }); }).catch(() => {});
  }

  /* Çuha: büyük ekrandaki gibi ortası aydınlık */
  function cloth() {
    const c = $('#cloth'), g = c.getContext('2d'), W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    c.width = W; c.height = H;
    g.fillStyle = g.createPattern(cloth.felt || (cloth.felt = tex.felt()), 'repeat');
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'multiply';
    const light = g.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.hypot(W, H) * 0.62);
    light.addColorStop(0, '#15694a'); light.addColorStop(0.55, '#0d4c37'); light.addColorStop(1, '#062a1f');
    g.fillStyle = light;
    g.fillRect(0, 0, W, H);
  }

  function wire() {
    G.CHIPS.forEach((v, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.i = i;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', `${v} fiş`);
      b.append(document.createElement('canvas'));
      b.onclick = (e) => { if (e.detail === 0 && free()) { pick = i; paint(); } };
      $('#chips').append(b);
    });
    const play = $('#play');
    play.addEventListener('pointerdown', down);
    play.addEventListener('pointermove', move);
    play.addEventListener('pointerup', up);
    play.addEventListener('pointercancel', up);
    $('#acts').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const name = b.dataset.act;
      if (name === 'unready') table.act('ready', false);
      else if (name === 'ready') table.act('ready', true);
      else table.act(name);
    };
    $('#me').onclick = () => { page = 'edit'; paint(); };
    $$('[data-go]').forEach((b) => { b.onclick = () => { page = b.dataset.go; paint(); if (page === 'code') $('#code').focus(); }; });
    $('#who-new').onclick = () => { page = 'new'; paint(); };
    $('#claim').onclick = () => table.claim();

    $('#code').oninput = (e) => { $('#code-error').hidden = true; const c = L.cleanCode(e.target.value); if (c) e.target.value = c.slice(0, 4) + ' ' + c.slice(4); };
    $('#code-form').onsubmit = (e) => {
      e.preventDefault();
      const c = L.cleanCode($('#code').value);
      if (!c) { $('#code-error').hidden = false; $('#code').focus(); return; }
      $('#code').blur();
      connect(c);
    };
    $('#name').oninput = paintForm;
    $('#join-form').onsubmit = (e) => {
      e.preventDefault();
      if (table.asking) return;
      const look = { name: $('#name').value.trim(), color };
      $('#name').blur();
      Object.assign(mine, look);
      keep();
      if (shown === 'edit') { page = null; table.look(look); paint(); } else table.sit(look);
    };
    $('#leave').onclick = () => { page = null; table.leave(); };

    const fit = () => { cloth(); board.layout(); };
    root.addEventListener('resize', () => { cancelAnimationFrame(wire.raf); wire.raf = requestAnimationFrame(fit); });
    document.addEventListener('visibilitychange', () => {
      if (!table) return;
      if (document.hidden) { lift(); table.sleep(); } else { table.wake(); stayAwake(); }
    });
    document.addEventListener('pointerup', () => stayAwake());   // tarayıcı bu izni dokunuş olmadan vermeyebilir
    root.addEventListener('online', () => table && table.wake());
    root.addEventListener('hashchange', () => { const c = L.cleanCode(root.location.hash); if (c && (!table || c !== mine.code)) connect(c); });
    document.addEventListener('touchmove', (e) => { if (!e.target.closest('#talk')) e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    setInterval(() => { if (shown === 'wait' || shown === 'lobby') paint(); }, 1000);
    fit();
  }

  async function boot() {
    if (!L.supported()) { paint(); return; }
    // Masa yazıları doğru yazı tipiyle çizilsin
    const wait = new Promise((r) => setTimeout(r, 4000));
    const fonts = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('40px Limelight', '0ÇİFT'), document.fonts.load('600 20px Jost', 'Aş')]).catch(() => {}) : null;
    const code = L.cleanCode(root.location.hash) || mine.code;
    wire();
    if (code) connect(code); else paint();
    await Promise.race([fonts, wait]);
    board.layout();
    $$('canvas[data-key]').forEach((c) => { delete c.dataset.key; });
    paint();
  }
  root.Rulet.phone = { get table() { return table; }, board };
  boot();
})(window);
