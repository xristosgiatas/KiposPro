// «Ο κήπος μου» — απλός service worker: χρειάζεται για την «Εγκατάσταση» στο Android.
// Δεν κρατάει τίποτα στη μνήμη: όλα έρχονται πάντα φρέσκα από το δίκτυο.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request));
});
