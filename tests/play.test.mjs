import assert from "node:assert/strict";
import { test } from "node:test";
import { HALLSTATT, dragTo, inTray, onBoard, painted, placeOf, saved, start, stored, visit } from "./browser.mjs";

const PICTURE = HALLSTATT;

test("drag, scroll, sort, save and resume", async (t) => {
  const { page, problems, elsewhere, shot } = await visit(t);
  await start(page, PICTURE, 100);
  const count = (await saved(page)).trays[0].length;
  assert.ok(count >= 90 && count <= 110, `${count} pieces`);
  await dragTo(page, inTray(0), [400, 300]);
  await dragTo(page, inTray(0), [700, 400]);
  let game = await saved(page);
  assert.equal(game.trays[0].length, count - 2);
  assert.equal(game.groups.length + game.locked.length, 2);
  await painted(page);
  await shot("board");

  // Sideways in the tray scrolls and takes nothing out.
  await page.mouse.move(900, 780); await page.mouse.down(); await page.mouse.move(300, 775, { steps: 10 }); await page.mouse.up();
  assert.equal((await saved(page)).trays[0].length, count - 2);
  // Back into the tray.
  await dragTo(page, [400, 300], [500, 785]);
  assert.equal((await saved(page)).trays[0].length, count - 1);
  assert.equal(await page.textContent("#piece-count"), `${count - 1} pieces`);
  // Almost sideways out of the tray: first scrolls, then still takes the piece.
  await page.mouse.move(900, 790); await page.mouse.down(); await page.mouse.move(300, 640, { steps: 20 }); await page.mouse.up();
  game = await saved(page);
  assert.equal(game.trays[0].length, count - 2);
  const order = JSON.stringify(game.trays[0]);
  await page.click("#shuffle");
  assert.notEqual(JSON.stringify((await saved(page)).trays[0]), order);
  await page.click("#edges");
  await page.click("#show-picture");
  await page.waitForTimeout(300);
  await shot("edges-and-picture");
  await page.click("#options");
  await page.click("label:has(#ghost)");
  await page.click("label:has(#table-sounds)");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("jigsaw-settings")).sounds), false);
  await page.click('.menu [data-value="oak"]');
  await page.waitForTimeout(200);
  await shot("options");

  await page.click("#back");
  await page.waitForSelector(`[data-continue="${PICTURE}"]`);
  await page.reload();
  game = await saved(page);
  await page.click(`[data-continue="${PICTURE}"]`);
  await onBoard(page);
  assert.deepEqual((await saved(page)).groups, game.groups);
  assert.deepEqual(problems, []);
  assert.deepEqual(elsewhere, []);
});

test("a rotated puzzle from the first to the last piece, only connected pieces lock", async (t) => {
  const { page, problems, shot } = await visit(t);
  await start(page, PICTURE, 12, { rotates: true });
  const { columns } = (await saved(page)).grid, total = (await saved(page)).trays[0].length, inner = columns + 1;
  const put = async (piece) => {
    const { trays: [tray] } = await saved(page), index = tray.findIndex((e) => e.piece === piece);
    for (let turns = tray[index].quarterTurns; turns % 4; turns++) await page.mouse.click(...inTray(index));
    assert.equal((await saved(page)).trays[0][index].quarterTurns, 0);
    await dragTo(page, inTray(index), await placeOf(page, piece));
  };
  await put(inner);
  await put(1);
  let game = await saved(page);
  assert.deepEqual(game.locked, [], "right place, but nothing to hold on to");
  // A tap turns a loose piece; three more bring it back.
  const at = await placeOf(page, inner);
  await page.mouse.click(...at);
  const turned = (await saved(page)).groups.find((g) => g.pieces.includes(inner));
  assert.equal(turned.quarterTurns, 1);
  await page.waitForTimeout(200);
  await shot("rotated");
  for (let i = 0; i < 3; i++) await page.mouse.click(...at);
  await put(0);
  game = await saved(page);
  assert.ok([0, 1, inner].every((p) => game.locked.includes(p)), `locked with the corner: ${game.locked}`);
  for (let piece = 2; piece < total; piece++) if (piece !== inner) await put(piece);
  await page.waitForSelector("#done", { state: "visible" });
  await page.waitForTimeout(700);
  await shot("done");
  await page.click("#done");
  const [result] = await stored(page, "finished");
  assert.deepEqual([result.picture, result.pieces, result.rotates, result.hints], [PICTURE, total, true, 0]);
  assert.equal(await saved(page), undefined);
  assert.deepEqual(problems, []);
});

