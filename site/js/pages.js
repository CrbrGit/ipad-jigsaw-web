// The four pages of the app. Each returns its content, freshly read from the store.
import { createBackup, photoRecord, readBackup } from "./backup.js";
import { chooseCrop } from "./crop.js";
import { dailyPicture } from "./daily.js";
import { KEEP_ALL, offline, runningVersion, savePictures } from "./offline.js";
import { catalog, decode, exists, forget, isOwn, ownThumbnail, photoTitle, pictureFile, smallFile, storedPictures, title } from "./pictures.js";
import { asFile, figure, tableChoice } from "./play.js";
import { change, settings } from "./settings.js";
import { store } from "./store.js";
import { clock, date, k, language, percent, t } from "./texts.js";
import { button, choices, confirmed, el, icon, iconButton, inform, sheet, shareFile, toggle } from "./ui.js";

const CATEGORIES = [["all", k("All"), "grid"], ["nature", k("Nature"), "nature"], ["animals", k("Animals"), "animals"], ["cities", k("Cities"), "cities"],
  ["art", k("Art"), "art"], ["space", k("Space"), "space"], ["food", k("Food"), "food"]];
let category = "all", unfinishedOnly = false;

/** The six categories and, after them, folders of the library with other names. */
function categories() {
  const names = new Set(CATEGORIES.map(([id]) => id)), used = new Set(catalog.map((p) => p.category));
  const more = [...used].filter((name) => name && !names.has(name)).sort((a, b) => a.localeCompare(b, language)).map((name) => [name, name, "folder"]);
  return [...CATEGORIES.map(([id, name, symbol]) => [id, t(name), symbol]), ...more, ...used.has("") ? [["", t("Other"), "folder"]] : []];
}

const STEP = 60, shown = new Map();
/** A grid that creates its cards while the player scrolls. `name` remembers how many, so that returning to the page finds the same place. */
function growingGrid(name, items, create) {
  const end = el("div", { class: "end" }), grid = el("div", { class: "grid" });
  let count = 0;
  const grow = (to) => { grid.append(...items.slice(count, to).map(create)); count = Math.min(to, items.length); shown.set(name, count); end.hidden = count === items.length; };
  grow(Math.max(STEP, shown.get(name) ?? 0));
  const watch = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    grow(count + STEP);
    // Asks again, in case the end is still in reach.
    watch.unobserve(end);
    if (count < items.length) watch.observe(end);
  }, { rootMargin: "1200px" });
  if (count < items.length) watch.observe(end);
  return [grid, end];
}

const inView = new Set();
const views = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) if (isIntersecting) { inView.add(target); load(target); } else inView.delete(target);
}, { rootMargin: "300px" });
/** Shows a small picture from the library. One not on this device is fetched only if it stays in view, so that scrolling past thousands fetches few. */
async function load(img) {
  const id = img.dataset.small;
  let file = await smallFile(id, false);
  if (!file) {
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    if (inView.has(img)) file = await smallFile(id, true);
  }
  // Without a file it is tried again when it next comes into view.
  if (!file || img.src) return;
  views.unobserve(img);
  inView.delete(img);
  const url = URL.createObjectURL(file);
  img.onload = img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}
function image(id, photos) {
  const img = el("img", { alt: "", decoding: "async", draggable: false, "data-small": id });
  if (isOwn(id)) img.src = ownThumbnail(id, photos); else views.observe(img);
  return img;
}

function card(id, name, photos, { progress, done, away, extra, ...properties }) {
  return el("button", { type: "button", class: "card", ...properties },
    el("span", { class: "frame" }, image(id, photos),
      progress !== undefined ? el("progress", { max: 1, value: progress, "aria-label": t("In progress, %@", percent(progress)) }) : null,
      done ? el("span", { class: "badge", role: "img", "aria-label": t("Finished") }, icon("check")) : null,
      away ? el("span", { class: "badge away", role: "img", "aria-label": t("Loads when opened") }, icon("cloud")) : null),
    el("span", { class: "name" }, name), extra);
}

