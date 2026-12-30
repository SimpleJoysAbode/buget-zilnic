const CACHE = 'buget-v9';
const ICONS = 'add-delete.svg alert.svg arrow-left.svg arrow-right.svg bar-chart.svg calendar.svg clock.svg close.svg cloud.svg correct.svg dollar.svg edit.svg error.svg filter.svg home.svg incorrect.svg information.svg list-view.svg pen.svg person.svg pie-chart.svg reset.svg search.svg send.svg settings.svg success.svg trash.svg wifi.svg apple-touch-icon.png icon-192.png icon-512.png icon-512-maskable.png'.split(' ').map(name => 'icons/' + name);
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'stats.js', 'insights.js', 'manifest.webmanifest', ...ICONS];
// Fetch the complete shell as one cache transaction, bypassing the browser HTTP cache.
// A failed download leaves the existing shell intact.
function refreshShell() {
  return caches.open(CACHE).then(cache => cache.addAll(SHELL.map(path =>
    new Request(new URL(path, self.registration.scope), { cache: 'reload' })
  )));
}
self.addEventListener('install', e => { e.waitUntil(refreshShell().then(() => self.skipWaiting())); });
self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'BZ_REFRESH_SHELL' || !e.ports || !e.ports[0]) return;
  const port = e.ports[0];
  e.waitUntil(refreshShell().then(
    () => port.postMessage({ ok: true }),
    () => port.postMessage({ ok: false })
  ));
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('buget-v') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/exec')) return;           // API calls always go to the network
  // Keep the installed version coherent. Manual refresh and worker installation replace the
  // entire app shell; normal app requests must not mix files from different deployments.
  const scope = self.registration.scope;
  if (!u.href.startsWith(scope)) return;
  const shellURL = new URL(u.href);
  shellURL.search = ''; shellURL.hash = '';
  const isShell = SHELL.some(path => new URL(path, scope).href === shellURL.href);
  const cache = caches.open(CACHE);
  if (isShell) {
    e.respondWith(cache.then(c => c.match(shellURL.href)).then(hit => hit || fetch(e.request)));
    return;
  }
  // Other same-scope resources retain the existing cache-first offline fallback.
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
