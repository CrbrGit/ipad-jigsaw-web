import { Daily, dailyQueue, nextDaily } from "./engine.js";
import { catalog } from "./pictures.js";

const KEY = "jigsaw-daily";
/** Days for which the pictures are chosen, and stored on the device, in advance. */
const AHEAD = 50;
let current = null;

/** Number of the current day in the iPad's time zone. */
export function today(now = new Date()) { return Daily.dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate()); }

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];

function read() {
  try {
    const last = JSON.parse(localStorage.getItem(KEY));
    if (!Number.isInteger(last?.day) || typeof last.picture !== "string" || !Array.isArray(last.known) || !last.shown || typeof last.shown !== "object") return null;
    return { ...last, queue: Array.isArray(last.queue) ? last.queue : [] };
  } catch { return null; }
}

/**
 * The catalog entry of today's picture, or undefined while there are no pictures. The first call of a day chooses it, and `upcoming` then names those after it.
 * Pictures in `stored`, those on this device, are preferred, so that a missing connection does not matter.
 */
export function dailyPicture(finished, stored = null) {
  if (!catalog.length) return undefined;
  const last = current ?? read(), day = today(), pictures = catalog.map((p) => p.id);
  const fill = (choice) => dailyQueue(choice, { pictures, finished, seed: seed(), length: AHEAD });
  const queue = last ? fill(last) : [];
  let next = last;
  if (!last || last.day !== day || !pictures.includes(last.picture)) {
    const planned = (stored && queue.find((id) => stored.has(id))) ?? queue[0];
    next = planned === undefined
      ? nextDaily(last, { day, pictures, finished, seed: seed() })
      : { day, picture: planned, shown: { ...last.shown, [planned]: day }, known: last.known };
  }
  const choice = { ...next, queue: fill({ ...next, queue }) };
  if (JSON.stringify(choice) !== JSON.stringify(last)) try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch { /* Kept until the app is closed. */ }
  current = choice;
  return catalog.find((p) => p.id === current.picture);
}

/** Ids of today's picture and those of the coming days. */
export const upcoming = () => (current ? [current.picture, ...current.queue] : []);
