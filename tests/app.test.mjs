// Plays the real pages in WebKit, Safari's engine, on a screen like an iPad Air 3. Needs Playwright.
import assert from "node:assert/strict";
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const { webkit } = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), "package.json"))("playwright");
const site = fileURLToPath(new URL("../site/", import.meta.url));
const shots = fileURLToPath(new URL("../shots/", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg", ".png": "image/png", ".webmanifest": "application/manifest+json" };
let browser;

/** Serves the site in a subfolder, as a real server might. */
async function serve() {
  const server = createServer((request, response) => {
    const path = normalize(new URL(request.url, "http://x").pathname);
    const file = join(site, path.replace(/^\/puzzle\//, "") || "index.html");
    if (!path.startsWith("/puzzle/") || !existsSync(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { "content-type": types[extname(file)] });
    createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}/puzzle/`, stop: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }) };
}

async function visit(t, { language = "en-GB", query = "", size = { width: 1112, height: 834 } } = {}) {
  const server = await serve();
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, locale: language });
  const page = await context.newPage(), problems = [], elsewhere = [];
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("request", (r) => { if (!r.url().startsWith(server.url) && !/^(data|blob):/.test(r.url())) elsewhere.push(r.url()); });
  t.after(async () => { await context.close(); await server.stop(); });
  await page.goto(server.url + query);
  // Playwright adds an inline style for each screenshot, which our security policy refuses: not a fault of the page.
  const shot = async (name) => {
    const already = problems.length;
    await page.screenshot({ path: `${shots}${name}.png` });
    await page.waitForTimeout(100);
    problems.push(...problems.splice(already).filter((text) => !text.startsWith("Refused to apply a stylesheet")));
  };
  return { page, server, problems, elsewhere, shot };
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("jigsaw-prototype-save")));
const start = async (page, count) => {
  await page.click(`[data-pieces="${count}"]`);
  await page.waitForSelector("#busy", { state: "hidden" });
};
/** Waits until the board shows pieces, judged by the pixels themselves. Returns the number of colours in table and tray. */
const painted = async (page) => (await page.waitForFunction(() => {
  const colours = (id) => {
    const canvas = document.getElementById(id), { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    const seen = new Set();
    for (let i = 0; i < data.length; i += 4 * 97) seen.add(data[i] << 16 | data[i + 1] << 8 | data[i + 2]);
    return seen.size;
  };
  const result = [colours("table"), colours("tray")];
  return result.every((n) => n > 200) && result;
}, null, { timeout: 15_000, polling: 250 })).jsonValue();
/** Whether the picture on the menu is really drawn, not just loaded. */
const menuPicture = (page) => page.evaluate(async () => {
  const picture = document.getElementById("picture");
  await picture.decode();
  const ctx = Object.assign(document.createElement("canvas"), { width: 64, height: 64 }).getContext("2d");
  ctx.drawImage(picture, 0, 0, 64, 64);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return new Set(new Uint32Array(ctx.getImageData(0, 0, 64, 64).data.buffer)).size;
});
const dragTo = async (page, from, to) => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0], from[1] - 30, { steps: 4 });
  await page.mouse.move(...to, { steps: 8 });
  await page.mouse.up();
};

before(async () => { mkdirSync(shots, { recursive: true }); browser = await webkit.launch(); });
after(() => browser.close());

test("drag, scroll, save and resume", async (t) => {
  const { page, problems, elsewhere, shot } = await visit(t);
  await shot("menu");
  await start(page, 100);
  const count = (await saved(page)).trays[0].length;
  assert.ok(count >= 90 && count <= 110, `${count} pieces`);
  await dragTo(page, [60, 780], [400, 300]);
  await dragTo(page, [60, 780], [700, 400]);
  let game = await saved(page);
  assert.equal(game.trays[0].length, count - 2);
  assert.equal(game.groups.length + game.locked.length, 2);
  await painted(page);
  await shot("board");

  // Sideways in the tray scrolls and takes nothing out.
  await page.mouse.move(900, 780); await page.mouse.down(); await page.mouse.move(300, 775, { steps: 10 }); await page.mouse.up();
  assert.equal((await saved(page)).trays[0].length, count - 2);
  // A piece can go back into the tray.
  await dragTo(page, [400, 300], [500, 785]);
  assert.equal((await saved(page)).trays[0].length, count - 1);
  await page.click("#edges");
  await page.waitForTimeout(200);
  await shot("edges");

  await page.click("#back");
  assert.match(await page.textContent("#continue"), /Continue/);
  await page.reload();
  game = await saved(page);
  await page.click("#continue");
  await page.waitForSelector("#busy", { state: "hidden" });
  assert.deepEqual((await saved(page)).groups, game.groups);
  assert.deepEqual(problems, []);
  assert.deepEqual(elsewhere, []);
});

test("two fingers zoom without moving pieces", async (t) => {
  const { page, problems, shot } = await visit(t);
  await start(page, 100);
  await dragTo(page, [60, 780], [400, 300]);
  const before = (await saved(page)).groups;
  await page.evaluate(() => {
    const canvas = document.getElementById("lifted");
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

test("finishing the puzzle", async (t) => {
  const { page, problems, shot } = await visit(t, { query: "?nearly-done" });
  await start(page, 100);
  for (let left = 3; left > 0; left--) {
    // Where the first piece in the tray belongs, computed from the fitted board.
    const target = await page.evaluate(async () => {
      const { PuzzleGrid } = await import("./js/engine.js");
      const game = JSON.parse(localStorage.getItem("jigsaw-prototype-save")), grid = new PuzzleGrid(game.grid);
      const home = grid.home(game.trays[0][0].piece), top = document.getElementById("bar").getBoundingClientRect().bottom + 8;
      const trayTop = innerHeight - 116, zoom = Math.min((innerWidth - 40) / grid.width, (trayTop - top - 20) / grid.height);
      return [(innerWidth - grid.width * zoom) / 2 + home.x * zoom, top + (trayTop - 20 - top - grid.height * zoom) / 2 + home.y * zoom];
    });
    await dragTo(page, [58, 780], target);
    if (left > 1) assert.equal((await saved(page)).trays[0].length, left - 1);
  }
  await page.waitForSelector("#done", { state: "visible" });
  await shot("done");
  await page.click("#done-back");
  assert.equal(await page.isVisible("#continue"), false);
  assert.deepEqual(problems, []);
});

test("500 pieces, speed test, puzzle unchanged by it", async (t) => {
  const { page, problems, shot } = await visit(t);
  await start(page, 500);
  await dragTo(page, [60, 780], [400, 300]);
  const before = await saved(page);
  await page.click("#test");
  await page.waitForTimeout(1500);
  await shot("speed-test");
  await page.waitForSelector("#message[open]", { timeout: 60_000 });
  const text = await page.textContent("#message-text");
  assert.match(text, /\d+ frames per second/);
  t.diagnostic(text.replace(/\n+/g, " | "));
  await page.click("#message-ok");
  await page.click("#back");
  const now = await saved(page);
  assert.deepEqual([now.groups, now.trays, now.locked], [before.groups, before.trays, before.locked]);
  assert.deepEqual(problems, []);
});

test("works with the server switched off", async (t) => {
  const { page, server, shot } = await visit(t, { size: { width: 834, height: 1112 }, language: "fr-FR" });
  await page.waitForSelector("#offline[data-ready]", { timeout: 20_000 });
  await start(page, 100);
  await dragTo(page, [60, 1060], [400, 400]);
  const before = await saved(page);
  assert.equal(before.groups.length, 1);
  await server.stop();
  await assert.rejects(fetch(server.url));
  await page.reload();
  await page.waitForSelector("#offline[data-ready]", { timeout: 20_000 });
  assert.ok(await menuPicture(page) > 200, "the picture is drawn");
  await page.waitForTimeout(500);
  await shot("offline-menu-fr");
  assert.match(await page.textContent("#continue"), /Continuer/);
  await page.click("#continue");
  await page.waitForSelector("#busy", { state: "hidden" });
  t.diagnostic(`colours drawn offline: table and tray ${await painted(page)}`);
  await shot("offline-board-fr");
  assert.deepEqual((await saved(page)).groups, before.groups);
  await dragTo(page, [60, 1060], [500, 600]);
  assert.equal((await saved(page)).trays[0].length, before.trays[0].length - 1, "still playable");
});

test("an unknown language gets English, and playing causes no errors", async (t) => {
  // No screenshots here, so nothing is filtered out of the problems.
  const { page, problems, elsewhere } = await visit(t, { language: "de-DE" });
  assert.equal(await page.textContent("#back"), "Back");
  await start(page, 100);
  await dragTo(page, [60, 780], [400, 300]);
  await painted(page);
  await page.click("#edges");
  await page.click("#fit");
  await page.click("#back");
  assert.deepEqual(problems, []);
  assert.deepEqual(elsewhere, []);
});
