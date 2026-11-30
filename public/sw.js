/* Service worker — app shell cache for offline use. No push, no background sync. */
const VERSION = '__BUILD__';
const APP_VERSION = '__APP_VERSION__';
const CACHE = 'chang-shell-' + VERSION;
// V1.4.2: the three approved official artworks (display + thumbnail) are precached for offline use; originals load on demand.
const SHELL = ['./', './index.html', './app.js', './app.css', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/icon-maskable-512.png', './icons/xmas-skyline-emblem.svg',
  './art/tree-wanderlust.webp', './art/tree-wanderlust-thumb.webp', './art/sticker-immigration.webp', './art/sticker-immigration-thumb.webp', './art/sticker-emergency.webp', './art/sticker-emergency-thumb.webp'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('chang-shell-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never cache third-party (Amap, weather…)
  const scope = new URL(self.registration.scope);
  const shellUrls = new Set(SHELL.map((path) => new URL(path, scope).href));
  const lookup = new URL(url);
  lookup.search = '';
  lookup.hash = '';
  if (!shellUrls.has(lookup.href)) return;
  const cacheKey = req.mode === 'navigate' && (lookup.href === scope.href || lookup.pathname.endsWith('/index.html'))
    ? new URL('./index.html', scope).href : lookup.href;
  // A controlled page and its core assets always come from the active worker's build.
  e.respondWith(caches.open(CACHE).then(async (cache) => await cache.match(cacheKey) ?? fetch(req)));
});

self.addEventListener('message', (e) => {
  if (e.data === 'version') (e.ports[0] ?? e.source)?.postMessage({ type: 'version', version: APP_VERSION, build: VERSION });
});
