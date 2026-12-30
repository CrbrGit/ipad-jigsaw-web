// One puzzle on the screen, from cutting to the congratulations.
import { Board, BUTTONS, TRAY_HEIGHT } from "./board.js";
import { celebrate, nextShow, SHOWS } from "./celebrate.js";
import { isOwn, loadPicture, pictureFile } from "./pictures.js";
import { Pieces } from "./pieces.js";
import { change, settings, TABLES } from "./settings.js";
import { play, prepareSounds } from "./sounds.js";
import { store } from "./store.js";
import { clock, k, percent, t } from "./texts.js";
import { button, choices, el, icon, iconButton, inform, sheet, shareFile, toggle } from "./ui.js";

const root = document.getElementById("game"), app = document.getElementById("app");
const PRAISE = [k("Beautifully done!"), k("What a picture!"), k("Every piece in its place!"), k("Congratulations!"), k("A masterpiece, piece by piece."),
  k("You have a sharp eye!"), k("Puzzle complete. Well played!"), k("That last piece felt good, didn't it?"), k("Patience pays off!"), k("Picture perfect!"),
  k("Bravo!"), k("You did it!"), k("Magnificent!"), k("Simply wonderful!")];
/** Praise for what was special about this puzzle. */
const detail = (pieces, hints) => hints === 0 && pieces >= 90 ? t("%lld pieces without a single hint. Impressive!", pieces)
  : pieces >= 180 ? t("All %lld pieces! That takes real patience.", pieces) : t("You put all %lld pieces in their place.", pieces);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const figure = (value, label) => el("div", { class: "figure" }, el("b", {}, value), el("span", {}, label));

let warned = false;
async function stored(work) {
  try { return await work; } catch (error) {
    console.error(error);
    if (!warned) { warned = true; inform(t("Your progress could not be saved"), t("Check that this iPad has free storage.")); }
    return undefined;
  }
}

/** Plays `game` until the player leaves it or is done. */
export async function openGame(game) {
  prepareSounds();
  warned = false;
  const busy = el("p", { class: "busy", role: "status" }, t("Cutting the pieces…"));
  root.style.setProperty("--table", TABLES[settings.table][1]);
  root.replaceChildren(busy);
  root.hidden = false;
  app.hidden = true;
  const picture = await loadPicture(game.picture);
  if (!picture) {
    leave();
    await inform(t("This picture is no longer available"));
    return;
  }
  const pieces = await Pieces.make(game, picture, (part) => { busy.textContent = `${t("Cutting the pieces…")} ${percent(part)}`; });
  await stored(store.save(game));
  await new Promise((resolve) => table(game, pieces, picture, busy, resolve));
  leave();
}

function leave() {
  root.hidden = true;
  root.replaceChildren();
  app.hidden = false;
}