test("hints show and place", async (t) => {
  const { page, problems, shot } = await visit(t, { query: "?nearly-done" });
  await start(page, PICTURE, 100);
  await page.click("#edges");
  if (!(await page.textContent("#tray-note"))) await page.click("#edges");
  await page.click("#hint");
  await page.click("#hint-show");
  await page.waitForTimeout(300);
  await shot("hint");
  assert.equal((await saved(page)).hintsUsed, 1);
  for (let left = 2; left >= 0; left--) {
    await page.click("#hint");
    await page.click("#hint-place");
    if (left) assert.equal((await saved(page)).trays[0].length, left);
  }
  await page.waitForSelector("#done", { state: "visible" });
  await page.click("#done");
  assert.equal((await stored(page, "finished"))[0].hints, 4);
  assert.deepEqual(problems, []);
});

test("two fingers zoom without moving pieces", async (t) => {
  const { page, problems, shot } = await visit(t);
  await start(page, PICTURE, 100);
  await dragTo(page, inTray(0), [400, 300]);
  const before = (await saved(page)).groups;
  await page.evaluate(() => {
    const canvas = document.querySelector(".lifted");
    canvas.setPointerCapture = () => {};
    const send = (type, id, x, y) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: "touch" }));
    send("pointerdown", 11, 600, 420); send("pointerdown", 12, 700, 420);
    for (let i = 1; i <= 10; i++) { send("pointermove", 11, 600 - i * 15, 420); send("pointermove", 12, 700 + i * 15, 420); }
    send("pointerup", 11, 450, 420); send("pointerup", 12, 850, 420);
  });
  await page.waitForTimeout(200);
  await shot("zoomed");
  assert.deepEqual((await saved(page)).groups, before);
  await page.click("#fit");
  assert.deepEqual(problems, []);
});

test("500 pieces, speed test, puzzle unchanged by it", async (t) => {
  const { page, problems, shot } = await visit(t);
  await start(page, PICTURE, 500);
  await dragTo(page, inTray(0), [400, 300]);
  const before = await saved(page);
  await page.click("#options");
  await page.click("#speed-test");
  await page.waitForSelector(".box[open]", { timeout: 60_000 });
  const text = await page.textContent(".box p");
  assert.match(text, /Most this device allows now: \d+/);
  t.diagnostic(text.replace(/\n+/g, " | "));
  await shot("speed-test");
  await page.click(".box button");
  await page.click("#back");
  const now = await saved(page);
  assert.deepEqual([now.groups, now.trays, now.locked], [before.groups, before.trays, before.locked]);
  assert.deepEqual(problems, []);
});

