/* Service worker ICV-VR : offline complet sur le casque.
   - coque locale : cache-first
   - A-Frame (CDN) : mis en cache au 1er chargement en ligne (runtime), réutilisé hors-ligne */
const CACHE = 'icv-vr-v1';
const SHELL = [
  './', './index.html', './styles.css', './app.js',
  './manifest.webmanifest', './img/icon-192.png', './img/icon-512.png',
];
const AFRAME = 'https://aframe.io/releases/1.7.0/aframe.min.js';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then(async (c) => {
      await c.addAll(SHELL);
      try { await c.add(AFRAME); } catch (_) { /* sera mis en cache au runtime */ }
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // A-Frame CDN : cache-first, puis réseau (et on garde une copie)
  if (url.href === AFRAME) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res;
      }))
    );
    return;
  }

  // Coque locale : cache-first
  if (url.origin === location.origin) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
  }
});