function table(game, pieces, picture, busy, resolve) {
  const abort = new AbortController(), on = (target, type, handler) => target.addEventListener(type, handler, { signal: abort.signal });
  let board, result, show, menu = null, reference = null;
  const time = el("span", { class: "time", hidden: !settings.showTimer, "aria-label": t("Time played") }, clock(game.elapsedSeconds));
  const note = el("p", { class: "tray-note", id: "tray-note", role: "status" });
  note.style.height = `${TRAY_HEIGHT}px`;
  const closeMenu = () => { menu?.remove(); menu = null; };
  /** A small window below the button that opened it. */
  const openMenu = (opener, name, ...content) => {
    if (menu?.dataset.name === name) return closeMenu();
    closeMenu();
    menu = el("div", { class: "menu", "data-name": name }, ...content);
    root.append(menu);
    if (!root.classList.contains("sides")) menu.style.right = `${Math.max(12, innerWidth - opener.getBoundingClientRect().right - 40)}px`;
  };
  const save = () => { if (!game.isComplete) stored(store.save(game)); };
  const exit = () => { clearInterval(ticking); abort.abort(); board.close(); resolve(); };

  const trays = game.trays.map((_, i) => el("button", {
    type: "button", id: `tray-${i}`, "aria-label": i ? t("Sorting tray %lld", i) : t("Main tray"), onclick: () => { board.selectTray(i); update(); },
  }, el("span", { class: "words" }, i ? t("Tray %lld", i) : t("Pieces")), el("b", {})));
  const edges = el("button", { type: "button", id: "edges", onclick: () => { board.setEdgesOnly(!board.edgesOnly); update(); } }, icon("edges"), el("span", { class: "words" }, t("Edges Only")));
  const showPicture = iconButton("photos", t("Show Picture"), () => {
    if (reference) { reference.remove(); reference = null; } else { reference = referencePicture(picture, () => { reference = null; update(); }); root.append(reference); }
    update();
  }, { id: "show-picture" });
  const update = () => {
    trays.forEach((tray, i) => {
      tray.lastChild.textContent = String(game.trays[i].length);
      tray.setAttribute("aria-pressed", String(board.selectedTray === i));
    });
    const chosen = board.selectedTray;
    note.textContent = board.trayPieces.length ? "" : game.trays[chosen].length ? t("No edge pieces left here.")
      : chosen ? t("Drag pieces onto the “Tray %lld” button to sort them, for example all the sky.", chosen) : t("No pieces left here.");
    edges.setAttribute("aria-pressed", String(board.edgesOnly));
    showPicture.setAttribute("aria-pressed", String(Boolean(reference)));
    surface.setAttribute("aria-label", `${t("Puzzle table")}, ${percent(game.progress)}`);
  };

  const surface = el("canvas", { class: "lifted", role: "img" });
  const bar = el("div", { class: "bar" }, el("div", {},
    iconButton("back", t("Back to Puzzles"), () => { if (!board.testing && !board.done) { save(); exit(); } }, { id: "back" }), time), el("div", {},
    iconButton("bulb", t("Hint"), (e) => openMenu(e.currentTarget, "hint",
      button(t("Show Where a Piece Goes"), () => { closeMenu(); board.showHint(); update(); }, { id: "hint-show" }),
      button(t("Place a Piece for Me"), () => { closeMenu(); board.placeOnePiece(); update(); }, { id: "hint-place" })), { id: "hint" }),
    showPicture,
    iconButton("sliders", t("Table Options"), (e) => openMenu(e.currentTarget, "options",
      toggle(t("Faint Picture on the Table"), null, settings.ghost, (ghost) => { change({ ghost }); board.setGhost(ghost); }, { id: "ghost" }),
      toggle(t("Sounds"), null, settings.sounds, (sounds) => { change({ sounds }); prepareSounds(); }, { id: "table-sounds" }),
      toggle(t("Show Timer"), null, settings.showTimer, (showTimer) => { change({ showTimer }); time.hidden = !showTimer; }),
      tableChoice((colour) => { root.style.setProperty("--table", colour); board.setTable(colour); }),
      button(t("Speed Test"), () => { closeMenu(); speedTest(); }, { id: "speed-test" })), { id: "options" }),
    iconButton("fit", t("Fit to Screen"), () => { if (!board.testing) board.fit(); }, { id: "fit" })));
  /** Puts the upper controls beside the picture instead of above when that makes it larger. */
  const freeArea = (width, bottom) => {
    const inset = parseFloat(getComputedStyle(root).paddingTop) || 0, { width: w, height: h } = game.grid;
    const above = { left: 12, right: width - 12, top: inset + 66, bottom }, beside = { left: 72, right: width - 72, top: inset + 10, bottom };
    const scale = (a) => Math.min((a.right - a.left) / w, (a.bottom - a.top) / h), sides = scale(beside) > scale(above);
    root.classList.toggle("sides", sides);
    return sides ? beside : above;
  };
  const trayBar = el("div", { class: "tray-bar" }, ...trays, el("span", { class: "space" }), edges,
    el("button", { type: "button", id: "shuffle", "aria-label": t("Shuffle Tray"), onclick: () => board.shuffleTray() }, icon("shuffle"), el("span", { class: "words" }, t("Shuffle"))));
  trayBar.style.bottom = `calc(${TRAY_HEIGHT + 8}px + env(safe-area-inset-bottom))`;
  root.replaceChildren(el("div", { class: "board" }, el("canvas", { class: "table" }), el("canvas", { class: "tray" }), surface), note, bar, trayBar, busy);

  board = new Board(root.firstChild, {
    game, pieces, table: TABLES[settings.table][1], ghost: settings.ghost, freeArea,
    onChange: () => { save(); update(); },
    onSnap: () => play("snap"),
    onHover: (tray) => trays.forEach((element, i) => element.classList.toggle("target", i === tray)),
    trayAt: (x, y) => {
      const i = trays.findIndex((tray) => { const r = tray.getBoundingClientRect(); return x > r.left - 6 && x < r.right + 6 && y > r.top - 6 && y < r.bottom + 6; });
      return i < 0 ? null : i;
    },
    onComplete: () => {
      // Kept at once: closing the app during the celebration loses nothing.
      result = stored(store.finish(game));
      show = nextShow();
      play("finish");
      closeMenu();
      reference?.remove();
      bar.hidden = trayBar.hidden = note.hidden = true;
      if (calm.matches) return;
      const rain = el("canvas", { class: "show" });
      root.append(rain);
      celebrate(rain, show);
    },
    onDone: async () => {
      const isBest = await result, file = await pictureFile(game.picture);
      const name = PRAISE[Math.floor(Math.random() * PRAISE.length)];
      const done = button(t("Done"), exit, { class: "main", id: "done" });
      root.append(el("div", { class: "finish", role: "dialog", "aria-label": t(name), "data-show": show },
        el("div", { class: "symbol", "aria-hidden": "true" }, SHOWS[show]), el("h2", {}, t(name)), el("p", { class: "detail" }, detail(game.grid.pieceCount, game.hintsUsed)),
        isBest ? el("p", { class: "best" }, icon("star"), t("New personal best!")) : null,
        el("div", { class: "figures" }, figure(clock(game.elapsedSeconds), t("Time")), figure(String(game.grid.pieceCount), t("Pieces")), figure(String(game.hintsUsed), t("Hints"))),
        el("div", { class: "row" }, file ? button(t("Share"), () => shareFile(asFile(file, game.picture)), {}) : null, done)));
      done.focus({ preventScroll: true });
    },
  });
  busy.hidden = true;
  update();

  const ticking = setInterval(() => {
    if (document.hidden || board.testing || board.done) return;
    game.elapsedSeconds++;
    time.textContent = clock(game.elapsedSeconds);
  }, 1000);
  on(document, "visibilitychange", () => { if (document.hidden && !board.testing) save(); });
  on(surface, "pointerdown", closeMenu);

  async function speedTest() {
    busy.textContent = t("Speed test running…");
    busy.hidden = false;
    bar.inert = trayBar.inert = true;
    const measured = await board.measure();
    bar.inert = trayBar.inert = false;
    busy.hidden = true;
    if (abort.signal.aborted) return;
    if (!measured) { inform(t("The speed test was interrupted")); return; }
    const { idle, table, piece } = measured, r = Math.round;
    await inform(t("Speed Test"), [
      t("%lld loose pieces", game.grid.pieceCount), t("Most this device allows now: %lld frames per second", r(idle.fps)),
      r(idle.fps) <= 32 ? t("Low Power Mode limits this to 30.") : null,
      t("Moving the table: %lld, slow frames %lld ms", r(table.fps), r(table.slow)), t("Moving a piece: %lld, slow frames %lld ms", r(piece.fps), r(piece.slow)),
    ].filter(Boolean).join("\n"));
  }
}

