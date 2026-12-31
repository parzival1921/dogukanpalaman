/*
 * Çevrimdışı çalışma: ilk açılışta bütün dosyalar saklanır. Sonraki açılışlar
 * saklanan dosyalardan olur, yenileri arkada indirilip bir sonrakine hazırlanır.
 */
const CACHE = 'rulet-1';
const FILES = [
  './', 'manifest.webmanifest', 'css/style.css', 'vendor/three.min.js',
  'js/physics.js', 'js/rules.js', 'js/game.js', 'js/textures.js', 'js/stage.js', 'js/wheel.js',
  'js/table.js', 'js/chips.js', 'js/view.js', 'js/sound.js', 'js/save.js', 'js/app.js',
  'fonts/Limelight-latin.woff2', 'fonts/Limelight-latin-ext.woff2', 'fonts/Jost-latin.woff2', 'fonts/Jost-latin-ext.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const kept = await c.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!kept) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return kept;
  }));
});