/** Where the picture's frame is on the screen, found by its light outline in the pixels of the middle row and column. */
const frame = (page) => page.evaluate(() => {
  const canvas = document.querySelector(".table"), ctx = canvas.getContext("2d"), r = devicePixelRatio, { width, height } = canvas;
  const edges = (data) => {
    const marks = [];
    for (let i = 0; i < data.length; i += 4) if (data[i] > 95) marks.push(i / 4 / r);
    return [marks[0], marks.at(-1)];
  };
  const [left, right] = edges(ctx.getImageData(0, height * 0.4, width, 1).data), [top, bottom] = edges(ctx.getImageData(width / 2, 0, 1, height).data);
  return { left, right, top, bottom };
});
const swipe = async (page, dx, dy) => {
  await page.mouse.move(560, 350); await page.mouse.down(); await page.mouse.move(560 + dx, 350 + dy, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(150);
};

/** Whether two frames agree but for rounding; sides that are undefined do not count. */
const same = (now, wanted) => { for (const [side, at] of Object.entries(wanted)) if (at !== undefined) assert.ok(Math.abs(now[side] - at) <= 2, `${side}: ${JSON.stringify(now)} is not ${JSON.stringify(wanted)}`); };

test("the picture starts as large as possible and cannot be pushed away", async (t) => {
  const { page, problems, shot } = await visit(t);
  await start(page, PICTURE, 100);
  await page.waitForTimeout(200);
  const first = await frame(page);
  t.diagnostic(`frame ${JSON.stringify(first)}`);
  assert.ok(first.top < 16 && first.bottom > 834 - 116 - 60 - 4 && first.bottom < 834 - 116 - 48, "from the top edge to the buttons");
  // Nothing covers it, and the buttons are all on the screen.
  const boxes = await page.evaluate(() => [...document.querySelectorAll("#game button")].map((b) => { const r = b.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }));
  for (const b of boxes) {
    assert.ok(b.left >= 0 && b.right <= 1112, JSON.stringify(b));
    assert.ok(b.right <= first.left || b.left >= first.right || b.top >= first.bottom - 5, `covers the picture: ${JSON.stringify(b)}`);
  }
  for (const [dx, dy] of [[500, 300], [-500, -300]]) {
    await swipe(page, dx, dy);
    const now = await frame(page);
    assert.ok(now.left >= 60 && now.right <= 1112 - 60 && now.top >= 0 && now.bottom <= first.bottom + 2, `still whole: ${JSON.stringify(now)}`);
  }
  // Zooming out does nothing more.
  await page.mouse.move(560, 350);
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(150);
  same(await frame(page), { ...first, left: undefined, right: undefined });
  await page.click("#fit");
  await page.waitForTimeout(150);
  same(await frame(page), first);
  // Zoomed in it moves, but the middle of the screen always shows picture.
  await page.mouse.move(560, 350);
  await page.mouse.wheel(0, -400);
  for (let i = 0; i < 6; i++) await swipe(page, 500, 300);
  const corner = await frame(page);
  await shot("pushed-to-the-corner");
  assert.ok(corner.left > 70 && corner.left < 330 && corner.top > 10 && corner.top < 180, JSON.stringify(corner));
  assert.deepEqual(problems, []);
});

test("turning the screen fits the picture again, but not in the background", async (t) => {
  const { page, problems, shot } = await visit(t);
  await start(page, PICTURE, 100);
  await page.waitForTimeout(200);
  const wide = await frame(page), zoomIn = async (x, y) => { await page.mouse.move(x, y); await page.mouse.wheel(0, -400); await page.waitForTimeout(150); };
  const turn = async (width, height) => { await page.setViewportSize({ width, height }); await page.waitForTimeout(400); };
  // Away from the middle, where `frame` looks for the edges.
  await dragTo(page, inTray(0), [250, 600]);
  await zoomIn(560, 350);
  assert.ok((await frame(page)).bottom === undefined || Math.abs((await frame(page)).bottom - wide.bottom) > 20, "zoomed in");
  await turn(834, 1112);
  const upright = await frame(page);
  await shot("turned-after-zoom");
  assert.ok(upright.left < 30 && upright.right > 834 - 30, `whole width: ${JSON.stringify(upright)}`);
  await page.click("#fit");
  await page.waitForTimeout(150);
  same(await frame(page), upright);
  await zoomIn(400, 500);
  await turn(1112, 834);
  same(await frame(page), wide);

  // iPadOS may turn an app in the background, only to take a picture of it.
  await zoomIn(560, 350);
  const zoomed = await frame(page), pieces = (await saved(page)).groups;
  const hide = (hidden) => page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { value, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await hide(true);
  await turn(834, 1112);
  await turn(1112, 834);
  await hide(false);
  await page.waitForTimeout(300);
  assert.deepEqual(await frame(page), zoomed);
  await hide(true);
  assert.deepEqual((await saved(page)).groups, pieces);
  assert.deepEqual(problems, []);
});

test("the buttons fit upright in both languages", async (t) => {
  for (const language of ["en-GB", "fr-FR"]) {
    const { page, shot } = await visit(t, { language, size: { width: 834, height: 1112 } });
    await start(page, PICTURE, 500);
    await page.waitForTimeout(200);
    await shot(`upright-${language.slice(0, 2)}`);
    const rights = await page.evaluate(() => [...document.querySelectorAll("#game button")].map((b) => b.getBoundingClientRect().right));
    assert.ok(Math.max(...rights) <= 834 - 10, `${language}: ${Math.max(...rights)}`);
  }
});

const finish = async (page, sign = "canvas.show") => {
  await start(page, PICTURE, 24);
  for (let i = 0; i < 3; i++) { await page.click("#hint"); await page.click("#hint-place"); }
  await page.waitForSelector(sign);
};

/** Top and bottom of what is drawn on the table, judged by its middle column against the plain table in the corner. */
const area = (page) => page.evaluate(() => {
  const canvas = document.querySelector("canvas.table"), ctx = canvas.getContext("2d"), { data } = ctx.getImageData(canvas.width >> 1, 0, 1, canvas.height), [r, g, b] = ctx.getImageData(1, 1, 1, 1).data;
  const rows = [];
  for (let y = 0; y < canvas.height; y++) if (Math.abs(data[y * 4] - r) + Math.abs(data[y * 4 + 1] - g) + Math.abs(data[y * 4 + 2] - b) > 12) rows.push(y);
  const ratio = canvas.height / innerHeight;
  return { top: rows[0] / ratio, bottom: rows.at(-1) / ratio };
});

test("four different shows, each really drawn, also when the device asks for less motion", async (t) => {
  const { page, server, problems, shot } = await visit(t, { query: "?nearly-done", reduced: true });
  for (const name of ["confetti", "balloons", "fireworks", "stars"]) {
    await page.goto(`${server.url}?nearly-done&show=${name}`);
    await finish(page);
    // First the finished puzzle and the show alone, large.
    await page.waitForTimeout(3300);
    assert.equal(await page.locator(".finish").count(), 0);
    await shot(`show-${name}`);
    const alone = await area(page);
    assert.ok(await page.locator("canvas.tray").isHidden(), "nothing covers the picture");
    await page.waitForSelector("#done");
    await page.waitForTimeout(900);
    // Then the message, and the whole picture still visible above it.
    const beside = await area(page), message = await page.locator(".finish").boundingBox();
    assert.ok(alone.bottom - alone.top > 700, JSON.stringify(alone));
    assert.ok(beside.top >= 0 && beside.bottom <= message.y && beside.bottom - beside.top > 500, JSON.stringify([beside, message]));
    const drawn = await page.evaluate(() => {
      const canvas = document.querySelector("canvas.show"), { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height), colours = new Set();
      for (let i = 0; i < data.length; i += 4 * 13) if (data[i + 3] > 200 || Math.max(data[i], data[i + 1], data[i + 2]) > 90) colours.add(data[i] >> 4 << 8 | data[i + 1] >> 4 << 4 | data[i + 2] >> 4);
      return colours.size;
    });
    assert.ok(drawn > 5, `${name}: ${drawn} colours`);
    assert.equal(await page.getAttribute(".finish", "data-show"), name);
    await shot(`message-${name}`);
    await page.click("#done");
  }
  assert.deepEqual(problems, []);
});

test("without animations, a setting, the message comes without a show", async (t) => {
  const { page, server, problems } = await visit(t);
  await page.click("#tab-settings");
  await page.click("label:has(#animations)");
  await page.goto(`${server.url}?nearly-done`);
  await finish(page, "#done");
  assert.equal(await page.locator("canvas.show").count(), 0);
  assert.deepEqual(problems, []);
});

test("never the same show twice in a row", async (t) => {
  const { page, problems } = await visit(t, { query: "?nearly-done" }), seen = [];
  for (let i = 0; i < 4; i++) {
    await finish(page);
    // A tap skips the wait.
    await page.waitForTimeout(1000);
    await page.mouse.click(500, 300);
    seen.push(await page.waitForSelector(".finish", { timeout: 1500 }).then((e) => e.getAttribute("data-show")));
    await page.click("#done");
  }
  assert.ok(seen.every((name, i) => name !== seen[i - 1]), seen.join());
  assert.deepEqual(problems, []);
});

/** Middle of each loose group on the screen, with the board fitted. */
const loose = (page) => page.evaluate(async () => {
  const { store } = await import("./js/store.js"), { PuzzleGrid, rotated } = await import("./js/engine.js");
  const { grid: saved, groups } = (await store.games())[0].data, grid = new PuzzleGrid(saved);
  const sides = document.getElementById("game").classList.contains("sides"), top = sides ? 10 : 66, bottom = innerHeight - 116 - 60;
  const zoom = Math.min((innerWidth - (sides ? 144 : 24)) / grid.width, (bottom - top) / grid.height);
  return groups.map((g) => {
    const mean = (axis) => g.pieces.reduce((sum, p) => sum + rotated(grid.home(p), g.quarterTurns)[axis], 0) / g.pieces.length + g.offset[axis];
    return { pieces: g.pieces, x: (innerWidth - grid.width * zoom) / 2 + mean("x") * zoom, y: top + (bottom - top - grid.height * zoom) / 2 + mean("y") * zoom };
  });
});
const inView = (groups, width, height) => {
  for (const g of groups) assert.ok(g.x >= 11 && g.x <= width - 11 && g.y >= 9 && g.y <= height - 116 - 59, JSON.stringify(g));
};

test("loose pieces stay in view after turning the screen, zooming out and dropping on the tray", async (t) => {
  const { page, problems, shot } = await visit(t, { size: { width: 834, height: 1112 } });
  await start(page, PICTURE, 100);
  await dragTo(page, inTray(0, 1112), [300, 900]);
  await dragTo(page, inTray(0, 1112), [300, 925]);
  assert.equal((await saved(page)).groups.length, 2);
  await page.setViewportSize({ width: 1112, height: 834 });
  await page.waitForTimeout(300);
  await dragTo(page, inTray(0), [600, 300]);
  let groups = await loose(page);
  assert.equal(groups.length, 3);
  inView(groups, 1112, 834);
  await shot("turned");

  await page.mouse.move(556, 330);
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(100);
  await dragTo(page, inTray(0), [30, 100]);
  groups = await loose(page);
  assert.equal(groups.length, 4);
  inView(groups, 1112, 834);
  await page.click("#fit");

  // Two joined pieces cannot go back into the tray, and must not end up behind it.
  const { grid: { columns, rows }, trays: [tray], groups: out } = await saved(page), free = new Set(tray.map((e) => e.piece)), used = out.flatMap((g) => g.pieces);
  const first = tray.map((e) => e.piece).find((p) => {
    const c = p % columns, r = Math.floor(p / columns);
    return c > 1 && c < columns - 3 && r > 1 && r < rows - 2 && free.has(p + 1) && ![p - 1, p + 2, p - columns, p + columns, p + 1 - columns, p + 1 + columns].some((n) => used.includes(n));
  });
  for (const piece of [first, first + 1]) {
    // Brings the piece to the start of the tray by shuffling.
    let index;
    for (let i = 0; i < 200; i++) {
      index = (await saved(page)).trays[0].findIndex((e) => e.piece === piece);
      if (index < 10) break;
      await page.click("#shuffle");
    }
    await dragTo(page, inTray(index), await placeOf(page, piece));
  }
  const pair = (await saved(page)).groups.find((g) => g.pieces.includes(first));
  assert.equal(pair.pieces.length, 2);
  await page.mouse.move(...await placeOf(page, first));
  await page.mouse.down(); await page.mouse.move(556, 700, { steps: 5 }); await page.mouse.move(556, 800, { steps: 5 }); await page.mouse.up();
  groups = await loose(page);
  assert.equal(groups.find((g) => g.pieces.includes(first)).pieces.length, 2);
  inView(groups, 1112, 834);
  assert.deepEqual(problems, []);
});

for (const told of [true, false]) {
  test(`no piece stays invisible when the browser drops what was drawn${told ? "" : " and does not tell"}`, async (t) => {
    const { page, problems, shot } = await visit(t);
    await page.evaluate(() => {
      const canvases = window.canvases = [], create = document.createElement.bind(document);
      document.createElement = (name, ...rest) => { const made = create(name, ...rest); if (name === "canvas") canvases.push(made); return made; };
      // A lost canvas ignores drawing. Drawing is as slow as on an older iPad.
      for (const name of ["drawImage", "fill", "stroke", "fillRect"]) {
        const real = CanvasRenderingContext2D.prototype[name];
        CanvasRenderingContext2D.prototype[name] = function (...args) {
          if (window.slow && name === "stroke" && !this.canvas.isConnected) for (const from = performance.now(); performance.now() - from < 3;);
          if (this.canvas.lost) return;
          real.apply(this, args);
        };
      }
    });
    await start(page, PICTURE, 100);
    const pieces = (await saved(page)).trays[0].length;
    const result = await page.evaluate(async ([told, count]) => {
      const all = window.canvases.filter((c) => c.width > 800), sheet = all[0], { store } = await import("./js/store.js"), { PuzzleGrid } = await import("./js/engine.js");
      const grid = new PuzzleGrid((await store.games())[0].data.grid), margin = Math.max(grid.cellWidth, grid.cellHeight) * 0.4;
      // Pieces are square with equal margins on the sheet: its columns follow from its size.
      const ratio = (grid.cellWidth + 2 * margin) / (grid.cellHeight + 2 * margin);
      let columns = 1;
      for (let c = 1, best = Infinity; c <= count; c++) {
        const error = Math.abs(sheet.width / c / (sheet.height / Math.ceil(count / c)) - ratio);
        if (error < best) { best = error; columns = c; }
      }
      const width = sheet.width / columns, height = sheet.height / Math.ceil(count / columns);
      // Copied together and read once: reading a large canvas is expensive.
      const blank = () => {
        const probe = new OffscreenCanvas(count, 1).getContext("2d");
        for (let i = 0; i < count; i++) probe.drawImage(sheet, Math.floor((i % columns + 0.5) * width), Math.floor((Math.floor(i / columns) + 0.5) * height), 1, 1, i, 0, 1, 1);
        const { data } = probe.getImageData(0, 0, count, 1);
        return Array.from({ length: count }, (_, i) => i).filter((i) => data[i * 4 + 3] === 0);
      };
      const before = blank().length;
      for (const c of all) {
        c.lost = true;
        const ctx = c.getContext("2d");
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.restore();
      }
      const lost = blank().length;
      window.slow = true;
      if (told) {
        // The sheet with the pieces comes back last, when drawing has already begun.
        for (const c of [...all.slice(1), sheet]) setTimeout(() => { c.lost = false; c.dispatchEvent(new Event("contextrestored")); });
      } else {
        for (const c of all) c.lost = false;
        document.dispatchEvent(new Event("visibilitychange"));
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
      window.slow = false;
      return { before, lost, after: blank() };
    }, [told, pieces]);
    assert.deepEqual(result, { before: 0, lost: pieces, after: [] });
    await shot(`restored-${told}`);
    assert.deepEqual(problems, []);
  });
}
