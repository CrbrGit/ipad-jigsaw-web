import { Game } from "./engine.js";
import { decode, jpeg, LARGEST } from "./pictures.js";
import { cleaned, settings } from "./settings.js";
import { store } from "./store.js";

const FORMAT = "jigsaw-backup";

const toText = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});
const fromText = (text) => new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))], { type: "image/jpeg" });

export async function createBackup() {
  const photos = [];
  for (const { id, addedAt, image } of await store.photos()) photos.push({ id, addedAt, image: await toText(image) });
  const content = { format: FORMAT, version: 1, settings, games: await store.games(), finished: await store.finished(), photos };
  const now = new Date(), day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  return new File([JSON.stringify(content)], `jigsaw-${day}.json`, { type: "application/json" });
}

const number = (n, low = 0) => typeof n === "number" && Number.isFinite(n) && n >= low;
const name = (id) => typeof id === "string" && /^[a-z0-9-]{1,80}$/.test(id);

/** Reads a backup file and keeps only what is usable. Throws when it is no backup at all. */
export async function readBackup(file) {
  const content = JSON.parse(await file.text());
  if (content?.format !== FORMAT || content.version !== 1 || ![content.games, content.finished, content.photos].every(Array.isArray)) throw new Error("No backup");
  const games = content.games.flatMap((g) => {
    try {
      const game = new Game(g.data);
      if (!name(game.picture) || game.picture !== g.picture || !number(g.updatedAt)) return [];
      return [{ picture: g.picture, data: JSON.parse(JSON.stringify(game)), progress: game.progress, updatedAt: g.updatedAt }];
    } catch { return []; }
  });
  const finished = content.finished.filter((f) => name(f?.id) && name(f.picture) && number(f.pieces, 1) && number(f.seconds) && number(f.hints) && number(f.finishedAt))
    .map(({ id, picture, pieces, seconds, hints, rotates, finishedAt }) => ({ id, picture, pieces, seconds, hints, rotates: rotates === true, finishedAt }));
  const photos = [];
  for (const p of content.photos) {
    if (!name(p?.id) || !p.id.startsWith("my-") || !number(p.addedAt) || typeof p.image !== "string") continue;
    try {
      const image = await decode(fromText(p.image));
      // Drawn again rather than trusted: what is stored is always a picture of ours.
      if (image) photos.push(await photoRecord(image, { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight }, p.id, p.addedAt));
    } catch { /* Not a picture. */ }
  }
  return { games, finished, photos, settings: cleaned(content.settings) };
}

export async function photoRecord(image, part, id = `my-${crypto.randomUUID()}`, addedAt = Date.now()) {
  return { id, addedAt, image: await jpeg(image, part, LARGEST, 0.88), thumb: await jpeg(image, part, 640, 0.8) };
}
