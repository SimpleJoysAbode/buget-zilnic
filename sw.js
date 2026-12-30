const CACHE = 'buget-v8';
const ICONS = 'add-delete.svg alert.svg arrow-left.svg arrow-right.svg bar-chart.svg calendar.svg clock.svg close.svg cloud.svg correct.svg dollar.svg edit.svg error.svg filter.svg home.svg incorrect.svg information.svg list-view.svg pen.svg person.svg pie-chart.svg reset.svg search.svg send.svg settings.svg success.svg trash.svg wifi.svg apple-touch-icon.png icon-192.png icon-512.png icon-512-maskable.png'.split(' ').map(name => 'icons/' + name);
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'stats.js', 'insights.js', 'manifest.webmanifest', ...ICONS];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('buget-v') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/exec')) return;           // API calls always go to the network
  // cache first, refreshed in the background: the app opens instantly, updates arrive on the next open
  const cache = caches.open(CACHE);
  const net = fetch(e.request).then(async r => {
    if (r && r.ok) { try { await (await cache).put(e.request, r.clone()); } catch (err) {} }
    return r;
  });
  // Keep refreshes alive even when a cached response is returned immediately.
  e.waitUntil(net.catch(() => {}));
  e.respondWith(cache.then(c => c.match(e.request)).then(hit => hit || net.catch(err => {
    if (e.request.mode === 'navigate') return cache.then(c => c.match('index.html'));
    throw err;
  })));
});
