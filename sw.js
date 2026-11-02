// Bump this version whenever the application shell changes. A version is cached
// as one unit so offline launches cannot mix incompatible HTML and JavaScript.
const SCOPE = new URL(self.registration.scope).pathname;
const PREFIX = 'buget-' + SCOPE + '-v';
const CACHE = PREFIX + '8';
const ICONS =
  'add-delete.svg alert.svg arrow-left.svg arrow-right.svg bar-chart.svg calendar.svg clock.svg close.svg cloud.svg correct.svg dollar.svg edit.svg error.svg filter.svg home.svg incorrect.svg information.svg list-view.svg pen.svg person.svg pie-chart.svg reset.svg search.svg send.svg settings.svg success.svg trash.svg wifi.svg apple-touch-icon.png icon-192.png icon-512.png icon-512-maskable.png'
    .split(' ')
    .map((name) => 'icons/' + name);
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'stats.js',
  'insights.js',
  'manifest.webmanifest',
  ...ICONS,
];
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => (key.startsWith(PREFIX) && key !== CACHE) || /^buget-v[567]$/.test(key),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (
    e.request.method !== 'GET' ||
    url.origin !== location.origin ||
    !url.pathname.startsWith(SCOPE) ||
    url.pathname.endsWith('/exec')
  )
    return;
  const relative = url.pathname.slice(SCOPE.length);
  const navigation = e.request.mode === 'navigate';
  const asset = SHELL.includes(relative);
  // Credentials in setup query strings must never become cache keys. Unrelated
  // resources and API responses are not added to the application cache.
  const key = navigation ? 'index.html' : asset ? relative : null;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (key) {
        const hit = await cache.match(key);
        if (hit) return hit;
      }
      const response = await fetch(e.request);
      if (key && response.ok) {
        try {
          await cache.put(key, response.clone());
        } catch {}
      }
      return response;
    })(),
  );
});
