// Finds pictures: from the library on the internet (see addresses.js), or the player's own. Own ones have ids starting with "my-".
import { LARGE, SMALL } from "./addresses.js";
import { store } from "./store.js";
import { date, language, t } from "./texts.js";

/** Everything to choose from. Changes when the library does. */
export const catalog = [];
/** Also the pictures no longer offered, but still needed for a puzzle or a result. They are marked `gone`. */
export const known = new Map();
function offer(library) {
  known.clear();
  for (const p of library) known.set(p.id, p);
  catalog.length = 0;
  for (const p of known.values()) if (!p.gone) catalog.push(p);
}

// The browser's store for files. Missing without https.
const scope = new URL("./", location).href;
const open = async (name) => { try { return await caches.open(`${name} ${scope}`); } catch { return null; } };
export const pictureStore = () => open("jigsaw-pictures");
export const libraryStore = () => open("jigsaw-library");
const LIST = "library/catalog.json";

const short = (value, most) => (typeof value === "string" ? value.slice(0, most) : undefined);
function checked(content) {
  if (content?.format !== 1 || !Array.isArray(content.pictures)) throw new Error("No picture list");
  return content.pictures.filter((p) => /^p-[0-9a-f]{16}$/.test(p?.id) && /^[0-9a-f]{10}$/.test(p.version)).map((p) => ({
    id: p.id, version: p.version, category: short(p.category, 40) ?? "", title: { en: short(p.title?.en, 120), fr: short(p.title?.fr, 120) },
    author: short(p.author, 300), source: short(p.source, 300), license: short(p.license, 300), ...p.gone === true ? { gone: true } : {},
  }));
}

