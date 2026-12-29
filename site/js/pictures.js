// Finds pictures, whether part of the app or the player's own. Own ones have ids starting with "my-".
import { store } from "./store.js";
import { date, language, t } from "./texts.js";

export const catalog = await fetch("data/catalog.json").then((r) => r.json());
const known = new Map(catalog.map((p) => [p.id, p]));
export const isOwn = (id) => id.startsWith("my-");
export const exists = (id, photos) => known.has(id) || photos.some((p) => p.id === id);
export const pictureUrl = ({ id, version }) => `pictures/${id}.jpg?v=${version}`;
export const title = (id) => known.get(id)?.title[language] ?? known.get(id)?.title.en ?? t("My photo");
export const photoTitle = (photo) => date(photo.addedAt, { dateStyle: "medium" });

const urls = new Map();
/** Address of the small version. Those of own photos stay valid until `forget`. */
export function thumbnail(id, photos) {
  if (!isOwn(id)) return `thumbs/${id}.jpg`;
  const photo = photos.find((p) => p.id === id);
  if (!urls.has(id) && photo) urls.set(id, URL.createObjectURL(photo.thumb));
  return urls.get(id) ?? "";
}
export function forget(id) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }

/** The full picture as a file, or null when it is neither stored nor reachable. */
export async function pictureFile(id) {
  try {
    if (isOwn(id)) return (await store.photo(id))?.image ?? null;
    const response = await fetch(pictureUrl(known.get(id)));
    return response.ok ? await response.blob() : null;
  } catch { return null; }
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
