/* KiposPro — αποθηκεύει την εφαρμογή στο κινητό ώστε να ανοίγει χωρίς σήμα.
   Άλλαξε το VERSION σε κάθε νέο ανέβασμα για να παίρνουν όλοι την ενημέρωση. */
var VERSION = 'kp-2026-12-09m';
var CORE = ['./', './index.html', './kp-api.js', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable.png'];

self.addEventListener('install', function (e) {
  // cache:'reload' — παρακάμπτει την προσωρινή μνήμη του GitHub ώστε να παίρνει σίγουρα τα νέα αρχεία
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return Promise.all(CORE.map(function (u) {
      return fetch(new Request(u, { cache: 'reload' })).then(function (r) { if (r.ok) return c.put(u, r); });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION && k.indexOf('kp-') === 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // Γραμματοσειρές: από την αποθήκη, ενημέρωση στο παρασκήνιο
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(swr(req, VERSION + '-fonts'));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // Το 3D (FloraStudio) δεν περνάει από την αποθήκη — είναι μεγάλο και δεν πρέπει να μπει στη θέση της εφαρμογής
  if (/FloraStudio\.html$/i.test(url.pathname) || req.destination === 'iframe') return;

  // Η σελίδα: ανοίγει ακαριαία από την αποθήκη (το SW την ανανεώνει όταν αλλάζει VERSION)
  // Σελίδα & αρχεία εφαρμογής: πρώτα από το ίντερνετ (με όριο 4"), αλλιώς από την αποθήκη
  var key = req.mode === 'navigate' ? './index.html' : req;
  e.respondWith(caches.open(VERSION).then(function (c) {
    var net = fetch(new Request(req.url, { cache: 'no-store' })).then(function (r) {
      if (r && r.ok) c.put(key, r.clone());
      return r;
    });
    var timer = new Promise(function (res) { setTimeout(res, 4000); });
    return Promise.race([net, timer]).then(function (r) {
      if (r && r.ok) return r;
      return c.match(key, { ignoreSearch: true }).then(function (hit) { return hit || net; });
    }).catch(function () {
      return c.match(key, { ignoreSearch: true });
    });
  }));
});

function swr(req, cacheName) {
  return caches.open(cacheName).then(function (c) {
    return c.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone());
        return r;
      }).catch(function () { return hit; });
      return hit || net;
    });
  });
}
