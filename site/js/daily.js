import { Daily, nextDaily } from "./engine.js";
import { catalog } from "./pictures.js";

const KEY = "jigsaw-daily";
let current = null;

/** Number of the current day in the iPad's time zone. */
export function today(now = new Date()) { return Daily.dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate()); }

function read() {
  try {
    const last = JSON.parse(localStorage.getItem(KEY));
    return Number.isInteger(last?.day) && typeof last.picture === "string" && Array.isArray(last.known) && last.shown && typeof last.shown === "object" ? last : null;
  } catch { return null; }
}

/** The catalog entry of today's picture. The first call of a day chooses it. */
export function dailyPicture(finished) {
  const last = current ?? read();
  current = nextDaily(last, { day: today(), pictures: catalog.map((p) => p.id), finished, seed: crypto.getRandomValues(new Uint32Array(1))[0] });
  if (current !== last) try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* Kept until the app is closed. */ }
  return catalog.find((p) => p.id === current.picture);
}
