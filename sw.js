/* sw.js — كاش أولاً، واسم كاش بإصدار */
var CACHE = 'cake-calc-v1.0.1';
var ASSETS = [
    './',
    './index.html',
    './css/styles.css',
    './js/calc.js',
    './js/store.js',
    './js/app.js',
    './manifest.webmanifest',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/apple-touch-icon-180.png'
];

self.addEventListener('install', function (event) {
    event.waitUntil(
        caches.open(CACHE).then(function (cache) {
            return cache.addAll(ASSETS);
        }).then(function () { return self.skipWaiting(); })
    );
});

self.addEventListener('activate', function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(keys.map(function (k) {
                if (k !== CACHE) return caches.delete(k);
            }));
        }).then(function () { return self.clients.claim(); })
    );
});

self.addEventListener('fetch', function (event) {
    var req = event.request;
    if (req.method !== 'GET') return;
    var url = new URL(req.url);
    if (url.origin !== location.origin) return;

    event.respondWith(
        caches.match(req).then(function (hit) {
            if (hit) {
                // حدّث الخلفية بهدوء
                fetch(req).then(function (res) {
                    if (res && res.status === 200) caches.open(CACHE).then(function (c) { c.put(req, res.clone()); });
                }).catch(function () {});
                return hit;
            }
            return fetch(req).then(function (res) {
                if (res && res.status === 200 && res.type === 'basic') {
                    var copy = res.clone();
                    caches.open(CACHE).then(function (c) { c.put(req, copy); });
                }
                return res;
            }).catch(function () {
                return caches.match('./index.html');
            });
        })
    );
});
