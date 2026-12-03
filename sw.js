'use strict';

const cacheName = 'framekit-shell-v3';
const shell = ['./', './index.html', './style.css?v=3', './app.js?v=3', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './astronomy.min.js', './sky-math.js?v=3', './sky.js?v=3', './photo-tools.js', './constellations.json'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(shell.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('framekit-shell-') && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try { return await fetch(request); }
      catch { return (await caches.match('./index.html', { cacheName })) || Response.error(); }
    })());
    return;
  }
  if (shell.some(path => new URL(path, self.registration.scope).href === request.url)) {
    event.respondWith(caches.match(request, { cacheName }).then(response => response || fetch(request)));
  }
});
