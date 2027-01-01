// The build supplies version and resources. All URLs are relative to this
// installation, since multiple GitHub Pages projects can share one origin.
const scope = self.registration.scope;
const prefix = 'chess-studio:' + scope + ':';
const cacheName = prefix + version;
const assets = new Map(resources.map(([file, integrity]) => [new URL(file, scope).href, integrity]));
const entry = new URL('index.html', scope).href;

self.addEventListener('install', event => {
  // addAll is atomic. A missing file or stale CDN response fails this install
  // instead of mixing a new catalog with old projects or an old app shell.
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
      await cache.addAll(Array.from(assets, ([url, integrity]) =>
        new Request(url, { cache: 'reload', integrity })));
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

// Wait for the previous version's windows to close naturally. Active matches
// and editor sessions can keep lazy-loading files from their own release.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope) || request.headers.has('range')) return;
  const url = new URL(request.url);
  url.hash = '';
  if (request.mode === 'navigate') {
    url.search = '';
    if (url.href !== scope && url.href !== entry) return;
  }
  const key = url.href === scope ? entry : url.href;
  if (!assets.has(key)) return;
  event.respondWith(caches.match(key, { cacheName, ignoreVary: true })
    .then(hit => hit || fetch(request)));
});
