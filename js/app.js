/*
 * Uygulama: dokunuşlar, turların akışı, arayüz ve kayıt. Fişler bu ekrandan ya da
 * telefonlardan konur (phones.js); ikisi de aynı oyunu yürütür.
 */
(function (root) {
  'use strict';
  const { rules, game: G, chips: C } = root.Rulet;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const fmt = (n) => n.toLocaleString('tr-TR');

  const sound = root.Rulet.sound.create();
  const prefs = { sound: true, voice: false, how: null };
  let view = null, g = null, active = { p: 0, i: 1 }, busy = false, started = false, result = null;
  const fingers = new Map(), looks = [0, 1];
  const shown = [0, 0];

  /* ---- kayıt ---- */
  const store = root.Rulet.save.create(root, (d) => { if (!started) adopt(d); });
  const state = () => ({ game: g, prefs, active, phones: phones.kept() });
  function save(now) { if (started || phones.on) store.write(state(), now); }
  /* Kayıttaki oyunu açılış ekranında sunar */
  function adopt(d) {
    if (!d) return;
    Object.assign(prefs, d.prefs);
    phones.load(d.phones);
    g = G.restore(d.game);
    if (g) {
      if (d.active && d.active.i >= 0 && d.active.i < G.CHIPS.length) active = { p: d.active.p ? 1 : 0, i: d.active.i };
      g.players.forEach((q, p) => { looks[p] = q.color; const el = $('#name' + p); el.value = el.value || q.name; });
      if (looks[0] === looks[1]) looks[1] = (looks[0] + 1) % C.COLORS.length;
    }
    offer();
    if (view) { applyPrefs(); recolor(); view.restOn(g && g.history.length ? g.history[0] : 17); layout(); }
  }

  const person = (p) => (started ? g.players[p] : { name: $('#name' + p).value.trim(), color: looks[p] });
  const nameOf = (p) => person(p).name || `${p + 1}. oyuncu`;
  const seat = (p) => $(`.seat[data-p="${p}"]`);

  /* ---- telefonlar: gelen hamleler ve giden durum ---- */
  /* Telefondaki parmağın üstünde durduğu bahis bu ekranda da yanar; haber kesilirse söner */
  function point(p, id) {
    const key = 'tel' + p, spot = (!busy && started && rules.SPOTS.get(id)) || null, had = fingers.get(key);
    if (had) { clearTimeout(had.t); fingers.delete(key); }
    if (spot) fingers.set(key, { kind: 'phone', spot, t: setTimeout(() => point(p), 5000) });
    if (had || spot) { preview(); if (!fingers.size) rest(); }
  }
  const PHASE = { title: 'lobby', bet: 'bet', spin: 'spin', pay: 'pay' };
  const phones = root.Rulet.phones.create({
    name: nameOf,
    view: () => ({
      phase: result && document.body.classList.contains('landed') ? 'land' : PHASE[document.body.dataset.mode],
      people: [0, 1].map((p) => ({ name: person(p).name, color: person(p).color })),
      staked: started ? G.staked(g, 0) + G.staked(g, 1) : 0,
      // Çekilen sayı top durana kadar yalnızca bu ekranda durur
      game: started ? Object.assign({}, g, { pending: null, history: g.history.slice(0, 12) }) : null,
      result,
    }),
    move(p, name, id, amount) {
      if (busy || !started) return;
      if (name === 'bet') { if (G.play(g, p, name, id, amount)) view.place(p, id, amount); }
      else if (Object.prototype.hasOwnProperty.call(acts, name)) acts[name](p);
      after();
    },
    look(p, look, met) {
      const other = looks[1 - p], free = (c, not) => (c === not ? (c + 1) % C.COLORS.length : c);
      if (met) looks[p] = free(look.color, other);
      else { looks[p] = look.color; looks[1 - p] = free(other, look.color); }
      $('#name' + p).value = look.name;
      if (started) g.players[p].name = look.name;
      if (view) recolor();
      if (!started) sound.chip(p);
    },
    point,
    spin: () => spin(),
    ready: () => { sound.tap(); },
    change() {
      if (!started) offer(); else if (!fingers.size && !(info.until > Date.now())) hint();
      save();
    },
    show: () => openMenu(),
    pick(how) {
      prefs.how = how;
      sound.unlock();
      phones.use(how);
      store.write(state());
      stayAwake();
      layout();
      if (started) { render(true); hint(); } else offer();
    },
  });

  /* ---- yerleşim ---- */
  function layout() {
    const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    if (!view || !W || !H) return;
    const phone = W < 600, wide = W / H >= 21 / 20, far = phones.on;
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    const board = rect($('#board')), hub = rect($('#hub'));
    const o = { w: W, h: H, dpr: Math.min(root.devicePixelRatio || 1, quality), vertical: phone };

    let table = { x: board.x, y: board.y + 4, w: board.w, h: board.h - 8 };
    if (wide) table.h = Math.min(table.h, H * 0.5);
    let wheel;
    if (phone) wheel = { x: W / 2, y: H + W * 0.75, r: W * 0.62 };
    else if (wide) {
      const y = H - Math.max(66, H * 0.085), bottom = table.y + table.h;
      wheel = { x: W / 2, y, r: Math.min(hub.w / 2 - 2, y - bottom - 6) };
    } else wheel = { x: W / 2, y: hub.y + hub.h / 2, r: Math.min(hub.w / 2 - 6, hub.h / 2 - 8) };
    o.table = table; o.wheel = wheel;

    const top = wide ? 0.09 : 0.2;
    o.spin = { x: 6, y: H * top, w: W - 12, h: H * (1 - top) - (wide ? 6 : H * 0.17) };
    const go = rect($('.go'));
    o.title = wide
      ? { rect: { x: W * 0.456, y: H * 0.06, w: W * 0.8, h: H * 1.1 }, e: 34, az: 32, grow: 1.05, table: true }
      : { rect: { x: -W * 0.16, y: Math.max(H * 0.5, go.y + go.h - W * 0.05), w: W * 1.32, h: H * 0.62 }, e: phone ? 52 : 36, az: 24, grow: 1.02, table: false };

    o.trays = [0, 1].map((p) => $$('.tray button', seat(p)).map((b) => {
      // Telefonla oynanırken fişler oyuncunun oturduğu kenardan gelir
      if (far) { const s = rect(seat(p)); return { x: p ? W + 44 : -44, y: s.y + s.h * 0.4, r: 27, hidden: true }; }
      const r = rect(b), hidden = !r.w || (phone && !seat(p).classList.contains('on'));
      return hidden ? { x: -999, y: H + 999, r: 20, hidden } : { x: r.x + r.w / 2, y: r.y + r.h * 0.52, r: Math.min(r.w * 0.445, r.h * 0.44) };
    }));
    // Açılıştaki fiş kümeleri: formun bittiği yere göre; sığmıyorsa görünmez
    const edge = Math.max(...$$('.go button').map((b) => { const r = rect(b); return r.x + r.w; }));
    if (wide) {
      const room = H - go.y - go.h - 22, d = Math.min(H * 0.112, room / 1.65), y = go.y + go.h + 22 + d * 1.15;
      o.title.pile = [{ x: go.x + d * 1.9, y, d }, { x: go.x + d * 3.95, y: y + d * 0.42, d }];
      o.title.piles = d > 40;
    } else {
      const d = Math.min(74, W * 0.09), y = go.y + go.h + 8 - (far ? d * 0.8 : 0);
      o.title.pile = [{ x: W * 0.67, y, d }, { x: W * 0.9, y: y + 18, d }];
      o.title.piles = !phone && edge + 10 < W * 0.67 - d * 1.55;
    }
    view.layout(o);

    const spin = $('#spin'), zone = $('#wheelzone');
    const d = phone ? 84 : Math.max(96, Math.min(132, wheel.r * 0.42));
    spin.style.width = spin.style.height = d + 'px';
    spin.style.fontSize = Math.round(d * 0.265) + 'px';
    spin.style.left = wheel.x + 'px';
    spin.style.top = (!phone ? wheel.y : far ? H - d * 0.68 : rect($('.seat.on .tray')).y - d * 0.58) + 'px';
    Object.assign(zone.style, { left: wheel.x - wheel.r + 'px', top: wheel.y - wheel.r + 'px', width: wheel.r * 2 + 'px', height: wheel.r * 2 + 'px' });
  }

  /* ---- arayüz ---- */
  function info(html, ms) {
    const el = $('#info');
    clearTimeout(info.t);
    el.replaceChildren(...[].concat(html));
    info.until = ms ? Date.now() + ms : 0;
    if (ms) info.t = setTimeout(hint, ms);
  }
  function hint() {
    if (!g || busy) return;
    const any = G.staked(g, 0) + G.staked(g, 1) > 0;
    if (phones.on) info(phones.hint(any));
    else info(any ? 'Hazırsanız çevirin ya da tekeri parmağınızla savurun.' : 'Fişinizi masaya sürükleyin ya da fişi seçip masaya dokunun.');
  }
  const bold = (s) => { const b = document.createElement('b'); b.textContent = s; return b; };

  function paintBalance(p, instant) {
    const to = g.players[p].balance, el = $('.balance', seat(p));
    if (instant || shown[p] === to) { shown[p] = to; el.textContent = fmt(to); return; }
    const from = shown[p];
    shown[p] = to;
    view.tween(to > from ? 0.7 : 0.25, (k) => { if (shown[p] === to) el.textContent = fmt(Math.round((from + (to - from) * k) / 5) * 5); }, { done: () => { if (shown[p] === to) el.textContent = fmt(to); } });
  }
  function render(instant) {
    for (const p of [0, 1]) {
      const s = seat(p), d = g.players[p], st = G.staked(g, p), net = G.net(g, p);
      s.style.setProperty('--c', C.COLORS[d.color].base);
      s.classList.toggle('on', active.p === p);
      $('.name span', s).textContent = nameOf(p);
      $('.name', s).setAttribute('aria-label', `${nameOf(p)}, adı ve fiş rengini değiştir`);
      paintBalance(p, instant);
      const line = $('.line', s), parts = [];
      if (st) { const e = document.createElement('em'); e.textContent = `${fmt(st)} masada`; parts.push(e, ' · '); }
      if (g.rounds || net) parts.push(net === 0 ? 'başa baş' : net > 0 ? `${fmt(net)} kârda` : `${fmt(-net)} içeride`);
      else if (st) parts.pop();
      line.replaceChildren(...parts);
      const broke = G.broke(g, p);
      const on = { undo: g.groups[p].length > 0, clear: st > 0, double: G.canDouble(g, p), repeat: G.canRepeat(g, p), rebuy: broke };
      $$('.acts button', s).forEach((b) => { b.hidden = !on[b.dataset.act]; });
      $('[data-act=rebuy]', s).textContent = `${fmt(g.start)} fiş daha al`;
      $$('.tray button', s).forEach((b, i) => { b.disabled = d.balance < G.CHIPS[i]; b.setAttribute('aria-pressed', active.p === p && active.i === i); });
      view.setTray(p, d.balance);
    }
    paintHistory();
    phones.paint();
  }
  function paintHistory() {
    $('#history').replaceChildren(...g.history.slice(0, 18).map((n) => {
      const li = document.createElement('li');
      li.className = rules.colorOf(n);
      li.textContent = n;
      li.setAttribute('aria-label', `${n} ${rules.COLOR_NAME[rules.colorOf(n)]}`);
      return li;
    }));
  }

  /* ---- bahis ---- */
  function select(p, i) {
    const moved = active.p !== p;
    active = { p, i };
    view.select(p, i);
    if (moved) { render(); if (document.documentElement.clientWidth < 600) layout(); } else $$('.tray button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.p === p && +b.dataset.i === i));
  }
  function refuse(p, text) {
    const s = seat(p);
    s.classList.remove('shake'); void s.offsetWidth; s.classList.add('shake');
    sound.no();
    info([text], 1900);
  }
  function bet(p, id, amount, from) {
    if (busy) return false;
    if (!G.place(g, p, [[id, amount]])) { refuse(p, `${nameOf(p)}: bakiye ${fmt(amount)} fişe yetmiyor.`); return false; }
    view.place(p, id, amount, { from });
    after();
    return true;
  }
  function after() { render(); save(); phones.tell(); if (!fingers.size) hint(); view.prepare(); }

  const acts = {
    undo(p) { const m = G.undo(g, p); if (m) view.take(p, m); },
    clear(p) { const m = G.clear(g, p); if (m) view.take(p, m); },
    double(p) { const m = G.betsOf(g, p); if (G.double(g, p)) m.forEach(([id, a], i) => view.place(p, id, a, { delay: Math.min(0.4, i * 0.05) })); },
    repeat(p) { const m = g.last[p].slice(); if (G.repeat(g, p)) m.forEach(([id, a], i) => view.place(p, id, a, { delay: Math.min(0.4, i * 0.05) })); },
    rebuy(p) { if (G.rebuy(g, p)) sound.sweep(3); },
  };

  /* ---- parmaklar: her parmak ayrı bir fiş taşıyabilir ---- */
  function spotUnder(x, y) {
    const q = view.board(x, y);
    return rules.spotAt(q.u, q.v);
  }
  function preview() {
    const lit = {};
    let last = null;
    for (const f of fingers.values()) {
      if (!f.spot) continue;
      last = f;
      f.spot.nums.forEach((n) => { lit['n' + n] = 0.46; });
      if (!f.spot.id.startsWith('n')) lit[f.spot.id] = 0.46;
    }
    view.table.highlight(lit);
    if (last) info([last.spot.label, bold(rules.payText(last.spot) + ' öder')]);
    else if (fingers.size) info('');
  }
  function lift(e) { return e.pointerType === 'touch' ? 46 : 0; }

  function down(e) {
    if (e.button > 0 || !started) return;
    sound.unlock();
    if (busy) return;
    const chip = e.target.closest('.tray button');
    if (chip) {
      const p = +chip.dataset.p, i = +chip.dataset.i;
      if (chip.disabled) return;
      if (active.p !== p || active.i !== i) sound.tap();
      select(p, i);
      fingers.set(e.pointerId, { kind: 'chip', p, i, x: e.clientX, y: e.clientY, spot: null, actor: null });
      hold(e, chip);
    } else if (e.target.id === 'board') {
      fingers.set(e.pointerId, { kind: 'tap', p: active.p, i: active.i, spot: spotUnder(e.clientX, e.clientY) });
      hold(e, e.target);
      preview();
    } else if (e.target.id === 'wheelzone' && view.grab(e.clientX, e.clientY)) {
      fingers.set(e.pointerId, { kind: 'wheel' });
      hold(e, e.target);
    }
  }
  function hold(e, el) { try { el.setPointerCapture(e.pointerId); } catch (_) { /* eski tarayıcı */ } }

  function move(e) {
    const f = fingers.get(e.pointerId);
    if (!f) {
      // Fareyle gezinirken de önizleme
      if (e.pointerType === 'mouse' && e.target.id === 'board' && started && !busy) {
        const s = spotUnder(e.clientX, e.clientY);
        if (s !== move.over) { move.over = s; fingers.set('hover', { kind: 'hover', spot: s }); preview(); fingers.delete('hover'); if (!s) hint(); }
      } else if (move.over) { move.over = null; view.table.highlight({}); hint(); }
      return;
    }
    if (f.kind === 'wheel') { view.drag(e.clientX, e.clientY); return; }
    const x = e.clientX, y = e.clientY;
    let changed = false;
    if (f.kind === 'chip') {
      if (!f.actor) {
        if (Math.hypot(x - f.x, y - f.y) < 9) return;
        f.actor = view.chips.spawn(f.p, G.CHIPS[f.i], 1);
        f.grow = view.trays[f.p][f.i].actor.scale;
        view.tween(0.2, (k) => { if (f.actor) { f.actor.scale = f.grow + (1.12 - f.grow) * k; f.actor.touch(); } });
      }
      const up = lift(e);
      f.actor.pos.copy(view.above(x, y - up, 0.5));
      f.actor.touch();
      const s = spotUnder(x, y - up);
      changed = s !== f.spot; f.spot = s;
    } else {
      const s = spotUnder(x, y);
      changed = s !== f.spot; f.spot = s;
    }
    if (changed) preview();
  }

  function up(e) {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    fingers.delete(e.pointerId);
    sound.unlock();
    const cancel = e.type === 'pointercancel';
    if (f.kind === 'wheel') {
      const w = view.release();
      if (w && !cancel) spin(-w);
      return;
    }
    if (f.actor) {
      const from = f.actor.pos.clone();
      f.actor.remove(); f.actor = null;
      if (f.spot && !cancel) bet(f.p, f.spot.id, G.CHIPS[f.i], from);
    } else if (f.kind === 'tap' && f.spot && !cancel) bet(f.p, f.spot.id, G.CHIPS[f.i]);
    preview();
    if (!fingers.size && !cancel) rest();
  }
  const rest = () => setTimeout(() => { if (!fingers.size && !busy) hint(); }, 900);

  /* ---- tur ---- */
  let side = 1;
  function spin(dir) {
    if (busy || !started) return;
    busy = true;
    sound.unlock();
    side = dir || -side;
    const number = G.spin(g);
    result = null;
    save(true);
    stayAwake();
    fingers.forEach((f) => f.actor && f.actor.remove());
    fingers.clear();
    if ($('#menu').open) $('#menu').close();
    view.table.highlight({});
    view.mark(null);
    document.body.dataset.mode = 'spin';
    phones.round();
    info('Bahisler kapandı.');
    sound.speak('Bahisler kapandı');
    view.go('spin', 1.25);
    view.spin(number, side, { drop() { info(''); document.body.classList.add('near'); }, land: () => land(number) });
  }

  function describe(n) {
    if (n === 0) return 'Yeşil';
    return `${rules.COLOR_NAME[rules.colorOf(n)]}, ${n % 2 ? 'tek' : 'çift'}, ${n < 19 ? '1–18' : '19–36'}`;
  }
  function land(number) {
    const el = $('#result'), staked = [0, 1].map((p) => G.staked(g, p));
    result = { number, staked, profit: staked.map((x, p) => G.worth(g, p, number) - x) };
    el.className = rules.colorOf(number);
    $('strong', el).textContent = number;
    $('span', el).textContent = describe(number);
    $('ul', el).replaceChildren(...[0, 1].filter((p) => staked[p] > 0).map((p) => {
      const li = document.createElement('li'), win = result.profit[p];
      li.style.setProperty('--c', C.COLORS[g.players[p].color].base);
      li.className = win > 0 ? 'up' : '';
      li.textContent = `${nameOf(p)} ${win > 0 ? '+' : win < 0 ? '−' : ''}${fmt(Math.abs(win))}`;
      return li;
    }));
    el.hidden = false;
    document.body.classList.add('landed');
    phones.tell();
    sound.speak(`${number}, ${rules.COLOR_NAME[rules.colorOf(number)].toLowerCase()}`);
    view.later(1.75, () => settle(number));
  }
  function settle(number) {
    const r = G.settle(g);
    save(true);
    document.body.dataset.mode = 'pay';
    document.body.classList.remove('near', 'landed');
    phones.tell();
    view.go('bet', 1.1);
    view.later(0.35, () => { $('#result').hidden = true; paintHistory(); });
    view.later(0.95, () => {
      view.mark(number);
      view.table.highlight({ ['n' + number]: 0.6 });
      const staked = r.staked[0] + r.staked[1];
      if (!staked) info([`${number} geldi. Bahis yoktu.`]);
      else info([0, 1].filter((p) => r.staked[p]).map((p) => {
        const s = document.createElement('span');
        s.textContent = r.profit[p] > 0 ? `${nameOf(p)} ${fmt(r.profit[p])} kazandı. ` : r.profit[p] < 0 ? `${nameOf(p)} ${fmt(-r.profit[p])} kaybetti. ` : `${nameOf(p)} başa baş. `;
        return s;
      }));
      const top = Math.max(...r.profit.map((x, p) => (r.staked[p] ? x / r.staked[p] : 0)));
      if (Math.max(...r.profit) > 0) view.later(r.losses.length ? 0.9 : 0.4, () => sound.win(top >= 8 ? 3 : top >= 2 ? 2 : 1));
      view.payout(r, () => {
        busy = false;
        view.sync(g.bets);
        view.table.highlight({});
        document.body.dataset.mode = 'bet';
        render();
        phones.tell();
        view.prepare();
        info.t = setTimeout(hint, staked ? 2600 : 900);
      }, (p) => paintBalance(p));
    });
  }

  /* ---- oyuncu renkleri ---- */
  let faces = [];
  function paintColors() {
    $$('.colors').forEach((box) => {
      const p = +box.dataset.p;
      if (!box.children.length) {
        C.COLORS.forEach((c, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.setAttribute('role', 'radio');
          b.setAttribute('aria-label', c.name);
          b.style.setProperty('--face', `url(${faces[i]})`);
          b.onclick = () => { if (looks[1 - p] !== i) { looks[p] = i; sound.unlock(); sound.chip(p); recolor(); } };
          box.append(b);
        });
      }
      [...box.children].forEach((b, i) => { b.setAttribute('aria-checked', looks[p] === i); b.disabled = looks[1 - p] === i; });
    });
  }
  function recolor() {
    view.setColors(looks[0], looks[1]);
    paintColors();
    if (g) { g.players.forEach((d, p) => { d.color = looks[p]; }); if (started) { render(true); save(); } }
    phones.paint();
    phones.tell();
  }

  /* ---- açılış ve menü ---- */
  function begin(fresh) {
    const names = [$('#name0').value.trim(), $('#name1').value.trim()];
    if (fresh) g = G.create({ names, colors: looks, start: +$('input[name=stake]:checked').value });
    else g.players.forEach((d, p) => { d.name = names[p]; d.color = looks[p]; });
    if (document.activeElement) document.activeElement.blur();
    root.scrollTo(0, 0);
    sound.unlock();
    started = true;
    result = null;
    document.body.dataset.mode = 'bet';
    if (g.pending !== null) {
      const n = g.pending, r = G.settle(g);
      result = { number: n, staked: r.staked, profit: r.profit };
      info([`Yarım kalan turda ${n} geldi. `, r.profit.map((x, p) => (r.staked[p] ? `${nameOf(p)} ${x >= 0 ? '+' : '−'}${fmt(Math.abs(x))}` : '')).filter(Boolean).join(', ')], 5000);
    } else hint();
    if (fresh || !g.players[active.p]) active = { p: 0, i: 1 };
    view.sync(g.bets);
    if (g.history.length) view.restOn(g.history[0]);
    render(true);
    view.select(active.p, active.i);
    layout();
    view.go('bet', 1.5);
    save(true);
    phones.tell();
    stayAwake();
    view.prepare();
  }

  function openMenu(p) {
    if (busy) return;
    $('#edit0').value = g.players[0].name; $('#edit1').value = g.players[1].name;
    $('#confirm').hidden = true; $('#btn-new').hidden = false;
    paintStats();
    $('#menu').showModal();
    if (p !== undefined) $('#edit' + p).focus(); else $('#menu-close').focus();
  }
  function paintStats() {
    const h = g.history, box = $('#stats');
    box.hidden = h.length < 5;
    if (box.hidden) return;
    const count = (c) => h.filter((n) => rules.colorOf(n) === c).length;
    $$('.split b', box).forEach((b, i) => {
      const n = count(['red', 'zero', 'black'][i]);
      b.style.flexGrow = n; b.textContent = n; b.hidden = !n;
    });
    const freq = {};
    h.forEach((n) => { freq[n] = (freq[n] || 0) + 1; });
    const max = Math.max(...Object.values(freq)), hot = Object.keys(freq).filter((n) => freq[n] === max);
    $('p', box).textContent = `Son ${h.length} turun renkleri.` + (max > 1 && hot.length < 5 ? ` En çok gelen: ${hot.join(', ')} (${max} kez).` : '');
  }

  function wire() {
    const hud = $('#hud');
    $$('.tray').forEach((t, p) => {
      G.CHIPS.forEach((v, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.dataset.p = p; b.dataset.i = i;
        b.setAttribute('aria-label', `${p + 1}. oyuncu, ${v} fiş`);
        b.onclick = (e) => { if (e.detail === 0 && !busy) select(p, i); };
        t.append(b);
      });
    });
    hud.addEventListener('pointerdown', down);
    hud.addEventListener('pointermove', move);
    hud.addEventListener('pointerup', up);
    hud.addEventListener('pointercancel', up);
    $$('.acts').forEach((box, p) => box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || busy) return;
      sound.tap();
      acts[b.dataset.act](p);
      after();
    }));
    $$('.name').forEach((b, p) => { b.onclick = () => openMenu(p); });
    $('#spin').onclick = () => spin();
    $('#hurry').onclick = () => view.hurry();

    $('#btn-sound').onclick = () => { sound.unlock(); prefs.sound = !prefs.sound; applyPrefs(); sound.tap(); save(); };
    const full = $('#btn-full'), el = document.documentElement;
    const request = el.requestFullscreen || el.webkitRequestFullscreen, standalone = root.navigator.standalone || root.matchMedia('(display-mode: standalone)').matches;
    full.hidden = !request || !(document.fullscreenEnabled || document.webkitFullscreenEnabled) || standalone;
    full.onclick = () => {
      try {
        const now = document.fullscreenElement || document.webkitFullscreenElement;
        const r = now ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : request.call(el);
        if (r && r.catch) r.catch(() => { full.hidden = true; });
      } catch (_) { full.hidden = true; }
    };

    const menu = $('#menu');
    $('#btn-menu').onclick = () => openMenu();
    $('#menu-close').onclick = () => menu.close();
    menu.addEventListener('click', (e) => { if (e.target === menu) menu.close(); });
    menu.addEventListener('close', () => { root.scrollTo(0, 0); hint(); });
    [0, 1].forEach((p) => {
      $('#edit' + p).oninput = (e) => { g.players[p].name = e.target.value.trim(); render(); save(); phones.tell(); };
      $('#edit' + p).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
    });
    $('#voice-row').hidden = !sound.canSpeak();
    $('#voice').onchange = (e) => { prefs.voice = e.target.checked; applyPrefs(); save(); sound.speak('Bahislerinizi yapın'); };
    $('#btn-new').onclick = () => { $('#confirm').hidden = false; $('#btn-new').hidden = true; };
    $('#btn-new-no').onclick = () => { $('#confirm').hidden = true; $('#btn-new').hidden = false; };
    $('#btn-new-yes').onclick = () => { menu.close(); toTitle(); };

    $('#start').addEventListener('submit', (e) => { e.preventDefault(); if (view) begin(true); });
    $('#name0').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#name1').focus(); } };
    $('#name1').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
    $('#btn-resume').onclick = () => { if (view && g) begin(false); };

    root.addEventListener('resize', () => { cancelAnimationFrame(layout.raf); layout.raf = requestAnimationFrame(layout); });
    document.addEventListener('pointerup', () => stayAwake());   // tarayıcı bu izni dokunuş olmadan vermeyebilir
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { save(true); return; }
      stayAwake();
      phones.wake();
      if (started) sound.unlock();   // telefonla oynanırken bu ekrana dokunan olmaz
    });
    // Sayfa kaymasın, büyümesin
    const form = $('#start');
    document.addEventListener('touchmove', (e) => { if (!e.target.closest('#menu') && !(form.contains(e.target) && form.scrollHeight > form.clientHeight)) e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    $('#scene').addEventListener('webglcontextlost', (e) => e.preventDefault());
    $('#scene').addEventListener('webglcontextrestored', () => { view.stage.rebuildEnvironment(); layout(); });
  }
  function applyPrefs() {
    sound.on = prefs.sound; sound.voice = prefs.voice;
    $('#btn-sound').setAttribute('aria-pressed', prefs.sound);
    $('#voice').checked = prefs.voice;
  }
  function toTitle() {
    started = false;
    g.players.forEach((d, p) => { $('#name' + p).value = d.name; });
    g = result = null;
    store.write(state(), true);
    if (awake && !phones.on) awake.release().catch(() => {});
    view.sync({}); view.mark(null);
    offer();
    document.body.dataset.mode = 'title';
    phones.paint();
    phones.tell();
    layout();
    view.go('title', 1.3);
  }
  function offer() {
    const on = !!view && !!g && (g.rounds > 0 || G.staked(g, 0) + G.staked(g, 1) > 0), b = $('#btn-start');
    $('#btn-resume').hidden = !on;
    $('.go').classList.toggle('has', on);
    b.disabled = !view || (phones.on && !phones.any);
    b.textContent = !view ? 'Masa hazırlanıyor' : on ? 'Yeni oyun' : phones.on ? 'Oyunu başlatın' : 'Masaya oturun';
  }
  function fail(text) { const el = $('#fail'); el.textContent = text; el.hidden = false; }

  /* Oyun sürerken ekran kararmasın. Çerçeve içinde izin yoksa bir daha sorulmaz. */
  let awake = null, wakeable = !!root.navigator.wakeLock;
  function stayAwake() {
    if (!(started || phones.on) || awake || document.hidden || !wakeable) return;
    root.navigator.wakeLock.request('screen').then((l) => { awake = l; l.addEventListener('release', () => { awake = null; }); }).catch(() => { if (root.top !== root.self) wakeable = false; });
  }

  /* ---- kare döngüsü: yavaş cihazda çözünürlüğü düşürür ---- */
  let quality = 2, slow = 0, pace = 1 / 60, last = 0, trial = null, settled = false;
  function adapt(raw) {
    pace = pace * 0.95 + raw * 0.05;
    slow = slow * 0.96 + (raw > 0.026 ? 0.04 : 0);
    if (trial) {
      if (++trial.n < 80) return;
      // Düşürmek hızlandırmadıysa sınır cihazın kendisidir (düşük güç modu 30 karedir): netliği geri ver
      if (pace > trial.pace * 0.88) { quality = trial.from; settled = true; layout(); }
      trial = null; slow = 0;
    } else if (slow > 0.6 && quality > 1) {
      trial = { n: 0, pace, from: quality };
      quality = quality > 1.5 ? 1.5 : 1;
      layout();
    }
  }
  function loop(t) {
    requestAnimationFrame(loop);
    const raw = (t - last) / 1000;
    last = t;
    if (raw <= 0) return;
    const moving = view.tick(Math.min(0.05, raw));
    if (moving && raw < 0.2 && !settled) adapt(raw);
  }

  async function boot(kept) {
    if (!root.THREE) { fail('Masa yüklenemedi. İnternet bağlantınızı denetleyip sayfayı yenileyin.'); return; }
    faces = C.COLORS.map((_, i) => C.face(i, 0, 96).toDataURL());
    const form = kept.form;
    if (form) { form.names.forEach((n, p) => { $('#name' + p).value = n; }); $('#stake-' + form.stake).checked = true; }
    adopt(kept.save || store.read());
    if (form) form.looks.forEach((c, p) => { looks[p] = c; });
    wire();
    applyPrefs();
    paintColors();
    phones.use(prefs.how || (Math.min(root.innerWidth, root.innerHeight) < 600 ? 'here' : 'phones'));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (document.fonts && document.fonts.load) await Promise.race([Promise.all([document.fonts.load('40px Limelight', '0ÇİFT'), document.fonts.load('600 20px Jost', 'Aş')]), wait(6000)]).catch(() => {});
    try {
      view = root.Rulet.view.create($('#scene'), sound);
    } catch (e) {
      console.error(e);
      fail("Bu cihazda 3B çizim (WebGL) açılamadı. Sayfayı yenilemeyi ya da Safari'de açmayı deneyin.");
      return;
    }
    offer();
    view.setColors(looks[0], looks[1]);
    view.restOn(g && g.history.length ? g.history[0] : 17);
    layout();
    view.go('title');
    view.render();
    document.body.classList.add('ready');
    $('#fail').hidden = true;
    requestAnimationFrame((t) => { last = t; loop(t); });
    root.Rulet.app = { view, get game() { return g; }, spin };
    if (kept.playing && g) begin(false);
    store.connect();
  }

  /* Claude'da sayfanın yeni sürümü yayınlanınca açık oyun yeni sürüme taşınır */
  const hot = root.claude && root.claude.hot;
  let booted = false;
  function start(kept) {
    if (booted) return;
    booted = true;
    boot(kept || {});
    if (hot && hot.snapshot) {
      hot.snapshot(() => ({
        playing: started, save: state(),
        form: { names: [0, 1].map((p) => (started ? g.players[p].name : $('#name' + p).value)), looks, stake: $('input[name=stake]:checked').value },
      }));
    }
  }
  if (hot && hot.ready) { hot.ready(start); setTimeout(start, 2000); } else start(hot && hot.data);

  // Ana ekrana eklenen sürüm çevrimdışı da açılsın. Yeni sürüm inince, oyun başlamadıysa hemen ona geçilir.
  if ('serviceWorker' in root.navigator && root.isSecureContext && root.top === root.self) {
    const sw = root.navigator.serviceWorker, had = !!sw.controller;
    sw.addEventListener('controllerchange', () => { if (had && !started && !((document.activeElement || {}).maxLength > 0)) root.location.reload(); });
    sw.register('sw.js').then((r) => r.update()).catch(() => {});
  }
})(window);
