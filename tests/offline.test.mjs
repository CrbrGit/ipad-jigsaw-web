import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { COOKIES, HALLSTATT, dragTo, inTray, onBoard, painted, picturesShown, saved, site, start, version, visit } from "./browser.mjs";

const PICTURE = HALLSTATT, OTHER = COOKIES;
const ready = async (page) => { await page.click("#tab-settings"); await page.waitForSelector('#offline-status[data-ready="true"]', { timeout: 40_000 }); };

test("everything works with the server switched off, in French and upright", async (t) => {
  const { page, server, shot } = await visit(t, { size: { width: 834, height: 1112 }, language: "fr-FR" });
  await ready(page);
  await shot("settings-fr");
  await page.click("#tab-puzzles");
  await start(page, PICTURE, 100);
  for (const x of [150, 300, 450, 600, 700]) await dragTo(page, inTray(0, 1112), [x, 400]);
  const before = await saved(page);
  await server.stop();
  await assert.rejects(fetch(server.url));
  await page.reload();
  await page.waitForSelector(`[data-continue="${PICTURE}"]`);
  t.diagnostic(`${await picturesShown(page)} pictures in view offline`);
  await shot("library-fr");
  await page.click(`[data-continue="${PICTURE}"]`);
  await onBoard(page);
  assert.deepEqual((await saved(page)).groups, before.groups);
  await painted(page);
  await shot("board-fr");
  await page.click("#back");
  // A picture that was never opened while online.
  await page.click('.chips [data-value="food"]');
  await page.click(`.grid [data-picture="${OTHER}"]`);
  await page.waitForSelector("#start");
  await shot("setup-fr");
  await page.click("#start");
  await onBoard(page);
  for (const x of [150, 300, 450, 600, 700]) await dragTo(page, inTray(0, 1112), [x, 600]);
  await painted(page);
  assert.equal((await saved(page)).picture, OTHER);
  await page.click("#back");
  await ready(page);
});

test("a new version waits, then replaces the old one and keeps the pictures", async (t) => {
  const { page, server, problems } = await visit(t);
  await ready(page);
  const caches = () => page.evaluate(async () => (await window.caches.keys()).map((name) => name.replace(/ .* | (?=\S+$)/, " ").split(" ").at(-1)));
  const old = version(), next = "abcdef123456";
  server.changed["sw.js"] = readFileSync(`${site}sw.js`, "utf8").replace(old, next);
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  await page.waitForSelector(".banner button");
  assert.ok((await page.textContent("main")).includes(old), "the running version is shown");
  await Promise.all([page.waitForEvent("load"), page.click(".banner button")]);
  await page.waitForSelector("main");
  await ready(page);
  assert.ok((await page.textContent("main")).includes(next));
  const names = await caches();
  assert.equal(names.length, 3, names.join());
  const count = await page.evaluate(async () => { const n = (await window.caches.keys()).find((k) => k.startsWith("jigsaw-pictures")); return (await (await window.caches.open(n)).keys()).length; });
  assert.equal(count, 9);
  assert.deepEqual(problems, []);
});

/** Publishes a version with another style.css. `answer` is what the server or a cache in front of it gives for it. */
async function publish(page, server, answer) {
  const old = readFileSync(`${site}style.css`, "utf8"), css = `${old}\n/* next */\n`;
  const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12);
  const worker = readFileSync(`${site}sw.js`, "utf8"), entry = `"style.css": "${hash(old)}"`;
  assert.ok(worker.includes(entry));
  server.changed["style.css"] = (v) => answer({ old, css, isNew: v === hash(css) });
  server.changed["sw.js"] = worker.replace(version(), "abcdef123456").replace(entry, `"style.css": "${hash(css)}"`);
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    const found = new Promise((resolve) => registration.addEventListener("updatefound", () => resolve(registration.installing), { once: true }));
    await registration.update();
    const next = await found;
    while (next.state === "installing") await new Promise((resolve) => setTimeout(resolve, 50));
    const names = (await caches.keys()).filter((name) => name.startsWith("jigsaw-web "));
    const styles = await Promise.all(names.map(async (name) => (await (await (await caches.open(name)).match("style.css", { ignoreSearch: true })).text()).includes("/* next */")));
    return { state: next.state, styles };
  });
}
test("an update is complete although a cache still has old copies", async (t) => {
  const { page, server, problems } = await visit(t);
  await ready(page);
  server.asked.length = 0;
  const { state, styles } = await publish(page, server, ({ old, css, isNew }) => (isNew ? css : old));
  assert.equal(state, "installed");
  assert.deepEqual(server.asked, ["sw.js", "style.css"], "only what changed is fetched");
  assert.deepEqual(styles.sort(), [false, true]);
  await Promise.all([page.waitForEvent("load"), page.click(".banner button")]);
  await page.waitForSelector("main");
  assert.ok((await page.evaluate(async () => (await fetch("style.css")).text())).includes("/* next */"));
  assert.deepEqual(problems, []);
});
test("an outdated file is refused and the working version stays", async (t) => {
  const { page, server } = await visit(t);
  await ready(page);
  const { state, styles } = await publish(page, server, ({ old }) => old);
  assert.equal(state, "redundant");
  assert.deepEqual(styles, [false]);
  await page.reload();
  await ready(page);
  assert.equal(await page.locator(".banner button").count(), 0);
  assert.ok((await page.textContent("main")).includes(version()));
});
