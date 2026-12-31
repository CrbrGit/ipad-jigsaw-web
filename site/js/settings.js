const KEY = "jigsaw-settings";
const defaults = { sounds: true, animations: true, showTimer: true, ghost: false, table: "slate", pieceCount: 48, cutStyle: "classic", rotates: false };
export const SIZES = [12, 24, 48, 100, 200, 300, 500];
/** Name (a text to translate) and colour of each table. */
export const TABLES = {
  slate: ["Slate", "#40454d"], felt: ["Green Felt", "#21543d"], navy: ["Navy", "#1c2b4f"],
  plum: ["Plum", "#47294a"], oak: ["Oak", "#87613d"], linen: ["Linen", "#d4c9b5"],
};

/** Keeps only known settings with usable values, wherever they come from. */
export function cleaned(values) {
  const result = { ...defaults };
  for (const key of Object.keys(defaults)) if (typeof values?.[key] === typeof defaults[key]) result[key] = values[key];
  if (!Object.hasOwn(TABLES, result.table)) result.table = defaults.table;
  if (!SIZES.includes(result.pieceCount)) result.pieceCount = defaults.pieceCount;
  if (!["classic", "irregular"].includes(result.cutStyle)) result.cutStyle = defaults.cutStyle;
  return result;
}

function read() {
  try { return cleaned(JSON.parse(localStorage.getItem(KEY))); } catch { return { ...defaults }; }
}

export const settings = read();
/** Whether the player switched animations off. What the device asks for does not count: the game is dull without them. */
export const calm = () => !settings.animations;
const dress = () => globalThis.document?.documentElement.classList.toggle("calm", calm());
dress();
export function change(values) {
  Object.assign(settings, cleaned({ ...settings, ...values }));
  dress();
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* Kept until the app is closed. */ }
}
