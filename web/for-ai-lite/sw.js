'use strict';
const PREFIX = 'for-ai-lite-shell-' + self.registration.scope + '-';
const CACHE = PREFIX + 'v2-reader';
const ASSETS = ['./','./index.html','./core.js','./app.js','./style.css','./manifest.webmanifest','./icon.svg','./reader.html','./reader.js','./reader.css'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      !url.pathname.startsWith(new URL('./', self.location.href).pathname)) return;
  const allowed = ASSETS.map(p => new URL(p, self.location.href).pathname);
  if (!allowed.includes(url.pathname) || url.search) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
});

