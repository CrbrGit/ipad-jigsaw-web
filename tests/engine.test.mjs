// The port must give exactly the results of the iPad app's engine.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { cutOutlines, Daily, dailyQueue, nextDaily, Game, PuzzleGrid, SeededRandom } from "../site/js/engine.js";
import { language, webTexts } from "../site/js/texts.js";
import appTexts from "../site/js/app-texts.js";

const vectors = JSON.parse(readFileSync(new URL("vectors.json", import.meta.url)));
const close = (a, b, path = "") => {
  if (typeof b === "number") return assert.ok(Math.abs(a - b) < 1e-9, `${path}: ${a} is not ${b}`);
  if (b && typeof b === "object") {
    assert.equal(Object.keys(a).length, Object.keys(b).length, path);
    for (const key of Object.keys(b)) close(a[key], b[key], `${path}.${key}`);
  } else assert.equal(a, b, path);
};

test("random numbers", () => {
  for (const { seed, values } of vectors.random) {
    const random = new SeededRandom(seed);
    assert.deepEqual(values.map(() => random.next()), values);
  }
});
test("grids", () => {
  for (const { pieceCount, aspect, columns, rows } of vectors.grids) {
    const grid = PuzzleGrid.closest(pieceCount, aspect);
    assert.deepEqual([grid.columns, grid.rows], [columns, rows]);
  }
});
test("cuts", () => { for (const c of vectors.cuts) close(cutOutlines(new PuzzleGrid(c.grid), c.style, c.seed), c.outlines); });
test("new games", () => {
  for (const { grid, seed, rotates, tray } of vectors.newGames) {
    close(Game.create({ picture: "sample", grid: new PuzzleGrid(grid), seed, rotates }).tray, tray);
  }
});

const newGame = (count = 100, seed = 7) => Game.create({ picture: "p", grid: PuzzleGrid.closest(count, 1.5), seed });

