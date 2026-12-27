importScripts('version.js');
const CACHE = `recharges-${VERSION}`;
const FILES = ['./', 'index.html', `styles.css?v=${VERSION}`, `version.js?v=${VERSION}`, `maj.js?v=${VERSION}`, `reseaux.js?v=${VERSION}`, `tarifs.js?v=${VERSION}`, `app.js?v=${VERSION}`, 'apps-script/Code.gs', `bornes.js?v=${VERSION}`, 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', `manifest.webmanifest?v=${VERSION}`, 'fonts/outfit.woff2',
  'icons/logo-192.png', 'icons/vinzneuron.png', 'icons/logo-512.png', 'icons/logo-apple-180.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('recharges-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// Réseau d'abord (les mises à jour arrivent tout de suite), cache en secours hors ligne.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).searchParams.has('t')) return; // recherche de mise à jour : toujours en ligne, jamais en cache
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
