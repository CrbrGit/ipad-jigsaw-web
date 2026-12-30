import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HALLSTATT, dragTo, inTray, libraryFile, onBoard, picturesShown, saved, start, stored, visit } from "./browser.mjs";

const PICTURE = HALLSTATT;
/** A photo that carries hidden information, as those from a camera do. */
const photo = () => {
  const jpeg = libraryFile(`pictures/${PICTURE}.jpg`), note = Buffer.from("Exif\0\0SECRET-PLACE"), head = Buffer.from([0xff, 0xe1, 0, note.length + 2]);
  return { name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([jpeg.subarray(0, 2), head, note, jpeg.subarray(2)]) };
};
const addPhoto = async (page) => {
  await page.click("#tab-photos");
  await page.setInputFiles("#photo-file", photo());
  await page.waitForSelector(".crop canvas");
};

test("all pictures, categories and setup", async (t) => {
  const { page, problems, elsewhere, shot } = await visit(t);
  assert.equal(await page.locator(".grid .card").count(), 9);
  await picturesShown(page);
  await shot("library");
  await page.click('.chips [data-value="space"]');
  assert.equal(await page.locator(".grid .card").count(), 2);
  await page.click('.chips [data-value="all"]');
  await page.click("#daily");
  await page.click("#size-200");
  await page.click('[data-value="irregular"]');
  await shot("setup");
  await page.click("#about summary");
  assert.match(await page.textContent("#about"), / · (CC0|NASA).*https:/);
  await page.click(".sheet [aria-label=Close]");
  // Choices are remembered, and tapping twice opens only one window.
  await page.reload();
  await page.locator(`[data-picture="${PICTURE}"]`).dblclick();
  await page.waitForSelector(".sheet");
  assert.equal(await page.locator(".sheet").count(), 1);
  assert.equal(await page.getAttribute("#size-200", "aria-checked"), "true");
  await page.click("#size-24");
  await page.click("#start");
  await onBoard(page);
  await dragTo(page, inTray(0), [400, 300]);
  await page.click("#back");
  await page.click(`.grid [data-picture="${PICTURE}"]`);
  await page.click("#new");
  await page.click('[data-answer="false"]');
  assert.equal((await saved(page)).groups.length + (await saved(page)).locked.length, 1);
  await page.click("#new");
  await page.click('[data-answer="true"]');
  await onBoard(page);
  const fresh = await saved(page);
  assert.equal(fresh.groups.length + fresh.locked.length, 0);
  assert.deepEqual(problems, []);
  assert.deepEqual(elsewhere, []);
});

test("own photo: crop, play, no hidden information kept, delete", async (t) => {
  const { page, problems, elsewhere, shot } = await visit(t);
  await page.click("#tab-photos");
  await page.waitForSelector("#choose-photo");
  await shot("photos-empty");
  await addPhoto(page);
  await page.click('[data-value="square"]');
  await page.fill('input[type="range"]', "2");
  const box = await page.locator(".crop canvas").boundingBox();
  await page.mouse.move(box.x + 200, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 100, box.y + 100, { steps: 5 }); await page.mouse.up();
  await shot("crop");
  await page.click("#use-picture");
  await page.waitForSelector("#start");
  const info = await page.evaluate(async () => {
    const { store } = await import("./js/store.js"), [{ image }] = await store.photos();
    const { decode } = await import("./js/pictures.js"), picture = await decode(image);
    return { secret: (await image.text()).includes("SECRET"), ratio: picture.naturalWidth / picture.naturalHeight, width: picture.naturalWidth };
  });
  assert.equal(info.secret, false);
  assert.ok(Math.abs(info.ratio - 1) < 0.01 && info.width > 300, JSON.stringify(info));
  await page.click("#size-24");
  await page.click("#start");
  await onBoard(page);
  await dragTo(page, inTray(0), [400, 300]);
  await page.click("#back");
  await page.waitForSelector(".own progress");
  await picturesShown(page);
  await shot("photos");
  await page.click(".own > .icon");
  await page.click('[data-answer="true"]');
  await page.waitForSelector(".empty");
  assert.deepEqual([(await stored(page, "photos")).length, (await stored(page, "games")).length], [0, 0]);
  // Something that is no picture gets an explanation.
  await page.setInputFiles("#photo-file", { name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("no picture") });
  await page.waitForSelector(".box[open]");
  assert.deepEqual(problems, []);
  assert.deepEqual(elsewhere, []);
});

