// Service worker: makes the app open offline.
//
// scripts/build.ts replaces the VERSION, PRECACHE and FONTS_CSS lines in
// the built copy with a content hash, the real list of built files and the
// fonts address used by index.html. In development (VERSION
// "dev") every request goes to the network first, so code changes show up
// on reload.
const VERSION = "74109e376b58";
const PRECACHE = ["./","./app-icons/apple-touch-icon.png","./app-icons/favicon.ico","./app-icons/icon-192-maskable.png","./app-icons/icon-192.png","./app-icons/icon-512-maskable.png","./app-icons/icon-512.png","./apple-touch-icon-hsw0ae2p.png","./audio-words-d27jx87z.js","./dictionary-worker.js","./favicon-fx3qbtt6.ico","./html2canvas-eb6sem7c.js","./index-fd4pxp0q.js","./index-jef20mh4.js","./index-qpb4svdc.js","./index.es-fzk7me1j.js","./index.html","./jsQR-qv2yg6ce.js","./jspdf.es.min-p1ssswfm.js","./manifest-xsmrp2p7.json","./manifest.json","./pure-2h441kdv.js","./purify.es-59jxcp92.js","./snapdom-wzb7dz97.js"];

const CACHE_NAME = `chinese-cards-${VERSION}`;
const FONT_CACHE = "chinese-cards-fonts";
const FONTS_CSS = "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600;700&family=Source+Sans+3:wght@300;400;600&family=Noto+Sans+SC:wght@400;700&family=Noto+Serif+SC:wght@500&display=swap";
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];
// Recorded words (audio.ts): kept the first time each plays, so it plays
// offline after. Each address is pinned to one commit of audio-cmn, so a
// kept clip is never out of date; the cache outlives app updates.
const AUDIO_CACHE = "chinese-cards-audio";
const isClip = (url) => url.hostname === "cdn.jsdelivr.net" && url.pathname.startsWith("/gh/hugolpz/audio-cmn@");

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Own files must all be cached, or the install fails and the old
      // version stays in charge.
      // cache: "reload" skips the browser's HTTP cache, which could still
      // hold the previous deploy's index.html for a few minutes.
      await cache.addAll(PRECACHE.map((u) => new Request(u, { cache: "reload" })));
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

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== FONT_CACHE && key !== AUDIO_CACHE)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

async function networkFirst(request, cacheKey) {
  const cache = await caches.open(CACHE_NAME);
  try {
    // "no-cache" asks the server whether the page changed, so a new deploy
    // is picked up at once instead of after the HTTP cache expires.
    const res = await fetch(request, { cache: "no-cache" });
    if (res.ok) cache.put(cacheKey || request, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(cacheKey || request);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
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
