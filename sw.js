// Service Worker: App-Shell offline verfügbar. Netz zuerst (immer mit Rückfrage beim Server, damit Updates nicht am HTTP-Cache hängen),
// aber höchstens NET_MS warten, dann kommt der Cache: in einem Netz ohne Internet startet die App trotzdem sofort.
const V = 'shotclock-v12';
const NET_MS = 3000;
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/apple-touch-icon-152.png', 'icons/apple-touch-icon-167.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname === '/ws') return;
  // App-Symbole zuerst aus dem Cache und nie durch die Startseite ersetzen: sonst legt das System ein Symbol mit Buchstaben an.
  if (u.pathname.includes('/icons/')) { e.respondWith(caches.match(r, { ignoreSearch: true }).then((m) => m || fetch(r))); return; }
  const fromCache = () => caches.match(r, { ignoreSearch: true }).then((m) => m || caches.match('index.html'));
  const net = fetch(r, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(V).then((c) => c.put(r, copy)); }
    return res;
  });
  const slow = new Promise((resolve) => setTimeout(() => resolve(null), NET_MS));
  e.waitUntil(net.catch(() => {})); // auch nach dem Zeitlimit zu Ende laden und den Cache für den nächsten Start auffrischen
  e.respondWith(Promise.race([net, slow]).then((res) => res || fromCache().then((m) => m || net)).catch(fromCache));
});
