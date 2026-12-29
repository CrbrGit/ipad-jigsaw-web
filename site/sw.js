// Stores the whole game on the device and serves it from there, online or not.
// VERSION and FILES are written by scripts/stamp.py; a new version is fetched in the background and used at the next launch.
const VERSION = "0dc9f3a57544";
const FILES = ["./", "icon-180.png", "icon-192.png", "icon-512.png", "js/board.js", "js/engine.js", "js/main.js", "js/pieces.js", "js/texts.js", "manifest.webmanifest", "picture.jpg", "style.css"];
const PREFIX = `jigsaw-web ${self.registration.scope} `;
const CACHE = PREFIX + VERSION;

self.addEventListener("install", (event) => {
  // All or nothing: one missing file keeps the previous version in use.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const wanted = event.request.mode === "navigate" ? "./" : event.request;
    return await cache.match(wanted, { ignoreSearch: true }) ?? fetch(event.request);
  })());
});
