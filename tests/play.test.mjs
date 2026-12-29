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
  // Back into the tray, and onto the button of another one.
  await dragTo(page, [400, 300], [500, 785]);
  assert.equal((await saved(page)).trays[0].length, count - 1);
  const box = await page.locator("#tray-2").boundingBox();
  await dragTo(page, [700, 400], [box.x + box.width / 2, box.y + box.height / 2]);
  assert.equal((await saved(page)).trays[2].length, 1);
  await page.click("#tray-2");
  assert.equal(await page.getAttribute("#tray-2", "aria-pressed"), "true");
  await dragTo(page, inTray(0), [300, 300]);
  game = await saved(page);
  assert.deepEqual([game.trays[2].length, game.groups.length], [0, 1]);
  await page.click("#tray-0");
  const order = JSON.stringify(game.trays[0]);
  await page.click("#shuffle");
  assert.notEqual(JSON.stringify((await saved(page)).trays[0]), order);
  await page.click("#edges");
  await page.click("#show-picture");
  await page.waitForTimeout(300);
  await shot("edges-and-picture");
  await page.click("#options");
  await page.click("label:has(#ghost)");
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
