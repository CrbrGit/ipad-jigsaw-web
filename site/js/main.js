import { Game, PuzzleGrid } from "./engine.js";
import { Pieces } from "./pieces.js";
import { Board } from "./board.js";
import { language, t } from "./texts.js";

const $ = (id) => document.getElementById(id);
const SAVE = "jigsaw-prototype-save";
// For the automated tests: starts with all but three pieces placed.
const nearlyDone = new URLSearchParams(location.search).has("nearly-done");
let board = null, clock = 0;

document.documentElement.lang = language;
document.title = t("title");
for (const element of document.querySelectorAll("[data-text]")) element.textContent = t(element.dataset.text);
for (const element of document.querySelectorAll("[data-label]")) element.setAttribute("aria-label", t(element.dataset.label));
const installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
$("install").hidden = Boolean(installed);

function load() {
  try { return new Game(JSON.parse(localStorage.getItem(SAVE))); } catch { return null; }
}

let warned = false;
function save(game) {
  try {
    if (game.isComplete) localStorage.removeItem(SAVE); else localStorage.setItem(SAVE, JSON.stringify(game));
  } catch {
    if (!warned) { warned = true; message(t("saveFailed")); }
  }
}

function message(text) {
  $("message-text").textContent = text;
  if (!$("message").open) $("message").showModal();
}

function showMenu() {
  clearInterval(clock);
  board?.close();
  board = null;
  $("game").hidden = true;
  $("menu").hidden = false;
  const saved = load();
  $("continue").hidden = !saved;
  if (saved) $("continue").textContent = t("continue", Math.floor(saved.progress * 100));
}

const time = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

async function open(game) {
  $("menu").hidden = true;
  $("game").hidden = false;
  $("done").hidden = true;
  $("busy").hidden = false;
  $("edges").setAttribute("aria-pressed", "false");
  $("time").textContent = time(game.elapsedSeconds);
  try {
    const picture = $("picture");
    await picture.decode();
    const pieces = await Pieces.make(game, picture, (part) => { $("busy").textContent = `${t("cutting")} ${Math.round(part * 100)}%`; });
    save(game);
    board = new Board($("board"), {
      game, pieces, topInset: $("bar").getBoundingClientRect().bottom + 8,
      onChange: () => save(game),
      onDone: () => {
        $("done-time").textContent = t("time", time(game.elapsedSeconds));
        $("done").hidden = false;
      },
    });
    clock = setInterval(() => {
      if (document.hidden || board?.testing || game.isComplete) return;
      game.elapsedSeconds++;
      $("time").textContent = time(game.elapsedSeconds);
    }, 1000);
  } catch (error) {
    console.error(error);
    showMenu();
    message(t("failed"));
  } finally {
    $("busy").hidden = true;
    $("busy").textContent = t("cutting");
  }
}

for (const button of document.querySelectorAll("[data-pieces]")) {
  const count = Number(button.dataset.pieces);
  button.textContent = t("start", count);
  button.addEventListener("click", () => {
    if (load() && !confirm(t("restart"))) return;
    const picture = $("picture");
    const aspect = Number(picture.getAttribute("width")) / Number(picture.getAttribute("height"));
    const game = Game.create({ picture: "hallstatt", grid: PuzzleGrid.closest(count, aspect), seed: crypto.getRandomValues(new Uint32Array(1))[0] });
    if (nearlyDone) for (const { piece } of game.trays[0].slice(3)) game.placeAtHome(piece);
    open(game);
  });
}
$("continue").addEventListener("click", () => { const game = load(); if (game) open(game); else showMenu(); });
const leave = () => { if (board && !board.testing) { save(board.game); showMenu(); } };
$("back").addEventListener("click", leave);
$("done-back").addEventListener("click", leave);
$("fit").addEventListener("click", () => { if (!board?.testing) board?.fit(); });
$("edges").addEventListener("click", () => {
  if (!board || board.testing) return;
  board.setEdgesOnly(!board.edgesOnly);
  $("edges").setAttribute("aria-pressed", String(board.edgesOnly));
});
$("test").addEventListener("click", async () => {
  if (!board || board.testing || board.done) return;
  const tested = board;
  $("busy").textContent = t("testing");
  $("busy").hidden = false;
  const result = await tested.measure();
  $("busy").hidden = true;
  $("busy").textContent = t("cutting");
  if (!result) return message(t("stopped"));
  const n = (value) => value.toLocaleString(language, { maximumFractionDigits: 0 });
  message(t("result", tested.grid.pieceCount, n(result.table.fps), n(result.table.slow), n(result.piece.fps), n(result.piece.slow)));
});
$("message-ok").addEventListener("click", () => $("message").close());
document.addEventListener("visibilitychange", () => { if (document.hidden && board && !board.testing) save(board.game); });

// Offline: everything is stored by sw.js on the first visit.
async function prepareOffline() {
  const status = $("offline");
  if (!("serviceWorker" in navigator)) { status.textContent = t("offlineNo"); return; }
  status.textContent = t("offlineWait");
  try {
    await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
    await navigator.serviceWorker.ready;
    status.textContent = t("offlineReady");
    status.dataset.ready = "true";
    await navigator.storage?.persist?.();
  } catch (error) {
    // Without a connection the registration fails, but an earlier visit may already have stored everything.
    if (navigator.serviceWorker.controller) { status.textContent = t("offlineReady"); status.dataset.ready = "true"; }
    else { console.error(error); status.textContent = t("offlineNo"); }
  }
}

showMenu();
prepareOffline();
