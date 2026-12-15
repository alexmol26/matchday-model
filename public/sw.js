// Makes Matchday Model installable and keeps working on a weak signal.
// Pages: network first, cached copy if offline. Predictions: network first, last copy if offline.
// Payments, sign-in and account calls are never cached.
const V = 'mm-v1';
const SHELL = ['/', '/index.html', '/site.css', '/account.html', '/terms.html', '/privacy.html', '/logo.svg', '/icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/') && u.pathname !== '/api/site') return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put(e.request, cp)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: u.pathname !== '/api/site' }).then((m) => m || caches.match('/'))));
});
