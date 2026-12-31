// Keeps the app and all pictures on the device. sw.js stores the app itself; the pictures follow one by one.
import { upcoming } from "./daily.js";
import { catalog, fetchFile, known, nameOf, recent, refreshLibrary, storeOf } from "./pictures.js";
import { store } from "./store.js";
import { t } from "./texts.js";

/** `text` to show, `ready` once everything is stored, `update` when a new version waits. */
export const offline = { text: "", ready: false, update: null };
const changed = () => dispatchEvent(new Event("offline-changed"));
const say = (text, ready = false) => { Object.assign(offline, { text, ready }); changed(); };

export async function prepareOffline() {
  addEventListener("online", () => { looked = 0; lookForPictures(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) lookForPictures(); });
  // Not waited for: the app is usable meanwhile.
  const list = lookForPictures();
  if (!("serviceWorker" in navigator)) return say(t("Offline use is not available here (it needs https)"));
  say(t("Saving the app for offline use…"));
  const worker = navigator.serviceWorker;
  try {
    const registration = await worker.register("sw.js", { updateViaCache: "none" });
    const waiting = () => {
      if (!registration.waiting || !worker.controller) return;
      offline.update = () => {
        worker.addEventListener("controllerchange", () => location.reload(), { once: true });
        registration.waiting.postMessage("use-now");
      };
      changed();
    };
    registration.addEventListener("updatefound", () => registration.installing?.addEventListener("statechange", waiting));
    waiting();
  } catch (error) {
    // Without a connection this fails, but an earlier visit may already have stored everything.
    if (!worker.controller) { console.error(error); return say(t("Offline use is not available here (it needs https)")); }
  }
  await worker.ready;
  navigator.storage?.persist?.().catch(() => {});
  await list;
  ready = true;
  await savePictures();
  addEventListener("online", savePictures);
}

/** Up to this many pictures are all kept on the device. From a larger choice only those likely to be played next. */
export const KEEP_ALL = 150;

async function wantedPictures() {
  if (catalog.length <= KEEP_ALL) return catalog;
  const ids = new Set([...(await store.games()).map((g) => g.picture), ...upcoming(), ...recent()]);
  return [...ids].map((id) => known.get(id)).filter((p) => p && !p.gone);
}

/** Small versions fetched in advance. The others are fetched when they come into view, and kept. */
async function wantedThumbs(wanted) {
  if (catalog.length <= KEEP_ALL) return catalog;
  const finished = (await store.finished()).map((f) => known.get(f.picture)).filter((p) => p && !p.gone);
  return [...new Set([...wanted, ...finished])];
}

/** Loads the files of `wanted` that this device still misses and removes those neither wanted nor to be kept. */
async function sync(kind, wanted, keep, progress) {
  const kept = await storeOf(kind), full = (name) => new URL(name, location).href;
  const missing = new Map(wanted.map((p) => [full(nameOf(kind, p)), p])), keeping = new Set(["library/catalog.json", ...keep.map((p) => nameOf(kind, p))].map(full));
  for (const { url } of await kept.keys()) if (!missing.delete(url) && !keeping.has(url)) await kept.delete(url);
  const queue = [...missing.values()];
  let failed = 0;
  progress(queue.length);
  const work = async () => {
    for (let picture; (picture = queue.shift());) {
      try { await fetchFile(kind, picture, 60_000, true); } catch (error) { if (!error.useless) throw error; failed++; }
      progress(-1);
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  return failed;
}

let ready = false, saving = false, again = false;
/** Brings the pictures on this device up to date. Call it whenever something changed that decides which ones are needed. */
export async function savePictures() {
  if (!ready) return;
  if (saving) { again = true; return; }
  saving = true;
  try {
    const wanted = await wantedPictures(), small = await wantedThumbs(wanted), all = [...known.values()];
    const total = wanted.length + small.length;
    let left = 0;
    const progress = (change) => { left += change; if (left > 0) say(t("Saving pictures for offline use: %lld of %lld", Math.max(0, total - left), total)); };
    let failed = await sync("pictures", wanted, all.filter((p) => p.gone), progress);
    failed += await sync("thumbs", small, all, progress);
    if (failed || !catalog.length) say(t("Not all pictures are saved yet. Open the app again when online."));
    else if (wanted.length === catalog.length) say(t("Ready to play without internet"), true);
    else say(`${t("Ready to play without internet")}. ${t("%lld of %lld pictures are on this device, the others load when you open them.", wanted.length, catalog.length)}`, true);
  } catch (error) {
    say(error?.name === "QuotaExceededError" ? t("Not enough free storage to save all pictures") : t("Not all pictures are saved yet. Open the app again when online."));
  } finally { saving = false; }
  if (again) { again = false; await savePictures(); }
}

let looked = 0;
/** Asks the library for new pictures, at most once an hour while the app stays open, unless there are none yet. */
async function lookForPictures() {
  if (catalog.length && Date.now() - looked < 3_600_000) return;
  looked = Date.now();
  if (await refreshLibrary()) dispatchEvent(new Event("library-changed"));
}

/** The version in use. One that waits for the next launch has a newer cache, which comes later in the list. */
export async function runningVersion() {
  const names = "caches" in window ? await caches.keys().catch(() => []) : [];
  return names.find((name) => name.startsWith("jigsaw-web "))?.split(" ").at(-1);
}
