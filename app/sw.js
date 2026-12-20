// Offline-Speicher der App. Bei jeder Aenderung an den Dateien VERSION erhoehen.
var VERSION = 'zeit-app-5';
var DATEIEN = ['./', './index.html', './app-logik.js', '../zeitformat.js', './manifest.webmanifest',
  './icon.svg', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(DATEIEN); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Zuerst Netz (damit Updates ankommen), ohne Netz aus dem Speicher.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r && r.ok && new URL(e.request.url).origin === location.origin) {
      var kopie = r.clone();
      caches.open(VERSION).then(function (c) { c.put(e.request, kopie); });
    }
    return r;
  }).catch(function () {
    return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match('./index.html'); });
  }));
});