export async function puzzlesPage({ choose, resume }) {
  const [games, finished, photos] = await Promise.all([store.games(), store.finished(), store.photos()]);
  const progress = new Map(games.map((g) => [g.picture, g.progress])), done = new Set(finished.map((f) => f.picture));
  const stored = await storedPictures().catch(() => new Set());
  const daily = dailyPicture([...done], navigator.onLine && catalog.length <= KEEP_ALL ? null : stored);
  savePictures();
  const chips = categories();
  if (!chips.some(([id]) => id === category)) category = "all";
  const list = el("div", { class: "page" });
  const fill = () => {
    const wanted = catalog.filter((p) => (category === "all" || p.category === category) && !(unfinishedOnly && done.has(p.id)));
    list.replaceChildren(...wanted.length ? growingGrid(`${category}/${unfinishedOnly}`, wanted, (p) => card(p.id, title(p.id), photos, {
      progress: progress.get(p.id), done: done.has(p.id), away: catalog.length > KEEP_ALL && !stored.has(p.id), onclick: () => choose(p.id), "data-picture": p.id,
    })) : [el("p", { class: "note" }, t("You have finished all of these."))]);
  };
  fill();
  const open = games.filter((g) => exists(g.picture, photos));
  return el("div", { class: "page" },
    daily ? el("button", { type: "button", class: "daily", id: "daily", onclick: () => choose(daily.id, true) }, image(daily.id),
      el("span", { class: "caption" }, el("small", {}, t("Puzzle of the Day")), el("b", {}, title(daily.id)), el("small", {}, date(Date.now(), { weekday: "long", day: "numeric", month: "long" })))) : null,
    open.length ? [el("h2", {}, t("Continue")), el("div", { class: "strip" }, ...open.map((g) => card(g.picture, title(g.picture), photos, {
      progress: g.progress, "data-continue": g.picture, onclick: () => resume(g.picture),
    })))] : null,
    !daily ? el("div", { class: "empty", id: "no-pictures" }, icon("photos"), el("h2", {}, t("No pictures yet")),
      el("p", {}, t("The pictures come from the internet. Check the connection, then open the app again."))) : [
    choices(t("Puzzles"), chips.map(([id, name, symbol]) => [id, el("span", {}, icon(symbol), name), {}]), category, (id) => { category = id; fill(); }, "chips"),
    done.size ? toggle(t("Hide finished puzzles"), null, unfinishedOnly, (on) => { unfinishedOnly = on; fill(); }, { id: "unfinished" }) : null,
    list]);
}

export async function photosPage({ choose, show }) {
  const [photos, games, finished] = await Promise.all([store.photos(), store.games(), store.finished()]);
  const progress = new Map(games.map((g) => [g.picture, g.progress])), done = new Set(finished.map((f) => f.picture));
  const add = async (file) => {
    if (!file) return;
    const picture = await decode(file);
    if (!picture || Math.min(picture.naturalWidth, picture.naturalHeight) < 200) { await inform(t("This picture could not be opened")); return; }
    const part = await chooseCrop(picture);
    if (!part) return;
    try {
      const photo = await photoRecord(picture, part);
      await store.addPhoto(photo);
      await show();
      choose(photo.id);
    } catch (error) {
      console.error(error);
      await inform(t("This picture could not be opened"), t("Check that this iPad has free storage."));
    }
  };
  const input = el("input", { type: "file", accept: "image/*", hidden: true, id: "photo-file", onchange: () => { const [file] = input.files; input.value = ""; add(file); } });
  const pick = button(t("Choose Photo"), () => input.click(), { class: "main", id: "choose-photo" });
  const remove = async (photo) => {
    const text = t("Its puzzle in progress and finished results are removed too. The original photo is not touched.");
    if (!await confirmed(t("Delete this picture?"), text, t("Delete Picture"))) return;
    await store.removePhoto(photo.id);
    forget(photo.id);
    show();
  };
  const page = el("div", { class: "page" }, input, photos.length
    ? [el("div", {}, pick), el("div", { class: "grid" }, ...photos.map((photo) => el("div", { class: "own" },
      card(photo.id, photoTitle(photo), photos, { progress: progress.get(photo.id), done: done.has(photo.id), onclick: () => choose(photo.id), "data-picture": photo.id }),
      iconButton("trash", t("Delete"), () => remove(photo)))))]
    : el("div", { class: "empty" }, icon("photos"), el("h2", {}, t("Make puzzles from your own pictures")),
      el("p", {}, t("Choose a photo or a file, or drop a picture here. It stays on this iPad.")), pick,
      navigator.standalone === false ? el("p", { class: "note" }, t("Install the app first: photos and results are kept separately in Safari.")) : null));
  page.addEventListener("dragover", (e) => { e.preventDefault(); page.classList.add("target"); });
  page.addEventListener("dragleave", () => page.classList.remove("target"));
  page.addEventListener("drop", (e) => { e.preventDefault(); page.classList.remove("target"); add(e.dataTransfer.files[0]); });
  return page;
}

