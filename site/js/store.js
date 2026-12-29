// Everything the player creates, in the browser's own database on this device.
import { Game } from "./engine.js";

const request = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

let opening = null;
function database() {
  opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open("jigsaw", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("games", { keyPath: "picture" });
      r.result.createObjectStore("finished", { keyPath: "id" });
      r.result.createObjectStore("photos", { keyPath: "id" });
    };
    r.onsuccess = () => {
      // iPadOS may close the connection while the app is in the background; the next call opens a new one.
      r.result.onclose = () => { opening = null; };
      r.result.onversionchange = () => { r.result.close(); opening = null; };
      resolve(r.result);
    };
    r.onerror = () => { opening = null; reject(r.error); };
  });
  return opening;
}

/** Runs `body` in one transaction: all of it is stored, or nothing. */
async function transaction(names, mode, body, again = true) {
  let t;
  try { t = (await database()).transaction(names, mode); } catch (error) {
    opening = null;
    if (again) return transaction(names, mode, body, false);
    throw error;
  }
  const finished = new Promise((resolve, reject) => {
    t.oncomplete = resolve;
    t.onerror = t.onabort = () => reject(t.error ?? new Error("Not stored"));
  });
  finished.catch(() => {});
  const result = await body(...names.map((name) => t.objectStore(name)));
  await finished;
  return result;
}

const valid = (record) => { try { return new Game(record.data); } catch { return null; } };
const record = (game) => ({ picture: game.picture, data: JSON.parse(JSON.stringify(game)), progress: game.progress, updatedAt: Date.now() });

// Pictures are kept as plain bytes: WebKit does not store files in every mode, private windows for example.
const packed = async (photo) => ({ ...photo, image: await photo.image.arrayBuffer(), thumb: await photo.thumb.arrayBuffer() });
const file = (bytes) => new Blob([bytes], { type: "image/jpeg" });
const unpacked = (photo) => photo && { ...photo, image: file(photo.image), thumb: file(photo.thumb) };

export const store = {
  /** Unfinished puzzles, latest first. */
  async games() {
    const all = await transaction(["games"], "readonly", (games) => request(games.getAll()));
    return all.filter(valid).sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async game(picture) {
    const found = await transaction(["games"], "readonly", (games) => request(games.get(picture)));
    return found ? valid(found) : null;
  },
  save: (game) => { const saved = record(game); return transaction(["games"], "readwrite", (games) => request(games.put(saved))); },

  /** Records the result and removes the puzzle in progress. Returns whether it is a new best time. */
  finish(game) {
    const result = {
      id: crypto.randomUUID(), picture: game.picture, pieces: game.grid.pieceCount, seconds: game.elapsedSeconds,
      hints: game.hintsUsed, rotates: game.rotates, finishedAt: Date.now(),
    };
    return transaction(["finished", "games"], "readwrite", async (finished, games) => {
      const earlier = (await request(finished.getAll())).filter((f) => f.picture === result.picture && f.pieces === result.pieces && f.rotates === result.rotates);
      finished.put(result);
      games.delete(game.picture);
      return earlier.length > 0 && earlier.every((f) => f.seconds > result.seconds);
    });
  },
  async finished() {
    const all = await transaction(["finished"], "readonly", (finished) => request(finished.getAll()));
    return all.sort((a, b) => b.finishedAt - a.finishedAt);
  },
  removeFinished: (id) => transaction(["finished"], "readwrite", (finished) => request(finished.delete(id))),

  async photos() {
    const all = await transaction(["photos"], "readonly", (photos) => request(photos.getAll()));
    return all.map(unpacked).sort((a, b) => b.addedAt - a.addedAt);
  },
  photo: async (id) => unpacked(await transaction(["photos"], "readonly", (photos) => request(photos.get(id)))),
  async addPhoto(photo) {
    const ready = await packed(photo);
    return transaction(["photos"], "readwrite", (photos) => request(photos.put(ready)));
  },
  /** Also removes everything that needs the picture to be shown. */
  removePhoto: (id) => transaction(["photos", "games", "finished"], "readwrite", async (photos, games, finished) => {
    photos.delete(id);
    games.delete(id);
    for (const f of await request(finished.getAll())) if (f.picture === id) finished.delete(f.id);
  }),

  /** Adds a checked backup to what is there; for the same puzzle the later version stays. */
  async merge({ games, finished, photos }) {
    // Before the transaction, which would end while waiting for this.
    const ready = await Promise.all(photos.map(packed));
    return transaction(["games", "finished", "photos"], "readwrite", async (g, f, p) => {
      for (const game of games) {
        const own = await request(g.get(game.picture));
        if (!own || own.updatedAt < game.updatedAt) g.put(game);
      }
      for (const item of finished) f.put(item);
      for (const photo of ready) p.put(photo);
    });
  },
};