test("every size can be solved and saved on the way", () => {
  for (const count of [100, 500]) {
    let game = newGame(count);
    const near = game.snapDistance * 0.6;
    for (const { piece } of [...game.tray]) {
      const home = game.grid.home(piece);
      game.drop(game.takeFromTray(piece, { x: home.x + near, y: home.y - near }));
      if (piece % 40 === 0) {
        const text = JSON.stringify(game);
        game = new Game(JSON.parse(text));
        assert.equal(JSON.stringify(game), text);
      }
    }
    assert.ok(game.isComplete);
    assert.equal(game.progress, 1);
  }
});
test("neighbours join away from the frame and strangers do not", () => {
  const game = newGame(), a = game.grid.home(0), b = game.grid.home(1), far = 5000;
  const first = game.takeFromTray(0, { x: a.x + far, y: a.y });
  game.drop(first);
  const second = game.takeFromTray(1, { x: b.x + far + 2, y: b.y });
  assert.equal(game.drop(second).joined, true);
  assert.equal(game.groups.length, 1);
  assert.equal(game.returnToTray(second), false, "joined pieces stay on the table");
  const stranger = game.takeFromTray(50, { x: game.grid.home(50).x + far, y: game.grid.home(50).y });
  assert.equal(game.drop(stranger).joined, false);
  assert.equal(game.returnToTray(stranger, 0), true);
  assert.equal(game.tray[0].piece, 50);
});
test("damaged saves are refused", () => {
  const save = JSON.parse(JSON.stringify(newGame()));
  for (const change of [(s) => s.trays[0].pop(), (s) => { s.version = 1; }, (s) => s.locked.push(3),
    (s) => { s.groups.push({ id: 0, pieces: [s.trays[0].pop().piece], quarterTurns: 0, offset: { x: "1", y: 0 } }); }]) {
    const damaged = structuredClone(save);
    change(damaged);
    assert.throws(() => new Game(damaged));
  }
});
test("only connected pieces lock", () => {
  const game = newGame(), { columns } = game.grid, centre = 5 * columns + 5, edge = 5;
  const place = (piece) => {
    const home = game.grid.home(piece);
    return game.drop(game.takeFromTray(piece, { x: home.x + 1, y: home.y + 1 }));
  };
  for (const piece of [centre, edge]) {
    const { locked, joined } = place(piece);
    assert.deepEqual([locked, joined], [[], false], "right place, but touching nothing");
  }
  assert.deepEqual(place(0).locked, [0], "a corner holds by itself");
  for (let piece = 1; piece < edge - 1; piece++) assert.deepEqual(place(piece).locked, [piece]);
  assert.deepEqual(place(edge - 1).locked, [edge - 1, edge], "the waiting piece locks with its neighbour");
  assert.deepEqual(game.placeAtHome(centre).locked, [centre], "hints always place");
});
test("following the hints solves a rotated puzzle", () => {
  const game = Game.create({ picture: "p", grid: PuzzleGrid.closest(48, 0.7), seed: 3, rotates: true });
  for (let piece; (piece = game.nextHint()) !== null;) game.placeAtHome(piece);
  assert.equal(game.locked.size, game.grid.pieceCount);
});
test("four turns come back exactly", () => {
  const game = Game.create({ picture: "p", grid: PuzzleGrid.closest(48, 1), seed: 3, rotates: true });
  const id = game.takeFromTray(20, { x: 100, y: 200 }), before = structuredClone(game.group(id));
  for (let i = 0; i < 4; i++) game.rotate(id, { x: 130, y: 170 });
  close(game.group(id), before);
});
test("day numbers and the picture of the day", () => {
  assert.equal(Daily.dayNumber(2026, 12, 30), Math.round((Date.UTC(2026, 11, 30) - Date.UTC(2001, 0, 1)) / 86400000));
  for (const v of vectors.daily) assert.deepEqual([Daily.dayNumber(v.year, v.month, v.day), Daily.seed(v.dayNumber)], [v.dayNumber, v.seed]);
  let last = null;
  const picks = vectors.dailyChoices.map((v) => {
    last = nextDaily(last, v);
    assert.equal(last.picture, v.picture);
    // An addition during the day changes nothing.
    assert.equal(nextDaily(last, { ...v, pictures: ["another", ...v.pictures] }), last);
    return last.picture;
  });
  assert.deepEqual(new Set(picks.slice(4, 6)), new Set(["p8", "p9"]), "new ones first");
  assert.deepEqual(new Set(picks.slice(8, 10)), new Set(["p1", "p6"]), "finished ones last");
  assert.deepEqual(picks.slice(10), picks.slice(0, 6), "then the ones shown longest ago");
});
test("coming days are planned as in the iPad app", () => {
  let last = null;
  for (const v of vectors.dailyQueues) {
    const queue = last && dailyQueue(last, { ...v, length: 5 });
    last = queue?.length ? { day: v.day, picture: queue[0], shown: { ...last.shown, [queue[0]]: v.day }, known: last.known, queue } : nextDaily(last, v);
    last = { ...last, queue: dailyQueue(last, { ...v, length: 5 }) };
    assert.deepEqual([last.picture, last.queue], [v.picture, v.queue], `day ${v.day}`);
  }
});
test("the pictures of the coming days stay planned", () => {
  const ids = Array.from({ length: 100 }, (_, i) => `p${i}`), day = (last) => ({ ...last, picture: last.queue[0], shown: { ...last.shown, [last.queue[0]]: last.day + 1 }, day: last.day + 1 });
  let seed = 1, last = { day: 1, picture: "p0", shown: { p0: 1 }, known: ids };
  const fill = (pictures, finished = []) => { last = { ...last, queue: dailyQueue(last, { pictures, finished, seed: seed++, length: 20 }) }; return last.queue; };
  const first = fill(ids);
  assert.equal(new Set(first).size, 20);
  assert.ok(!first.includes("p0"));
  assert.deepEqual(fill(ids), first, "nothing changes by looking again");
  // A finished one gives way, the others stay in place.
  assert.deepEqual(fill(ids, [first[3]]).slice(0, 19), first.filter((id) => id !== first[3]));
  // New ones go first and then stay planned too.
  const more = [...ids, "new1", "new2"], second = [...last.queue], third = fill(more);
  assert.deepEqual(new Set(third.slice(0, 2)), new Set(["new1", "new2"]));
  assert.deepEqual(third.slice(2), second.slice(0, 18));
  assert.deepEqual(fill(more), third);
  // Everything comes once before anything repeats, removed pictures never.
  const seen = [];
  for (let i = 0; i < 101; i++) { last = day(last); seen.push(last.picture); fill(more.filter((id) => id !== "p50")); }
  assert.equal(new Set(seen.slice(0, 100)).size, 100);
  assert.equal(seen[100], "p0", "then the one shown longest ago");
  assert.ok(!seen.includes("p50"));
  assert.ok(last.queue.length === 20);
});
test("texts are complete in both languages", () => {
  assert.ok(["en", "fr"].includes(language));
  const holes = (text) => (text.match(/%(lld|@)/g) ?? []).join();
  for (const [key, text] of Object.entries(webTexts)) assert.equal(holes(text), holes(key), key);
  assert.deepEqual(Object.keys(appTexts.fr), Object.keys(appTexts.en));
  // Every text used in the code has a translation.
  const folder = new URL("../site/js/", import.meta.url), missing = [];
  for (const file of readdirSync(folder)) {
    if (file.endsWith("texts.js")) continue;
    for (const [, key] of readFileSync(new URL(file, folder), "utf8").matchAll(/\b[tk]\("([^"]+)"/g)) if (!(key in webTexts) && !(key in appTexts.fr)) missing.push(`${file}: ${key}`);
  }
  assert.deepEqual(missing, []);
});
const TABLE = (grid) => ({ left: -100, top: -10, right: grid.width + 100, bottom: grid.height + 10 });
const middleOf = (game, id) => { const g = game.group(id), home = game.grid.home(g.pieces[0]); return { x: home.x + g.offset.x, y: home.y + g.offset.y }; };
test("pieces out of view come back, others stay", () => {
  const game = newGame(), { width, height } = game.grid, area = TABLE(game.grid);
  const far = game.takeFromTray(50, { x: width * 9, y: -height * 9 }), near = game.takeFromTray(51, { x: 10, y: 10 });
  const held = game.takeFromTray(52, { x: -5000, y: 0 });
  game.arrange(area, held);
  close(middleOf(game, far), { x: area.right, y: area.top });
  close(middleOf(game, near), { x: 10, y: 10 });
  close(middleOf(game, held), { x: -5000, y: 0 });
});
test("pieces that come back do not cover each other", () => {
  const game = newGame(), { width, height, cellWidth, cellHeight } = game.grid, area = TABLE(game.grid);
  const ids = Array.from({ length: 30 }, (_, i) => game.takeFromTray(i + 10, { x: width / 2, y: height * (1.2 + i / 100) }));
  game.arrange(area);
  const places = ids.map((id) => middleOf(game, id)), least = Math.min(cellWidth, cellHeight) * 0.44;
  places.forEach((p, i) => {
    assert.ok(p.x >= area.left - 1e-6 && p.x <= area.right + 1e-6 && p.y >= area.top - 1e-6 && p.y <= area.bottom + 1e-6);
    for (const q of places.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= least);
  });
  const before = JSON.stringify(game);
  game.arrange(area);
  assert.equal(JSON.stringify(game), before, "nothing moves twice");
});
test("a larger group goes below smaller ones", () => {
  const game = newGame(), at = { x: 300, y: 300 }, { cellWidth } = game.grid;
  const small = game.takeFromTray(70, at), a = game.takeFromTray(44, at), b = game.takeFromTray(45, { x: at.x + cellWidth, y: at.y });
  assert.ok(game.drop(b).joined);
  assert.equal(game.group(a), undefined);
  game.arrange(TABLE(game.grid));
  assert.deepEqual(game.groups.map((g) => g.id), [b, small]);
});
test("pieces from former sorting trays come back", () => {
  const save = JSON.parse(JSON.stringify(newGame())), [all] = save.trays, count = all.length;
  save.trays = [all.slice(5), all.slice(0, 2), [], all.slice(2, 5)];
  assert.equal(new Game(save).tray.length, count);
});

test("the app takes pictures from two fixed places, and the page allows no others", async () => {
  const { SMALL, LARGE } = await import("../site/js/addresses.js");
  assert.deepEqual([SMALL, LARGE], ["https://crbrgit.github.io/ipad-jigsaw-pictures/", "https://raw.githubusercontent.com/CrbrGit/ipad-jigsaw-pictures/main/"]);
  const policy = readFileSync(new URL("../site/index.html", import.meta.url), "utf8").match(/Content-Security-Policy" content="([^"]+)"/)[1];
  const places = policy.split("; ").find((part) => part.startsWith("connect-src ")).split(" ").slice(1);
  assert.equal(places.length, 3);
  assert.ok(places[0] === "'self'" && places.slice(1).every((place) => place.endsWith("/") && [SMALL, LARGE].some((address) => address.startsWith(place))));
});
