// Stores the app on the device and serves it from there, online or not.
// VERSION and FILES are written by scripts/stamp.py. A new version is fetched in the background and used at the next launch.
const VERSION = "85e47109724a";
const FILES = {"data/catalog.json": "5a69d1b60a17", "icons/icon-180.png": "e75a231d1639", "icons/icon-192.png": "a5afbe0083e1", "icons/icon-512.png": "05116d379400", "./": "6b47c265b3bd", "js/app-texts.js": "d5df971698c7", "js/backup.js": "af9f3b4049f2", "js/board.js": "d178d5dd05c8", "js/celebrate.js": "027faecb2946", "js/crop.js": "aadfd6dbbfa8", "js/daily.js": "25cb6de9d699", "js/engine.js": "130d1e826bf8", "js/main.js": "1dad85aa0e22", "js/offline.js": "a0f6a3e4e704", "js/pages.js": "849ea54cc057", "js/pictures.js": "4b9b7fcaa675", "js/pieces.js": "512afd25d461", "js/play.js": "2e5282563148", "js/settings.js": "798f8645922d", "js/setup.js": "033d6139cc7d", "js/sounds.js": "22ceed6231fa", "js/store.js": "8835913f501f", "js/texts.js": "90fb00a281bf", "js/ui.js": "2f3daf5fded1", "manifest.webmanifest": "2b8855ac89bd", "sounds/finish.wav": "9c30720788de", "sounds/snap.wav": "06fd5cab6c63", "style.css": "4157f35122ee", "thumbs/aurora-from-space.jpg": "fef17d1a2030", "thumbs/aurora-lapland.jpg": "aacef2a7ce78", "thumbs/autumn-highway.jpg": "0077b6ba2f0c", "thumbs/barn-owl.jpg": "edb043736307", "thumbs/berry-plate.jpg": "8b3f8125144d", "thumbs/blue-marble.jpg": "bdd71fa193c1", "thumbs/boathouse.jpg": "daf83115c156", "thumbs/bread.jpg": "aac098ee645e", "thumbs/breakfast-table.jpg": "601b3307a9de", "thumbs/brooklyn-bridge.jpg": "5f9030b8dac9", "thumbs/bryce-canyon.jpg": "ddc20f79b7e5", "thumbs/butterfly.jpg": "14d8dee14f75", "thumbs/carina-nebula.jpg": "cf0c344fdd57", "thumbs/cherry-blossom.jpg": "edf8fca3885e", "thumbs/cookies.jpg": "1584de9599df", "thumbs/cosmic-cliffs.jpg": "de607b652b50", "thumbs/crab-nebula.jpg": "68171be62cbe", "thumbs/dolomites.jpg": "e8d72c06aeda", "thumbs/eiffel-tower.jpg": "a419f1af8d6b", "thumbs/elephants.jpg": "c76b72359ef9", "thumbs/flowers-in-a-glass.jpg": "38c0737fc014", "thumbs/forest-castle.jpg": "f2c68579d528", "thumbs/forest-stream.jpg": "bd2e3f468a0b", "thumbs/fruit-bowl.jpg": "9b10e1b297fb", "thumbs/great-wave.jpg": "5ca0d9d9e4eb", "thumbs/hallstatt.jpg": "c4c5f9388224", "thumbs/harvesters.jpg": "7d610541e10f", "thumbs/heart-of-the-andes.jpg": "a03913f839ea", "thumbs/hong-kong.jpg": "594d1667cf6e", "thumbs/horsehead-nebula.jpg": "d04153e79363", "thumbs/irises.jpg": "ff955c4d4976", "thumbs/jungle-falls.jpg": "998dea3c8eb1", "thumbs/kings-canyon.jpg": "66f1cf2f7c58", "thumbs/kirkjufell.jpg": "35b38280c5f1", "thumbs/kitten.jpg": "91e033fb0726", "thumbs/lake-jasna.jpg": "b7b1e9561483", "thumbs/landers-peak.jpg": "1eb4c51f49c1", "thumbs/lavender.jpg": "3affc654ee2d", "thumbs/london-dusk.jpg": "d1d57f999b6d", "thumbs/lorikeet.jpg": "e890ab2c0cd4", "thumbs/macaw.jpg": "c0d8547d256f", "thumbs/manhattan-bridge.jpg": "c712875ce408", "thumbs/manhattan-sunset.jpg": "1351375717bf", "thumbs/orion-nebula.jpg": "89477d985c92", "thumbs/pancakes.jpg": "d03238011259", "thumbs/peacock.jpg": "e6a44a09105d", "thumbs/peyto-lake.jpg": "3857e2999ec2", "thumbs/piazza-san-marco.jpg": "a4378ab7f55f", "thumbs/plane-trees.jpg": "389c4b129ec4", "thumbs/puppy.jpg": "921d8d9473d8", "thumbs/red-canoe.jpg": "5d362f79c305", "thumbs/red-fox.jpg": "3dc41718f3bf", "thumbs/rocky-mountains.jpg": "e8d1fc8c0387", "thumbs/roses.jpg": "db40e92accd6", "thumbs/spice-sacks.jpg": "eb181feeb6cf", "thumbs/spring-flowers.jpg": "197d4c91573d", "thumbs/star-mountains.jpg": "23c2b0c76923", "thumbs/strawberries.jpg": "113892c71cb2", "thumbs/tiger-and-buffalo.jpg": "42a7ddcb6c29", "thumbs/tiger.jpg": "da222de7b707", "thumbs/twilight.jpg": "4ea713ec6a43", "thumbs/two-poplars.jpg": "d1db8e914cb9", "thumbs/vegetables.jpg": "afa62f7ed156", "thumbs/westminster.jpg": "bd221ba8cc64", "thumbs/wheat-field.jpg": "3f755babe167", "thumbs/whirlpool-galaxy.jpg": "5bb5f777cd4c", "thumbs/zebras.jpg": "c870f778219a"};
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
    if (url.pathname.includes("/pictures/")) return await (await caches.open(PICTURES)).match(event.request) ?? fetch(event.request);
    const wanted = event.request.mode === "navigate" ? "./" : event.request;
    return await (await caches.open(CACHE)).match(wanted, { ignoreSearch: true }) ?? fetch(event.request);
  })());
});
