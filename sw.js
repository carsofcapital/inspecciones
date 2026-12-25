// Service worker: guarda la app en el dispositivo para que funcione sin conexión.
// IMPORTANTE para informática: al publicar una versión nueva, cambiar VERSION (si no, las tablets siguen con la anterior).
const VERSION = 'inspecciones-v1.0.0';
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'js/app.js', 'js/pad.js', 'js/pdfgen.js', 'js/xlsx.js', 'js/schema.js', 'js/plantilla.js',
  'lib/pdf-lib.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('inspecciones-') && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async c => {
      if (req.mode === 'navigate') {
        return (await c.match('index.html')) || fetch(req);
      }
      return (await c.match(req, { ignoreSearch: true })) || fetch(req);
    })
  );
});