/** Real piece counts differ slightly from the size chosen, hence the lower thresholds. */
export function milestones(finished) {
  const pieces = finished.reduce((sum, f) => sum + f.pieces, 0);
  return [
    [k("First puzzle"), finished.length >= 1], [k("10 puzzles"), finished.length >= 10], [k("50 puzzles"), finished.length >= 50],
    [k("1,000 pieces placed"), pieces >= 1000], [k("10,000 pieces placed"), pieces >= 10_000],
    [k("A 500-piece puzzle"), finished.some((f) => f.pieces >= 450)],
    [k("100 pieces without a hint"), finished.some((f) => f.pieces >= 90 && f.hints === 0)],
    [k("A puzzle with rotated pieces"), finished.some((f) => f.rotates)],
  ];
}

export async function finishedPage({ choose, show }) {
  const [all, photos] = await Promise.all([store.finished(), store.photos()]);
  const finished = all.filter((f) => exists(f.picture, photos));
  if (!finished.length) return el("div", { class: "empty" }, icon("trophy"), el("h2", {}, t("No finished puzzles yet")), el("p", {}, t("Every puzzle you complete is kept here.")));
  const minutes = Math.floor(finished.reduce((sum, f) => sum + f.seconds, 0) / 60);
  const details = async (item) => {
    const file = await pictureFile(item.picture);
    const picture = file ? await decode(file) : image(item.picture, photos);
    if (picture) picture.alt = title(item.picture);
    const row = (label, value) => el("div", { class: "line" }, el("span", {}, label), el("b", {}, value));
    const answer = await sheet(title(item.picture), (close) => [
      picture ? el("div", { class: "large-picture" }, picture) : null,
      el("div", { class: "list" }, row(t("Finished"), date(item.finishedAt, { dateStyle: "long", timeStyle: "short" })), row(t("Pieces"), String(item.pieces)),
        row(t("Time"), clock(item.seconds)), row(t("Hints"), String(item.hints)), row(t("Rotated pieces"), item.rotates ? t("Yes") : t("No"))),
      el("footer", { class: "row" }, file ? button(t("Share"), () => shareFile(asFile(file, item.picture))) : null, button(t("Play Again"), () => close("again"), { class: "main", id: "again" })),
    ], { actions: (close) => [iconButton("trash", t("Delete"), async () => { if (await confirmed(t("Remove this result?"), "", t("Remove"))) close("remove"); }, { class: "plain" })] });
    if (answer === "again") choose(item.picture);
    if (answer === "remove") { await store.removeFinished(item.id); show(); }
  };
  return el("div", { class: "page" },
    el("section", { class: "panel" },
      el("div", { class: "figures" }, figure(finished.length.toLocaleString(language), t("Puzzles finished")), figure(finished.reduce((sum, f) => sum + f.pieces, 0).toLocaleString(language), t("Pieces placed")),
        figure(minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`, t("Time played"))),
      el("h3", {}, t("Milestones")),
      el("ul", { class: "milestones" }, ...milestones(finished).map(([name, reached]) => el("li", { class: reached ? "reached" : "", "aria-label": `${t(name)}: ${reached ? t("Reached") : t("Not reached yet")}` }, icon("star"), t(name))))),
    ...growingGrid("finished", finished, (item) => card(item.picture, title(item.picture), photos, {
      "data-finished": item.picture, onclick: () => details(item),
      extra: el("small", {}, `${t("%lld pieces", item.pieces)} · ${clock(item.seconds)} · ${date(item.finishedAt, { day: "numeric", month: "short" })}`),
    })));
}

export async function settingsPage({ show }) {
  const saveBackup = async (e) => {
    const opener = e.currentTarget;
    opener.disabled = true;
    opener.textContent = t("Preparing…");
    try {
      const file = await createBackup();
      // A second tap, because the share window may only open directly after one.
      await sheet(t("Backup"), (close) => [el("p", {}, t("The backup is ready.")),
        el("footer", { class: "row" }, button(t("Save Backup"), async () => { await shareFile(file); close(); }, { class: "main", id: "save-backup" }))], { className: "small" });
    } catch (error) { console.error(error); await inform(t("Your data could not be read")); }
    show();
  };
  const input = el("input", { type: "file", accept: ".json,application/json", hidden: true, id: "backup-file", onchange: async () => {
    const [file] = input.files;
    input.value = "";
    if (!file) return;
    let backup;
    try { backup = await readBackup(file); } catch { await inform(t("This file is not a usable backup")); return; }
    const content = t("%lld puzzles in progress, %lld results, %lld photos", backup.games.length, backup.finished.length, backup.photos.length);
    if (!await confirmed(t("Add this backup to what is on this device?"), content, t("Restore"), false)) return;
    try {
      await store.merge(backup);
      for (const photo of backup.photos) forget(photo.id);
      change(backup.settings);
      await inform(t("The backup was restored."));
    } catch (error) { console.error(error); await inform(t("Your progress could not be saved"), t("Check that this iPad has free storage.")); }
    show();
  } });
  const version = await runningVersion();
  return el("div", { class: "page narrow" },
    el("h3", {}, t("Playing")),
    el("div", { class: "list" }, toggle(t("Sounds"), null, settings.sounds, (sounds) => change({ sounds }), { id: "sounds" }), toggle(t("Animations"), null, settings.animations, (animations) => change({ animations }), { id: "animations" }), toggle(t("Show Timer"), null, settings.showTimer, (showTimer) => change({ showTimer })),
      el("div", { class: "line" }, el("span", {}, t("Table")), tableChoice())),
    el("h3", {}, t("Offline")),
    el("div", { class: "list" }, el("p", { id: "offline-status", role: "status", "data-ready": String(offline.ready) }, offline.text),
      navigator.standalone === false ? el("p", {}, t("To install: Share button, then “Add to Home Screen”.")) : null),
    el("h3", {}, t("Backup")),
    el("div", { class: "list" }, el("p", {}, t("A backup holds your puzzles in progress, results and photos.")),
      el("div", { class: "row" }, button(t("Create Backup"), saveBackup, { id: "create-backup" }), button(t("Restore Backup"), () => input.click(), { id: "restore-backup" })), input),
    el("h3", {}, t("Picture Credits")),
    el("div", { class: "list", id: "credits" }, el("p", {}, t("Author, source and licence of a picture are shown before its puzzle starts, under “About this picture”.")),
      el("p", {}, t("NASA pictures are used under NASA's media guidelines. NASA does not endorse this app."))),
    el("p", { class: "note" }, t("No ads, no purchases, no tracking. The app only connects to its own server, to load and update itself, and to GitHub, for the pictures; your pictures and results stay on this device.")),
    version ? el("p", { class: "note" }, t("Version %@", version)) : null);
}
