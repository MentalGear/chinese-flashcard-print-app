// Service worker: makes the app open offline.
//
// scripts/build.ts replaces the VERSION, PRECACHE and FONTS_CSS lines in
// the built copy with a content hash, the real list of built files and the
// fonts address used by index.html. In development (VERSION
// "dev") every request goes to the network first, so code changes show up
// on reload.
const VERSION = "d99daeedb65b";
const PRECACHE = ["./","./app-icons/apple-touch-icon.png","./app-icons/favicon.ico","./app-icons/icon-192-maskable.png","./app-icons/icon-192.png","./app-icons/icon-512-maskable.png","./app-icons/icon-512.png","./apple-touch-icon-kvxqjshw.png","./audio-words-d27jx87z.js","./dictionary-worker-chvqdmbh.js","./favicon-qd5a7mtb.ico","./fonts/Andika-OFL.txt","./fonts/Andika-Regular-Latin-50841fc9.woff2","./fonts/Andika-Regular-LatinExt-190e7806.woff2","./html2canvas-f6g9dzyg.js","./icon-192-j1rczxdr.png","./index-bzn0pbr9.js","./index-d4002eq7.js","./index-knffme77.js","./index.es-yq16py0f.js","./index.html","./jsQR-jsy6xxs2.js","./jspdf.es.min-k2jxsxb9.js","./manifest-xsmrp2p7.json","./manifest.json","./pure-rn3y3dx1.js","./purify.es-2bc8py00.js","./snapdom-3gzm7thz.js"];

const CACHE_NAME = `chinese-cards-${VERSION}`;
const FONT_CACHE = "chinese-cards-fonts";
const FONTS_CSS = "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600;700&family=Source+Sans+3:wght@300;400;600&family=Noto+Sans+SC:wght@400;700&family=Noto+Serif+SC:wght@500&display=swap";
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];
// Recorded words (audio.ts): kept the first time each plays, so it plays
// offline after. Each address is pinned to one commit of audio-cmn, so a
// kept clip is never out of date; the cache outlives app updates.
const AUDIO_CACHE = "chinese-cards-audio";
const isClip = (url) => url.hostname === "cdn.jsdelivr.net" && url.pathname.startsWith("/gh/hugolpz/audio-cmn@");

// Built files with a content hash in their name (Bun: "name-1a2b3c4d.js")
// never change: one already kept from an earlier version is copied over, not
// downloaded again (the dictionary alone is 11 MB). The rest (the page, the
// manifest, icons) is fetched fresh.
const HASHED = /-[a-z0-9]{8}\.[a-z0-9]+$/;
const isHashed = (u) => HASHED.test(new URL(u, self.location.href).pathname);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Own files must all be cached, or the install fails and the old
      // version stays in charge.
      await Promise.all(
        PRECACHE.map(async (u) => {
          if (isHashed(u)) {
            const kept = await caches.match(u);
            if (kept) return cache.put(u, kept);
          }
          // cache: "reload" skips the browser's HTTP cache, which could still
          // hold the previous deploy's index.html for a few minutes.
          const res = await fetch(new Request(u, { cache: "reload" }));
          if (!res.ok) throw new Error(`precache ${u}: ${res.status}`);
          return cache.put(u, res);
        })
      );
      // Fonts are optional: the app still works offline with fallback fonts.
      try {
        const fonts = await caches.open(FONT_CACHE);
        const res = await fetch(FONTS_CSS, { mode: "cors" });
        if (res.ok) await fonts.put(FONTS_CSS, res);
      } catch {}
      await self.skipWaiting();
    })()
  );
});

// The previous version's files stay one more version: a page still running
// it (opened before the update) loads its lazy parts (PDF, sync, the
// dictionary worker) from there. Older versions go.
const META_CACHE = "chinese-cards-meta";
const VERSIONS_KEY = "./__versions__";
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const meta = await caches.open(META_CACHE);
      const seen = await meta.match(VERSIONS_KEY).then((r) => (r ? r.json() : []), () => []);
      const keep = [...seen.filter((v) => v !== CACHE_NAME), CACHE_NAME].slice(-2);
      await meta.put(VERSIONS_KEY, new Response(JSON.stringify(keep)));
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => !keep.includes(key) && key !== FONT_CACHE && key !== AUDIO_CACHE && key !== META_CACHE)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

// The page: the newest from the network, but on a slow connection the kept
// copy after a few seconds (the network answer still updates the cache).
const NAV_TIMEOUT_MS = 3000;
async function networkFirst(request, cacheKey) {
  const cache = await caches.open(CACHE_NAME);
  // "no-cache" asks the server whether the page changed, so a new deploy
  // is picked up at once instead of after the HTTP cache expires.
  const network = fetch(request, { cache: "no-cache" }).then((res) => {
    if (res.ok) cache.put(cacheKey || request, res.clone());
    return res;
  });
  const cached = await cache.match(cacheKey || request);
  if (!cached) return network;
  let servedKept = false;
  const slow = new Promise((resolve) => setTimeout(() => { servedKept = true; resolve(cached); }, NAV_TIMEOUT_MS));
  // The kept copy went out (slow network) and the network then brought a
  // different page: the open app is out of date, so it is told (update.ts).
  network.then(async (res) => {
    if (!servedKept || !res.ok) return;
    const [fresh, kept] = await Promise.all([res.clone().text(), cached.clone().text()]);
    if (fresh === kept) return;
    for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage({ type: "page-updated" });
  }).catch(() => {});
  return Promise.race([network.catch(() => cached), slow]);
}

// The page asks which version is in charge (Settings → Backup).
self.addEventListener("message", (event) => {
  if (event.data?.type === "version") event.source?.postMessage({ type: "version", version: VERSION });
});

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  // Any kept version: a page opened before an update asks for its own files.
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function fontRequest(request) {
  const cache = await caches.open(FONT_CACHE);
  const cached = await cache.match(request);
  const update = fetch(request)
    .then((res) => {
      // Only keep real responses; opaque ones can't be checked.
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => cached);
  return cached || update;
}

async function clipRequest(request) {
  const cache = await caches.open(AUDIO_CACHE);
  const cached = await cache.match(request.url);
  if (cached) return cached;
  const res = await fetch(request);
  // Only whole, readable answers (the page fetches clips with CORS).
  if (res.ok && res.status === 200) cache.put(request.url, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(fontRequest(request));
    return;
  }
  if (isClip(url)) {
    event.respondWith(clipRequest(request));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Pages: always try for the newest version, fall back to the cached app.
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, "./"));
    return;
  }
  // Built files have content hashes in their names, so a cached copy is
  // always the right one. In development, prefer the network.
  event.respondWith(
    VERSION === "dev" ? networkFirst(request) : cacheFirst(request)
  );
});