test("finished puzzles, statistics, and a backup moved to another device", async (t) => {
  const first = await visit(t, { query: "?nearly-done", dark: true });
  const { page, problems, shot } = first;
  await start(page, PICTURE, 100);
  for (let i = 0; i < 3; i++) { await page.click("#hint"); await page.click("#hint-place"); }
  await page.click("#done");
  await addPhoto(page);
  await page.click("#use-picture");
  await page.click("#size-24");
  await page.click("#start");
  await onBoard(page);
  await page.click("#back");
  await page.click("#tab-finished");
  await page.waitForSelector(`[data-finished="${PICTURE}"]`);
  assert.equal(await page.locator(".milestones .reached").count(), 1);
  await picturesShown(page);
  await shot("finished-dark");
  await page.click(`[data-finished="${PICTURE}"]`);
  await page.waitForSelector("#again");
  assert.ok(await page.evaluate(() => { const d = document.querySelector(".sheet"); return d.scrollHeight <= d.clientHeight; }), "nothing is cut off");
  await shot("finished-detail");
  await page.click(".sheet [aria-label=Close]");
  await page.click("#tab-settings");
  await page.waitForSelector("#credits");
  await shot("settings-dark");
  await page.click("#create-backup");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save-backup")]);
  const file = await download.path();
  assert.match(download.suggestedFilename(), /^jigsaw-\d{4}-\d\d-\d\d\.json$/);
  assert.deepEqual(problems, []);

  const other = await visit(t);
  await other.page.click("#tab-settings");
  await other.page.setInputFiles("#backup-file", { name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"format":"other"}') });
  await other.page.click('.box [data-answer="true"]');
  // Twice: restoring again must not double anything.
  for (let i = 0; i < 2; i++) {
    await other.page.setInputFiles("#backup-file", { name: "backup.json", mimeType: "application/json", buffer: readFileSync(file) });
    await other.page.waitForSelector(".box .main");
    assert.match(await other.page.textContent(".box p"), /^1 .* 1 .* 1 /);
    await other.page.click('.box [data-answer="true"]');
    await other.page.waitForFunction(() => document.querySelector(".box h2")?.textContent === "The backup was restored.");
    await other.page.click('.box [data-answer="true"]');
  }
  for (const what of ["games", "finished"]) assert.deepEqual(await stored(other.page, what), await stored(page, what), what);
  await other.page.click("#tab-photos");
  await other.page.waitForSelector(".own progress");
  await other.page.click(".own .card");
  await other.page.click("#continue");
  await onBoard(other.page);
  assert.deepEqual(other.problems, []);
});

test("an unknown language gets English, and nothing causes errors", async (t) => {
  // No screenshots here, so nothing is filtered out of the problems.
  const { page, problems, elsewhere } = await visit(t, { language: "de-DE" });
  assert.equal(await page.textContent("h1"), "Puzzles");
  await start(page, PICTURE, 100);
  await dragTo(page, inTray(0), [400, 300]);
  await page.click("#back");
  for (const tab of ["photos", "finished", "settings"]) { await page.click(`#tab-${tab}`); await page.waitForSelector(`#tab-${tab}[aria-current]`); }
  assert.deepEqual(problems, []);
  assert.deepEqual(elsewhere, []);
});

test("the picture of the day stays for the day, then a new picture goes first", async (t) => {
  const { page, problems } = await visit(t);
  const daily = () => page.waitForSelector("#daily img").then((img) => img.getAttribute("src"));
  const first = await daily();
  for (let i = 0; i < 3; i++) { await page.reload(); assert.equal(await daily(), first); }
  // As if it were tomorrow, and one picture had been added since the first launch.
  await page.evaluate((id) => {
    const last = JSON.parse(localStorage.getItem("jigsaw-daily"));
    delete last.shown[id];
    localStorage.setItem("jigsaw-daily", JSON.stringify({ ...last, day: last.day - 1, known: last.known.filter((k) => k !== id) }));
  }, PICTURE);
  await page.reload();
  assert.ok((await daily()).startsWith(`library/thumbs/${PICTURE}.jpg?v=`));
  assert.deepEqual(problems, []);
});

test("without pictures there is an explanation, and they appear once the server has them", async (t) => {
  const { page, server, problems, shot } = await visit(t, { library: () => undefined, shows: "#no-pictures" });
  assert.equal(await page.locator("#daily, .grid .card, .chips").count(), 0);
  await shot("no-pictures");
  for (const tab of ["photos", "finished", "settings", "puzzles"]) { await page.click(`#tab-${tab}`); await page.waitForSelector(`#tab-${tab}[aria-current]`); }
  await page.waitForSelector("#no-pictures");
  server.state.library = libraryFile;
  // Coming back to the app is enough, although the server was asked a moment ago.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForSelector(".grid .card");
  await page.waitForSelector("#daily");
  assert.equal(await page.locator("#no-pictures").count(), 0);
  await start(page, PICTURE, 24);
  assert.deepEqual(problems, []);
});
