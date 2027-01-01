/*
 * Çevrimdışı çalışma: ilk açılışta bütün dosyalar saklanır. Sonraki açılışlar
 * saklanan dosyalardan olur, yenileri arkada indirilip bir sonrakine hazırlanır.
 * Her yayında CACHE'in numarası artırılır ki dosyalar hep birlikte yenilensin.
 * Telefon sayfası (t/) internetsiz zaten işe yaramaz; o hep sunucudan gelir.
 */
const CACHE = 'rulet-2';
const FILES = [
  './', 'manifest.webmanifest', 'css/base.css', 'css/style.css', 'vendor/three.min.js',
  'js/physics.js', 'js/rules.js', 'js/game.js', 'js/textures.js', 'js/board.js', 'js/stage.js', 'js/wheel.js',
  'js/table.js', 'js/chips.js', 'js/view.js', 'js/sound.js', 'js/save.js',
  'js/link.js', 'js/qr.js', 'js/host.js', 'js/phones.js', 'js/app.js',
  'fonts/Limelight-latin.woff2', 'fonts/Limelight-latin-ext.woff2', 'fonts/Jost-latin.woff2', 'fonts/Jost-latin-ext.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
const PHONE = new URL('t/', self.location.href).href;

self.addEventListener('install', (e) => {
  // 'reload': tarayıcının ara belleğindeki eski kopyalar yeni sürüme karışmasın
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // İlk sürüm yenisinin indiğini kendisi anlayamıyordu; açık sayfası buradan yenilenir.
    // Beklenmez: sayfanın açılması bu kurulumun bitmesini bekler.
    if (!old.includes('rulet-1')) return;
    for (const c of await self.clients.matchAll({ type: 'window' })) if (c.navigate && !c.url.startsWith(PHONE)) c.navigate(c.url).catch(() => {});
  })());
});
self.addEventListener('fetch', (e) => {
  const { method, url, referrer } = e.request;
  if (method !== 'GET' || new URL(url).origin !== self.location.origin || url.startsWith(PHONE) || referrer.startsWith(PHONE)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const kept = await c.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then(async (r) => { if (r.ok) await c.put(e.request, r.clone()).catch(() => {}); return r; });
    if (!kept) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return kept;
  }));
});
