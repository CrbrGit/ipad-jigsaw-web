// The port must give exactly the results of the iPad app's engine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cutOutlines, Game, PuzzleGrid, SeededRandom } from "../site/js/engine.js";
import { allTexts } from "../site/js/texts.js";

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
    close(Game.create({ picture: "sample", grid: new PuzzleGrid(grid), seed, rotates }).trays[0], tray);
  }
});

const newGame = (count = 100, seed = 7) => Game.create({ picture: "p", grid: PuzzleGrid.closest(count, 1.5), seed });

test("every size can be solved and saved on the way", () => {
  for (const count of [100, 500]) {
    let game = newGame(count);
    const near = game.snapDistance * 0.6;
    for (const { piece } of [...game.trays[0]]) {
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
  assert.equal(game.returnToTray(second, 0), false, "joined pieces stay on the table");
  const stranger = game.takeFromTray(50, { x: game.grid.home(50).x + far, y: game.grid.home(50).y });
  assert.equal(game.drop(stranger).joined, false);
  assert.equal(game.returnToTray(stranger, 0, 0), true);
  assert.equal(game.trays[0][0].piece, 50);
});
test("damaged saves are refused", () => {
  const save = JSON.parse(JSON.stringify(newGame()));
  for (const change of [(s) => s.trays[0].pop(), (s) => { s.version = 2; }, (s) => s.locked.push(3)]) {
    const damaged = structuredClone(save);
    change(damaged);
    assert.throws(() => new Game(damaged));
  }
});
test("texts are complete in both languages", () => {
  const holes = (text) => (text.match(/\{\d\}/g) ?? []).sort().join();
  assert.deepEqual(Object.keys(allTexts.fr), Object.keys(allTexts.en));
  for (const key of Object.keys(allTexts.en)) assert.equal(holes(allTexts.fr[key]), holes(allTexts.en[key]), key);
});
