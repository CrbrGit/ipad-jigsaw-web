import { cutOutlines, Daily, Game, PuzzleGrid } from "./engine.js";
import { today } from "./daily.js";
import { decode, known, pictureFile, remember, title } from "./pictures.js";
import { change, settings, SIZES } from "./settings.js";
import { store } from "./store.js";
import { clock, percent, t } from "./texts.js";
import { button, choices, confirmed, el, icon, inform, sheet, toggle } from "./ui.js";

// For the automated tests: starts with all but three pieces placed.
const nearlyDone = new URLSearchParams(location.search).has("nearly-done");

/** Who made the picture and where it comes from. */
function about(picture) {
  const { author, license, source } = picture ?? {};
  if (!author && !license && !source) return null;
  return el("details", { class: "about", id: "about" }, el("summary", {}, t("About this picture")),
    author || license ? el("p", {}, [author, license].filter(Boolean).join(" · ")) : null, source ? el("p", { class: "source" }, source) : null);
}

/** Lets the player choose the difficulty, with the cut drawn over the picture. Gives a game to play, or undefined. */
export async function setup(id, daily) {
  // Shows a sign, by the style sheet and after a moment, while a picture is fetched.
  document.body.classList.add("waiting");
  let image;
  try { const file = await pictureFile(id); image = file && await decode(file); } finally { document.body.classList.remove("waiting"); }
  if (!image) { await inform(t("This picture is not saved on this device yet. Connect to the internet and try again.")); return undefined; }
  const saved = await store.game(id), results = (await store.finished()).filter((f) => f.picture === id);
  const seed = daily ? Daily.seed(today()) : crypto.getRandomValues(new Uint32Array(1))[0];
  const aspect = image.naturalWidth / image.naturalHeight;
  const canvas = el("canvas", { class: "preview" }), best = el("p", { class: "best" });
  const grid = () => PuzzleGrid.closest(settings.pieceCount, aspect);

  const draw = () => {
    const w = Math.min(520, 260 * aspect), h = w / aspect, ratio = 2, g = grid(), scale = w * ratio / g.width;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    canvas.style.width = `${w}px`;
    canvas.style.aspectRatio = `${w} / ${h}`;
    const ctx = canvas.getContext("2d"), path = new Path2D();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const { start, curves } of cutOutlines(g, settings.cutStyle, seed)) {
      path.moveTo(start.x, start.y);
      for (const { control1: a, control2: b, end } of curves) path.bezierCurveTo(a.x, a.y, b.x, b.y, end.x, end.y);
    }
    ctx.scale(scale, scale);
    for (const [colour, line] of [["rgb(0 0 0 / .45)", 2.6], ["rgb(255 255 255 / .75)", 1.2]]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = line / scale;
      ctx.stroke(path);
    }
    const times = results.filter((f) => f.pieces === g.pieceCount && f.rotates === settings.rotates).map((f) => f.seconds);
    best.replaceChildren(...times.length ? [icon("star"), t("Your best time: %@", clock(Math.min(...times)))] : []);
  };
  const create = () => {
    const game = Game.create({ picture: id, grid: grid(), style: settings.cutStyle, seed, rotates: settings.rotates });
    if (nearlyDone) for (const { piece } of game.tray.slice(3)) game.placeAtHome(piece);
    return game;
  };
  draw();
  remember(id);
  return sheet(title(id), (close) => [
    canvas,
    el("div", { class: "line" }, el("h3", {}, t("Number of pieces")), best),
    choices(t("Number of pieces"), SIZES.map((n) => [n, String(n), { "aria-label": t("%lld pieces", n), id: `size-${n}` }]), settings.pieceCount,
      (n) => { change({ pieceCount: n }); draw(); }, "sizes"),
    choices(t("Cut"), [["classic", t("Classic cut")], ["irregular", t("Irregular cut")]], settings.cutStyle, (style) => { change({ cutStyle: style }); draw(); }),
    toggle(t("Rotated pieces"), t("Pieces start turned. Tap one to turn it."), settings.rotates, (on) => { change({ rotates: on }); draw(); }, { id: "rotates" }),
    el("footer", { class: "row" }, saved
      ? [button(t("Continue (%@)", percent(saved.progress)), () => close(saved), { class: "main", id: "continue" }),
        button(t("New Puzzle"), async () => {
          if (await confirmed(t("Start over?"), t("Your puzzle in progress with this picture will be replaced."), t("Start New Puzzle"))) close(create());
        }, { id: "new" })]
      : button(t("Start"), () => close(create()), { class: "main", id: "start" })),
    about(known.get(id)),
  ]);
}
