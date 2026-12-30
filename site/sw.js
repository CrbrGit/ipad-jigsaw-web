// Stores the app on the device and serves it from there, online or not.
// VERSION and FILES are written by scripts/stamp.py. A new version is fetched in the background and used at the next launch.
const VERSION = "10f9235e3251";
const FILES = {"icons/icon-180.png": "e75a231d1639", "icons/icon-192.png": "a5afbe0083e1", "icons/icon-512.png": "05116d379400", "./": "6b47c265b3bd", "js/app-texts.js": "fb43d8c7c957", "js/backup.js": "af9f3b4049f2", "js/board.js": "fae0fee67e40", "js/celebrate.js": "027faecb2946", "js/crop.js": "aadfd6dbbfa8", "js/daily.js": "bd4df893f3d7", "js/engine.js": "130d1e826bf8", "js/main.js": "1dad85aa0e22", "js/offline.js": "a3643d6a631d", "js/pages.js": "687c5543116e", "js/pictures.js": "a3239c26ed49", "js/pieces.js": "512afd25d461", "js/play.js": "2e5282563148", "js/settings.js": "798f8645922d", "js/setup.js": "033d6139cc7d", "js/sounds.js": "22ceed6231fa", "js/store.js": "8835913f501f", "js/texts.js": "90fb00a281bf", "js/ui.js": "2f3daf5fded1", "manifest.webmanifest": "2b8855ac89bd", "sounds/finish.wav": "9c30720788de", "sounds/snap.wav": "06fd5cab6c63", "style.css": "4157f35122ee"};
const PREFIX = `jigsaw-web ${self.registration.scope} `;
const CACHE = PREFIX + VERSION;
// Filled by js/offline.js. Kept when the app is updated.
const PICTURES = `jigsaw-pictures ${self.registration.scope}`;
const LIBRARY = `jigsaw-library ${self.registration.scope}`;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    // All or nothing: one missing or outdated file keeps the previous version in use. Unchanged files come from that one.
    const earlier = await Promise.all((await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.open(name)));
    const stored = async (address) => { for (const cache of earlier) { const found = await cache.match(address); if (found) return found; } };
    const responses = await Promise.all(Object.entries(FILES).map(async ([file, hash]) => {
      const address = `${file}?v=${hash}`;
      return [address, await stored(address) ?? await download(file, address, hash)];
    }));
    const cache = await caches.open(CACHE);
    await Promise.all(responses.map(([address, response]) => cache.put(address, response)));
  })());
});

/** A cache between server and device may keep old copies for hours, so a changed file has a new address, and code and data are checked. */
async function download(file, address, hash) {
  const response = await fetch(address, { cache: "reload" });
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  if (/\.(js|css|json)$/.test(file)) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await response.clone().arrayBuffer()));
    if (!Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("").startsWith(hash)) throw new Error(`${file} is not the expected version`);
  }
  return response;
}

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => { if (event.data === "use-now") self.skipWaiting(); });

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  event.respondWith((async () => {
    if (url.pathname.includes("/library/")) {
      const name = url.pathname.includes("/thumbs/") ? LIBRARY : PICTURES;
      return await (await caches.open(name)).match(event.request) ?? fetch(event.request);
    }
    const wanted = event.request.mode === "navigate" ? "./" : event.request;
    return await (await caches.open(CACHE)).match(wanted, { ignoreSearch: true }) ?? fetch(event.request);
  })());
});
