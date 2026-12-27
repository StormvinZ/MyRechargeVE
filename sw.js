const CACHE = 'recharges-v13';
const FILES = ['./', 'index.html', 'styles.css?v=13', 'tarifs.js?v=13', 'app.js?v=13', 'apps-script/Code.gs', 'bornes.js?v=13', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'manifest.webmanifest?v=13', 'fonts/outfit.woff2',
  'icons/logo-192.png', 'icons/vinzneuron.png', 'icons/logo-512.png', 'icons/logo-apple-180.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('recharges-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// Réseau d'abord (les mises à jour arrivent tout de suite), cache en secours hors ligne.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