export const asFile = (blob, id) => new File([blob], `${(isOwn(id) ? "puzzle" : id)}.jpg`, { type: "image/jpeg" });

export const tableChoice = (onchange) => choices(t("Table"), Object.entries(TABLES).map(([key, [name, colour]]) => {
  const swatch = el("i", {});
  swatch.style.background = colour;
  return [key, swatch, { "aria-label": t(name), title: t(name) }];
}), settings.table, (key) => { change({ table: key }); onchange?.(TABLES[key][1]); }, "swatches");

/** The finished picture in a small window that can be moved, and enlarged with a tap. */
function referencePicture(picture, onclose) {
  const image = picture.cloneNode();
  image.alt = t("Finished picture");
  image.draggable = false;
  const panel = el("div", { class: "reference" }, image, iconButton("close", t("Hide Picture"), () => { panel.remove(); onclose(); }));
  let from = null, offset = { x: 0, y: 0 }, moved = false;
  image.addEventListener("pointerdown", (e) => { image.setPointerCapture?.(e.pointerId); from = { x: e.clientX - offset.x, y: e.clientY - offset.y }; moved = false; });
  image.addEventListener("pointermove", (e) => {
    if (!from) return;
    const next = { x: e.clientX - from.x, y: e.clientY - from.y };
    if (!moved && Math.hypot(next.x - offset.x, next.y - offset.y) < 6) return;
    moved = true;
    offset = next;
    panel.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
  });
  image.addEventListener("pointercancel", () => { from = null; });
  image.addEventListener("pointerup", () => { if (from && !moved) panel.classList.toggle("large"); from = null; });
  return panel;
}

