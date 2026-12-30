// The picture library that library/prepare.py makes on the server, with thousands of pictures.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { onBoard, picturesShown, saved, site, visit } from "./browser.mjs";

const PICTURE = readFileSync(`${site}pictures/hallstatt.jpg`), THUMB = readFileSync(`${site}thumbs/hallstatt.jpg`);
const id = (n) => `p-${n.toString(16).padStart(16, "0")}`;
const entry = (n) => ({ id: id(n), version: "0123456789", category: ["nature", "animals", "Family", ""][n % 4], title: n % 10 ? { en: `Picture ${n}` } : {},
  ...n % 2 ? { author: `Author ${n}`, license: "CC0", source: `https://example.org/${n}` } : {} });
/** Answers like a server with these pictures. */
const library = (entries) => (name) => {
  if (name === "catalog.json") return JSON.stringify({ format: 1, pictures: entries });
  const [, folder, wanted] = name.match(/^(pictures|thumbs)\/(p-[0-9a-f]+)\.jpg$/) ?? [];
  return entries.some((e) => e.id === wanted) ? (folder === "pictures" ? PICTURE : THUMB) : undefined;
};
const many = (count) => Array.from({ length: count }, (_, n) => entry(n));
const settled = async (page) => { await page.click("#tab-settings"); await page.waitForSelector('#offline-status[data-ready="true"]', { timeout: 80_000 }); };
const onDevice = (page) => page.evaluate(async () => {
  const names = await caches.keys(), count = async (start) => (await (await caches.open(names.find((n) => n.startsWith(start)))).keys()).map((r) => new URL(r.url).pathname.split("/").at(-1));
  return { pictures: await count("jigsaw-pictures"), library: await count("jigsaw-library") };
});

test("3,000 pictures: small ones and the next puzzles on the device, the rest on demand", { timeout: 150_000 }, async (t) => {
  const { page, server, problems, elsewhere, shot } = await visit(t, { library: library(many(3000)) });
  await page.waitForSelector('.chips [data-value="Family"]');
  const cards = () => page.locator(".grid .card").count();
  assert.equal(await cards(), 60, "only the first cards are created");
  const begin = Date.now();
  await settled(page);
  const kept = await onDevice(page);
  t.diagnostic(`${kept.pictures.length} pictures and ${kept.library.length - 1} thumbnails stored in ${((Date.now() - begin) / 1000).toFixed(0)} s | ${await page.textContent("#offline-status")}`);
  assert.equal(kept.library.length, 3001);
  assert.equal(kept.pictures.length, 51);
  await shot("settings-library");
  const opened = Date.now();
  await page.click("#tab-puzzles");
  await page.waitForSelector(".grid .card");
  t.diagnostic(`The page with 3,067 pictures opens in ${Date.now() - opened} ms`);
  await page.click('.chips [data-value="Family"]');
  await picturesShown(page);
  await shot("library-family");
  for (let i = 0; i < 4; i++) { const before = await cards(); await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.waitForFunction((n) => document.querySelectorAll(".grid .card").length > n, before); }
  // One that is not on the device: fetched, then kept.
  const away = await page.locator(".grid .card:has(.away)").last().getAttribute("data-picture");
  assert.ok(!kept.pictures.includes(`${away}.jpg`));
  await page.click(`[data-picture="${away}"]`);
  await page.waitForSelector("#start");
  await shot("setup-library");
  const place = await page.evaluate(() => scrollY);
  assert.ok(place > 2000);
  assert.ok((await onDevice(page)).pictures.includes(`${away}.jpg`));
  await page.click("#size-24");
  await page.click("#start");
  await onBoard(page);
  await page.click("#back");
  await page.waitForSelector(`[data-continue="${away}"]`);
  assert.ok(Math.abs(await page.evaluate(() => scrollY) - place) < 400, "back at the same place");
  await settled(page);

  // Offline: that one, today's, and browsing still work; one never opened gives an explanation.
  await server.stop();
  await page.reload();
  await page.click("#daily");
  await page.waitForSelector("#start");
  await page.click(".sheet [aria-label=Close]");
  await picturesShown(page);
  await page.click(`[data-continue="${away}"]`);
  await onBoard(page);
  await page.click("#back");
  await page.click(".grid .card:has(.away) >> nth=0");
  await page.waitForSelector(".box[open]");
  assert.match(await page.textContent(".box"), /not saved on this device/);
  assert.deepEqual(problems.filter((p) => !/load|connect|network|cancelled/i.test(p)), []);
  assert.deepEqual(elsewhere, []);
});

