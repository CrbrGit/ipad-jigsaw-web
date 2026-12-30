// Stores the app on the device and serves it from there, online or not.
// VERSION and FILES are written by scripts/stamp.py. A new version is fetched in the background and used at the next launch.
const VERSION = "4a335b6f52a4";
const FILES = ["./", "data/catalog.json", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "js/app-texts.js", "js/backup.js", "js/board.js", "js/celebrate.js", "js/crop.js", "js/daily.js", "js/engine.js", "js/main.js", "js/offline.js", "js/pages.js", "js/pictures.js", "js/pieces.js", "js/play.js", "js/settings.js", "js/setup.js", "js/sounds.js", "js/store.js", "js/texts.js", "js/ui.js", "manifest.webmanifest", "sounds/finish.wav", "sounds/snap.wav", "style.css", "thumbs/aurora-from-space.jpg", "thumbs/aurora-lapland.jpg", "thumbs/autumn-highway.jpg", "thumbs/barn-owl.jpg", "thumbs/berry-plate.jpg", "thumbs/blue-marble.jpg", "thumbs/boathouse.jpg", "thumbs/bread.jpg", "thumbs/breakfast-table.jpg", "thumbs/brooklyn-bridge.jpg", "thumbs/bryce-canyon.jpg", "thumbs/butterfly.jpg", "thumbs/carina-nebula.jpg", "thumbs/cherry-blossom.jpg", "thumbs/cookies.jpg", "thumbs/cosmic-cliffs.jpg", "thumbs/crab-nebula.jpg", "thumbs/dolomites.jpg", "thumbs/eiffel-tower.jpg", "thumbs/elephants.jpg", "thumbs/flowers-in-a-glass.jpg", "thumbs/forest-castle.jpg", "thumbs/forest-stream.jpg", "thumbs/fruit-bowl.jpg", "thumbs/great-wave.jpg", "thumbs/hallstatt.jpg", "thumbs/harvesters.jpg", "thumbs/heart-of-the-andes.jpg", "thumbs/hong-kong.jpg", "thumbs/horsehead-nebula.jpg", "thumbs/irises.jpg", "thumbs/jungle-falls.jpg", "thumbs/kings-canyon.jpg", "thumbs/kirkjufell.jpg", "thumbs/kitten.jpg", "thumbs/lake-jasna.jpg", "thumbs/landers-peak.jpg", "thumbs/lavender.jpg", "thumbs/london-dusk.jpg", "thumbs/lorikeet.jpg", "thumbs/macaw.jpg", "thumbs/manhattan-bridge.jpg", "thumbs/manhattan-sunset.jpg", "thumbs/orion-nebula.jpg", "thumbs/pancakes.jpg", "thumbs/peacock.jpg", "thumbs/peyto-lake.jpg", "thumbs/piazza-san-marco.jpg", "thumbs/plane-trees.jpg", "thumbs/puppy.jpg", "thumbs/red-canoe.jpg", "thumbs/red-fox.jpg", "thumbs/rocky-mountains.jpg", "thumbs/roses.jpg", "thumbs/spice-sacks.jpg", "thumbs/spring-flowers.jpg", "thumbs/star-mountains.jpg", "thumbs/strawberries.jpg", "thumbs/tiger-and-buffalo.jpg", "thumbs/tiger.jpg", "thumbs/twilight.jpg", "thumbs/two-poplars.jpg", "thumbs/vegetables.jpg", "thumbs/westminster.jpg", "thumbs/wheat-field.jpg", "thumbs/whirlpool-galaxy.jpg", "thumbs/zebras.jpg"];
const PREFIX = `jigsaw-web ${self.registration.scope} `;
const CACHE = PREFIX + VERSION;
// Filled by js/offline.js. Kept when the app is updated.
const PICTURES = `jigsaw-pictures ${self.registration.scope}`;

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

self.addEventListener("message", (event) => { if (event.data === "use-now") self.skipWaiting(); });

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  event.respondWith((async () => {
    if (url.pathname.includes("/pictures/")) return await (await caches.open(PICTURES)).match(event.request) ?? fetch(event.request);
    const wanted = event.request.mode === "navigate" ? "./" : event.request;
    return await (await caches.open(CACHE)).match(wanted, { ignoreSearch: true }) ?? fetch(event.request);
  })());
});
