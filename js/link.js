/*
 * Telefonlarla masa arasındaki hat. Ücretsiz ve herkese açık aktarma
 * sunucularından (MQTT) geçer, hesap ya da kurulum istemez. Hepsine aynı anda
 * bağlanılır; biri çökerse öbürleri taşır. Mesajlar masa kodundan türetilen
 * anahtarla şifrelenir, sunucular yalnızca anlamsız bayt görür.
 */
(function (root) {
  'use strict';

  const RELAYS = [
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://broker.emqx.io:8084/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
    'wss://mqtt.eclipseprojects.io:443/mqtt',
  ];
  const DIAL = 9000;      // bağlanmak için tanınan süre (ms)
  const BEAT = 20000;     // sessiz hat bu aralıkla yoklanır
  const DEAD = 33000;     // bu kadar süre ses çıkmazsa hat kopmuştur
  const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';   // karışan 0, O, 1, I yok
  const SIZE = 8;

  const utf = new TextEncoder(), plain = new TextDecoder();
  const random = (n) => root.crypto.getRandomValues(new Uint8Array(n));
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

  /* ---- masa kodu ---- */
  const newCode = () => Array.from(random(SIZE), (b) => LETTERS[b & 31]).join('');
  /* Elle yazılan kodu düzeltir; geçersizse null */
  function cleanCode(s) {
    const c = String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    return c.length === SIZE && [...c].every((x) => LETTERS.includes(x)) ? c : null;
  }
  /* Kanal adı ve anahtar koddan yavaşça türetilir ki kod tahminle bulunamasın */
  async function derive(code) {
    const s = root.crypto.subtle;
    const raw = await s.importKey('raw', utf.encode(code), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await s.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: utf.encode('iki kisilik rulet'), iterations: 120000 }, raw, 384));
    return { topic: 'rulet/' + hex(bits.slice(0, 16)), key: await s.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }
  async function seal(key, side, bytes) {
    const iv = random(12);
    const body = new Uint8Array(await root.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf.encode(side) }, key, bytes));
    const out = new Uint8Array(12 + body.length);
    out.set(iv); out.set(body, 12);
    return out;
  }
  const unseal = async (key, side, data) => new Uint8Array(await root.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: data.slice(0, 12), additionalData: utf.encode(side) }, key, data.slice(12)));

  /* ---- MQTT 3.1.1'in gereken kadarı ---- */
  function packet(type, parts) {
    const size = parts.reduce((n, p) => n + p.length, 0), head = [type];
    let n = size;
    do { head.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n);
    const out = new Uint8Array(head.length + size);
    out.set(head);
    let at = head.length;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  const field = (s) => { const b = utf.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  const greet = (id) => packet(0x10, [field('MQTT'), [4, 2, 0, 50], field(id)]);
  const listen = (topic) => packet(0x82, [[0, 1], field(topic), [0]]);
  const publish = (topic, data) => packet(0x30, [field(topic), data]);
  const PING = new Uint8Array([0xc0, 0]), BYE = new Uint8Array([0xe0, 0]);

  /* Gelen baytları paketlere ayırır; bir paket birkaç parça hâlinde gelebilir */
  function reader(each) {
    let kept = new Uint8Array(0);
    return (chunk) => {
      let b = chunk, at = 0;
      if (kept.length) { b = new Uint8Array(kept.length + chunk.length); b.set(kept); b.set(chunk, kept.length); }
      for (;;) {
        let i = at + 1, size = 0, shift = 0, more = true;
        while (more && i < b.length) {
          if (shift > 21) throw new Error('bozuk paket');
          size |= (b[i] & 127) << shift;
          more = b[i] > 127;
          shift += 7; i++;
        }
        if (more || i + size > b.length) break;
        each(b[at], b.subarray(i, i + size));
        at = i + size;
      }
      kept = b.slice(at);
    };
  }

  /* Tek bir sunucuyla hat. Kopunca kendisi yeniden bağlanır. */
  function line(url, hears, on) {
    let ws = null, live = false, tries = 0, timer = 0, heard = 0, sent = 0, off = false;

    function write(bytes) { sent = Date.now(); try { ws.send(bytes); } catch (_) { lose(); } }
    function lose(soon) {
      const s = ws, was = live;
      ws = null; live = false;
      if (s) { s.onopen = s.onmessage = s.onclose = s.onerror = null; try { s.close(); } catch (_) { /* zaten kapalı */ } }
      root.clearTimeout(timer);
      if (!off) timer = root.setTimeout(dial, soon ? 0 : Math.min(30000, 700 * Math.pow(2, tries++)) * (0.75 + Math.random() * 0.5));
      if (was) on.state();
    }
    function dial() {
      if (off || ws) return;
      let s;
      root.clearTimeout(timer);
      timer = root.setTimeout(lose, DIAL);
      try { s = ws = new root.WebSocket(url, 'mqtt'); } catch (_) { lose(); return; }
      s.binaryType = 'arraybuffer';
      const read = reader((head, body) => {
        const type = head >> 4;
        if (type === 2) { if (body[1]) lose(); else write(listen(hears)); }
        else if (type === 9) {
          if (body[2] > 2) { lose(); return; }
          root.clearTimeout(timer);
          live = true; tries = 0;
          on.state();
        } else if (type === 3) on.data(body.slice(2 + (body[0] << 8 | body[1]) + (head & 6 ? 2 : 0)));
      });
      s.onopen = () => { if (ws === s) write(greet('r' + hex(random(8)))); };
      s.onmessage = (e) => { if (ws !== s) return; heard = Date.now(); try { read(new Uint8Array(e.data)); } catch (_) { lose(); } };
      s.onclose = s.onerror = () => { if (ws === s) lose(); };
    }
    const pulse = root.setInterval(() => {
      if (!live) return;
      const t = Date.now();
      if (t - heard > DEAD) lose(true);
      else if (t - Math.min(heard, sent) > BEAT) write(PING);
    }, 5000);
    dial();

    return {
      get live() { return live; },
      send(topic, data) { if (live) write(publish(topic, data)); },
      /* Uykudan dönünce: hat duruyor görünse de kopmuş olabilir */
      wake() {
        if (off) return;
        tries = 0;
        if (!live) { if (!ws) dial(); return; }
        const t = Date.now();
        write(PING);
        root.setTimeout(() => { if (live && heard < t) lose(true); }, 2500);
      },
      close() {
        off = true;
        root.clearInterval(pulse);
        if (live) write(BYE);
        lose();
      },
    };
  }

  /*
   * Masaya bağlanır. table: bu uç masa mı (telefonları dinler) telefon mu (masayı dinler).
   * heard(mesaj, kimden), state(açık hat sayısı), fail(): tarayıcı şifrelemeyi desteklemiyor.
   */
  function open(o) {
    const me = hex(random(6)), lines = [], seen = new Set(), tops = new Map();
    const mine = o.table ? 'masa' : 'telefon', theirs = o.table ? 'telefon' : 'masa';
    let keys = null, no = 0, out = Promise.resolve(), inn = Promise.resolve(), shut = false, told = 0;
    const count = () => lines.filter((l) => l.live).length;

    /* Aynı mesaj her sunucudan birer kez gelir; yalnızca ilki, geliş sırasıyla işlenir */
    function data(bytes) {
      if (shut || bytes.length < 29) return;
      const mark = hex(bytes.subarray(0, 12));
      if (seen.has(mark)) return;
      seen.add(mark);
      if (seen.size > 600) seen.delete(seen.values().next().value);
      inn = inn.then(() => read(bytes)).catch((e) => { if (root.console) root.console.error(e); });
    }
    async function read(bytes) {
      let m;
      try { m = JSON.parse(plain.decode(await unseal(keys.key, theirs, bytes))); } catch (_) { return; }
      if (shut || !Array.isArray(m) || typeof m[0] !== 'string' || !Number.isInteger(m[1])) return;
      const top = tops.get(m[0]) || 0;
      if (m[1] < top - 100) return;   // eski bir mesajın tekrarı
      tops.set(m[0], Math.max(top, m[1]));
      if (tops.size > 60) tops.delete(tops.keys().next().value);
      o.heard(m[2], m[0]);
    }
    function state() {
      const n = count();
      if (shut || n === told) return;
      told = n;
      if (o.state) o.state(n);
    }

    derive(o.code).then((k) => {
      if (shut) return;
      keys = k;
      RELAYS.forEach((url) => lines.push(line(url, `${k.topic}/${theirs}`, { data, state })));
    }).catch(() => { if (!shut && o.fail) o.fail(); });

    return {
      me,
      get open() { return count(); },
      send(body) {
        if (!count()) return false;
        const bytes = utf.encode(JSON.stringify([me, ++no, body]));
        out = out.then(() => seal(keys.key, mine, bytes)).then((d) => lines.forEach((l) => l.send(`${keys.topic}/${mine}`, d))).catch(() => {});
        return true;
      },
      wake() { lines.forEach((l) => l.wake()); },
      /* Son mesajlar çıkana kadar bekler */
      close() { out = out.then(() => { shut = true; lines.forEach((l) => l.close()); }); },
    };
  }

  const supported = () => !!(root.WebSocket && root.crypto && root.crypto.subtle && root.TextEncoder);

  const api = { RELAYS, LETTERS, newCode, cleanCode, derive, open, supported, wire: { packet, greet, listen, publish, reader } };
  root.Rulet = root.Rulet || {};
  root.Rulet.link = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
