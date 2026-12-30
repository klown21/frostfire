// sw.js - service worker for Frostfire.
// It caches the whole game shell on the first visit, then serves everything from the cache.
// The game opens and plays with no network after that.
//
// Updating: change a file in public/, then bump VERSION (same value as APP_VERSION in
// public/src/version.js) and run `npm run stamp`. The stamp writes the BUILD fingerprint;
// tests/pwa.test.js fails if BUILD or the ASSETS list is out of date.
// A new worker installs in the background and waits. The page shows "Update ready".
// The waiting worker takes over on the next launch (or when the player taps the note).

const VERSION = '2.2.0';
const BUILD = '46958afced';
const CACHE = `frostfire-shell-${VERSION}-${BUILD}`;

// Every file of the game shell, relative to the site root (public/). sw.js itself is not listed.
const ASSETS = [
  './favicon.svg',
  './camp.css',
  './icons/apple-touch-icon.png',
  './icons/icon-192-maskable.png',
  './icons/icon-192.png',
  './icons/icon-512-maskable.png',
  './icons/icon-512.png',
  './index.html',
  './manifest.webmanifest',
  './src/audio.js',
  './src/camp-wire.js',
  './src/camp.js',
  './src/expedition.js',
  './src/iso-gl.js',
  './src/iso-mesh.js',
  './src/iso-scene.js',
  './src/isocamp-shell.js',
  './src/isocamp.js',
  './src/main.js',
  './src/minigames.js',
  './src/monetize.js',
  './src/pwa.js',
  './src/rescue-render.js',
  './src/rescue-shell.js',
  './src/rescue.js',
  './src/render.js',
  './src/rules.js',
  './src/session.js',
  './src/storage.js',
  './src/trip-render.js',
  './src/ui-refs.js',
  './src/version.js',
  './styles.css',
];

const scope = () => self.registration.scope;
const absolute = (path) => new URL(path, scope()).href;

// Fetch one shell file and return a clean response for the cache.
// A worker receives the body already decoded, but on a host that compresses files
// (Cloudflare: zstd, gzip or br) the headers still say "content-encoding: ...".
// If that response is stored as is, the browser later tries to decode the body a second
// time when the worker returns it for a navigation, and the page fails to load (ERR_FAILED).
// Strip the encoding headers (and Vary, which names them) before the file goes into the cache.
async function fetchForCache(url) {
  const res = await fetch(new Request(url, { cache: 'reload' }));
  if (!res.ok) throw new Error(`Frostfire: cannot cache ${url} (${res.status})`);
  const headers = new Headers(res.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  headers.delete('vary');
  return new Response(await res.arrayBuffer(), { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener('install', (event) => {
  // Cache every file of the shell. If any file fails, the install fails and the old worker stays.
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const path of ASSETS) {
        const url = absolute(path);
        await cache.put(url, await fetchForCache(url));
      }
    })(),
  );
});

self.addEventListener('activate', (event) => {
  // Remove caches of older versions, then take control of the open pages.
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      const old = names.filter((name) => name.startsWith('frostfire-shell-') && name !== CACHE);
      await Promise.all(old.map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  // The update note on the page asks the waiting worker to start now.
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch another origin

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Any page navigation inside the scope gets the cached game shell (also offline).
      if (req.mode === 'navigate') {
        const shell = await cache.match(absolute('./index.html'));
        if (shell) return shell;
      }
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      // Not part of the shell: go to the network (the game itself never asks for more).
      return fetch(req);
    })(),
  );
});