/** Fetches a file, but never more than `most` bytes, whatever the server sends. An error with `useless` means that asking again would not help. */
async function download(address, most, patience, options = {}) {
  const useless = (text) => Object.assign(new Error(`${address}: ${text}`), { useless: true });
  const response = await fetch(address, { ...options, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", signal: AbortSignal.timeout(patience) });
  // Anything but a missing file may pass, such as too many requests: then nothing more is asked for now.
  if (!response.ok) throw response.status === 404 ? useless(404) : new Error(`${address}: ${response.status}`);
  const parts = [], reader = response.body.getReader();
  let size = 0;
  for (let part; !(part = await reader.read()).done;) {
    size += part.value.length;
    if (size > most) { reader.cancel().catch(() => {}); throw useless("too large"); }
    parts.push(part.value);
  }
  return new Blob(parts, { type: options.type ?? "" });
}

/** Takes over the library's current list. Returns whether anything changed. Without one, or offline, the last list stays. */
export async function refreshLibrary() {
  let fresh;
  try {
    fresh = checked(JSON.parse(await (await download(`${SMALL}catalog.json?now=${Date.now()}`, 5_000_000, 20_000, { cache: "no-store" })).text()));
  } catch { return false; }
  const ids = new Set(fresh.map((p) => p.id)), used = new Set([...await store.games(), ...await store.finished()].map((r) => r.picture));
  const before = [...known.values()];
  const list = [...fresh, ...before.filter((p) => !ids.has(p.id) && used.has(p.id)).map((p) => ({ ...p, gone: true }))];
  if (JSON.stringify(list) === JSON.stringify(before)) return false;
  offer(list);
  try { await (await libraryStore())?.put(LIST, Response.json({ format: 1, pictures: list })); } catch { /* Read again next time. */ }
  return true;
}

try { offer(checked(await (await (await libraryStore()).match(LIST)).json())); } catch { offer([]); }

export const isOwn = (id) => id.startsWith("my-");
export const exists = (id, photos) => known.has(id) || photos.some((p) => p.id === id);

/** The two kinds of files: where they come from, the most bytes one may have, and where they are kept on this device. */
const KINDS = { pictures: [LARGE, 5_000_000, pictureStore], thumbs: [SMALL, 1_000_000, libraryStore] };
/** The name under which a file is kept on this device. */
export const nameOf = (kind, { id, version }) => `library/${kind}/${id}.jpg?v=${version}`;
export const storeOf = (kind) => KINDS[kind][2]();
const storedFile = async (kind, picture) => (await (await storeOf(kind))?.match(nameOf(kind, picture)))?.blob();
/** Fetches a file of a picture and keeps it on this device. With `mustKeep`, a full device is an error. */
export async function fetchFile(kind, picture, patience, mustKeep = false) {
  const [place, most] = KINDS[kind], { id, version } = picture;
  const file = await download(`${place}${kind}/${id.slice(2, 4)}/${id}.jpg?v=${version}`, most, patience, { type: "image/jpeg" });
  const [first, second] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (first !== 0xff || second !== 0xd8) throw Object.assign(new Error(`${id} is not a picture`), { useless: true });
  try { await (await storeOf(kind))?.put(nameOf(kind, picture), new Response(file)); } catch (error) { if (mustKeep) throw error; }
  return file;
}
export const title = (id) => (isOwn(id) ? t("My photo") : known.get(id)?.title[language] ?? known.get(id)?.title.en ?? t("Picture"));
export const photoTitle = (photo) => date(photo.addedAt, { dateStyle: "medium" });

const urls = new Map();
/** Address of the small version of an own photo, valid until `forget`. */
export function ownThumbnail(id, photos) {
  const photo = photos.find((p) => p.id === id);
  if (!urls.has(id) && photo) urls.set(id, URL.createObjectURL(photo.thumb));
  return urls.get(id) ?? "";
}
export function forget(id) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }

/** The small version of a picture from the library, or null. Only fetched if `fetching`, and then kept. */
export async function smallFile(id, fetching) {
  const picture = known.get(id);
  if (!picture) return null;
  try { return await storedFile("thumbs", picture) ?? (fetching ? await fetchFile("thumbs", picture, 15_000) : null); } catch { return null; }
}

/** The full picture as a file, or null when it is neither stored nor reachable. One fetched for this is stored. */
export async function pictureFile(id) {
  try {
    if (isOwn(id)) return (await store.photo(id))?.image ?? null;
    return await storedFile("pictures", known.get(id)) ?? await fetchFile("pictures", known.get(id), 15_000);
  } catch { return null; }
}

/** Ids of the pictures whose full version is on this device. */
export async function storedPictures() {
  const keys = await (await pictureStore())?.keys() ?? [];
  return new Set(keys.map(({ url }) => url.match(/\/pictures\/([^/]+)\.jpg/)?.[1]));
}

const RECENT = "jigsaw-recent";
/** Pictures opened lately, latest first. They stay on the device for a while. */
export function recent() { try { const ids = JSON.parse(localStorage.getItem(RECENT)); return Array.isArray(ids) ? ids : []; } catch { return []; } }
export function remember(id) {
  try { localStorage.setItem(RECENT, JSON.stringify([id, ...recent().filter((other) => other !== id)].slice(0, 30))); } catch { /* Not important. */ }
}

/** The full picture ready for drawing, or null. */
export async function loadPicture(id) {
  const file = await pictureFile(id);
  return file && decode(file);
}

export async function decode(file) {
  const image = new Image(), url = URL.createObjectURL(file);
  image.src = url;
  try { await image.decode(); return image; } catch { return null; } finally { setTimeout(() => URL.revokeObjectURL(url), 10_000); }
}

export const LARGEST = 2560;
/** Draws part of an image into a new JPEG. That leaves all metadata behind, such as the place a photo was taken. */
export async function jpeg(image, part, largest, quality) {
  const scale = Math.min(1, largest / Math.max(part.width, part.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(part.width * scale), height: Math.round(part.height * scale) });
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, part.x, part.y, part.width, part.height, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("Not encoded");
  return blob;
}
