import assert from "node:assert/strict";
import { test } from "node:test";
import { dragTo, inTray, onBoard, painted, placeOf, saved, start, stored, visit } from "./browser.mjs";

const PICTURE = "hallstatt";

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
  // Zoomed in it moves, but the middle of the screen always shows picture.
  await page.mouse.move(560, 350);
  await page.mouse.wheel(0, -400);
  for (let i = 0; i < 6; i++) await swipe(page, 500, 300);
  const corner = await frame(page);
  await shot("pushed-to-the-corner");
  assert.ok(corner.left > 70 && corner.left < 330 && corner.top > 10 && corner.top < 180, JSON.stringify(corner));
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

const finish = async (page) => {
  await start(page, PICTURE, 24);
  for (let i = 0; i < 3; i++) { await page.click("#hint"); await page.click("#hint-place"); }
  await page.waitForSelector("canvas.show");
};

/** Top and bottom of what is drawn on the table, judged by its middle column against the plain table in the corner. */
const area = (page) => page.evaluate(() => {
  const canvas = document.querySelector("canvas.table"), ctx = canvas.getContext("2d"), { data } = ctx.getImageData(canvas.width >> 1, 0, 1, canvas.height), [r, g, b] = ctx.getImageData(1, 1, 1, 1).data;
  const rows = [];
  for (let y = 0; y < canvas.height; y++) if (Math.abs(data[y * 4] - r) + Math.abs(data[y * 4 + 1] - g) + Math.abs(data[y * 4 + 2] - b) > 12) rows.push(y);
  const ratio = canvas.height / innerHeight;
  return { top: rows[0] / ratio, bottom: rows.at(-1) / ratio };
});

test("four different shows, each really drawn", async (t) => {
  const { page, server, problems, shot } = await visit(t, { query: "?nearly-done" });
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
    assert.ok(alone.bottom - alone.top > 740, JSON.stringify(alone));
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