test("new pictures arrive without a new version, removed ones leave", async (t) => {
  const { page, server, problems } = await visit(t, { library: library(many(3)) });
  await settled(page);
  assert.equal((await onDevice(page)).pictures.length, 70);
  await page.click("#tab-puzzles");
  // Something unfinished with picture 1, then 0 and 1 go and 3 comes.
  await page.click('.chips [data-value="animals"]');
  await page.click(`.grid [data-picture="${id(1)}"]`);
  await page.waitForSelector("#about");
  await page.click("#size-24");
  await page.click("#start");
  await onBoard(page);
  await page.click("#back");
  server.state.library = library([entry(2), entry(3)]);
  await page.reload();
  await page.click('.chips [data-value=""]');
  await page.waitForSelector(`.grid [data-picture="${id(3)}"]`);
  await settled(page);
  const { pictures, library: small } = await onDevice(page);
  assert.deepEqual([0, 1, 2, 3].map((n) => pictures.includes(`${id(n)}.jpg`)), [false, true, true, true], "kept where it is still needed");
  assert.deepEqual([0, 1, 2, 3].map((n) => small.includes(`${id(n)}.jpg`)), [false, true, true, true]);
  await page.click("#tab-puzzles");
  assert.equal(await page.locator(`.grid [data-picture="${id(1)}"]`).count(), 0);
  await page.click(`[data-continue="${id(1)}"]`);
  await onBoard(page);
  assert.equal((await saved(page)).picture, id(1));
  await page.click("#back");
  // A server that answers nonsense, or nothing, changes nothing.
  server.state.library = (name) => (name === "catalog.json" ? "<html>" : undefined);
  await page.reload();
  await page.click('.chips [data-value=""]');
  await page.waitForSelector(`.grid [data-picture="${id(3)}"]`);
  assert.deepEqual(problems, []);
});

test("finished puzzles can be hidden", async (t) => {
  const { page, problems } = await visit(t, { query: "?nearly-done" });
  assert.equal(await page.locator("#unfinished").count(), 0);
  await page.click('.chips [data-value="cities"]');
  await page.click('.grid [data-picture="hallstatt"]');
  await page.click("#size-24");
  await page.click("#start");
  await onBoard(page);
  for (let i = 0; i < 3; i++) { await page.click("#hint"); await page.click("#hint-place"); }
  await page.click("#done");
  await page.waitForSelector('.grid [data-picture="hallstatt"]');
  await page.click("label:has(#unfinished)");
  assert.equal(await page.locator('.grid [data-picture="hallstatt"]').count(), 0);
  assert.ok(await page.locator(".grid .card").count() > 3);
  assert.deepEqual(problems, []);
});

test("a server that never answers is given up soon", async (t) => {
  const { page, server, problems } = await visit(t, { library: library(many(200)) });
  await settled(page);
  server.state.silent = true;
  await page.reload();
  // Everything known is there at once.
  await page.click("#daily", { timeout: 5000 });
  await page.waitForSelector("#start", { timeout: 5000 });
  await page.click(".sheet [aria-label=Close]");
  const begin = Date.now();
  await page.click(".grid .card:has(.away) >> nth=0");
  await page.waitForSelector(".box[open]", { timeout: 19_000 });
  t.diagnostic(`Explained after ${((Date.now() - begin) / 1000).toFixed(0)} s`);
  await page.click('.box [data-answer="true"]');
  await page.click("#daily");
  await page.waitForSelector("#start", { timeout: 5000 });
  assert.deepEqual(problems.filter((p) => !/load|connect|network|cancelled|abort|timed/i.test(p)), []);
});
