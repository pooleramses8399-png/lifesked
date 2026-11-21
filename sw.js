/* UnFukt service worker: offline-first app shell. Bump VERSION on every release so phones pick up the update. */
const VERSION = '2.0.0';
const CACHE = 'unfukt-' + VERSION;
const ASSETS = ['./', './index.html', './css/styles.css?v=2', './js/data.js?v=2', './js/ui.js?v=2', './js/app.js?v=2', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/icon-maskable-512.png'];
self.addEventListener('install', e => {
  // cache: 'reload' bypasses the HTTP cache so a new release never precaches stale files
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  const done = (async () => {
    const old = (await caches.keys()).filter(k => k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    return old.length > 0;
  })();
  e.waitUntil(done);
  // On an update, reload open windows (including ones still running the previous version) into the new build.
  // Must run AFTER activation completes, otherwise the navigation's fetch waits on this activation (deadlock).
  done.then(isUpdate => {
    if (!isUpdate) return;
    setTimeout(async () => {
      const wins = await self.clients.matchAll({ type: 'window' });
      for (const w of wins) { try { const u = new URL(w.url); u.searchParams.set('updated', VERSION); w.navigate(u.href); } catch (_) {} }
    }, 0);
  });
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // network-first for the page itself (fast updates), cached shell when offline
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); } return res; })
      .catch(() => caches.match('./index.html').then(r => r || caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(req).then(cached => cached || fetch(req).then(res => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});
