// Keeps the app and all pictures on the device. sw.js stores the app itself; the large pictures follow one by one.
import { catalog, pictureUrl } from "./pictures.js";
import { t } from "./texts.js";

/** `text` to show, `ready` once everything is stored, `update` when a new version waits. */
export const offline = { text: "", ready: false, update: null };
const changed = () => dispatchEvent(new Event("offline-changed"));
const say = (text, ready = false) => { Object.assign(offline, { text, ready }); changed(); };

export async function prepareOffline() {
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
  await savePictures();
  addEventListener("online", savePictures);
}

let saving = false;
async function savePictures() {
  if (saving || offline.ready) return;
  saving = true;
  try {
    const cache = await caches.open(`jigsaw-pictures ${new URL("./", location).href}`);
    const wanted = new Map(catalog.map((p) => [new URL(pictureUrl(p), location).href, p]));
    const missing = [];
    for (const { url } of await cache.keys()) if (!wanted.delete(url)) await cache.delete(url);
    missing.push(...wanted.keys());
    let done = catalog.length - missing.length;
    const progress = () => say(t("Saving pictures for offline use: %lld of %lld", done, catalog.length));
    if (missing.length) progress();
    const work = async () => { for (let url; (url = missing.shift());) { await cache.add(url); done++; progress(); } };
    await Promise.all([work(), work(), work()]);
    say(t("Ready to play without internet"), true);
  } catch (error) {
    say(error?.name === "QuotaExceededError" ? t("Not enough free storage to save all pictures") : t("Not all pictures are saved yet. Open the app again when online."));
  } finally { saving = false; }
}

/** The version in use. One that waits for the next launch has a newer cache, which comes later in the list. */
export async function runningVersion() {
  const names = "caches" in window ? await caches.keys().catch(() => []) : [];
  return names.find((name) => name.startsWith("jigsaw-web "))?.split(" ").at(-1);
}
