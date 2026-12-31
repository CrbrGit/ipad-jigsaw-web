// Opens the real pages in WebKit, Safari's engine, on a screen like an iPad Air 3. Needs Playwright.
import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { after, before } from "node:test";
import { fileURLToPath } from "node:url";

const { webkit } = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), "package.json"))("playwright");
export const site = fileURLToPath(new URL("../site/", import.meta.url));
const shots = fileURLToPath(new URL("../shots/", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg", ".png": "image/png", ".wav": "audio/wav", ".json": "application/json", ".webmanifest": "application/manifest+json" };
let browser;
before(async () => { mkdirSync(shots, { recursive: true }); browser = await webkit.launch(); });
after(() => browser.close());

const fixture = new URL("library/", import.meta.url);
export const libraryFile = (name) => { const file = new URL(name, fixture); return existsSync(file) ? readFileSync(file) : undefined; };
/** Ids of two pictures in tests/library. */
export const HALLSTATT = "p-ccb5d00f4e85f3dc", COOKIES = "p-57da7183c9ba3d9f";

/** An empty library, as the server program writes it before there are pictures. */
const NO_LIBRARY = JSON.stringify({ format: 1, pictures: [] });

/** The app as tested takes its pictures from the test server instead of GitHub: another addresses.js, and its fingerprint in sw.js. */
const print = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12), read = (name) => readFileSync(join(site, name), "utf8");
const ADDRESSES = 'export const SMALL = "library/", LARGE = "library/";\n';
const replaced = { "js/addresses.js": ADDRESSES, "sw.js": read("sw.js").replace(print(read("js/addresses.js")), print(ADDRESSES)) };
/** A file of the site as the test server gives it. */
export const siteFile = (name) => replaced[name] ?? read(name);

/** Serves the site in a subfolder, as a real server might. `library(name)` gives the content of files in the picture library, by default those of tests/library. `real` leaves the addresses as they are: the pictures come from GitHub. `changed` replaces the content of single files, or is a function giving it for the `v` in the address. */
async function serve(library = libraryFile, real = false) {
  const changed = {}, asked = [];
  const state = { library };
  const server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url, "http://x"), path = normalize(pathname), name = path.replace(/^\/puzzle\//, "") || "index.html", file = join(site, name);
    asked.push(name);
    if (state.silent) return;
    if (state.busy && name.startsWith("library/")) { response.writeHead(429).end(); return; }
    if (name.startsWith("library/")) {
      // On GitHub the pictures lie in subfolders, which the test libraries do not have.
      const content = state.library(name.slice(8).replace(/^(\w+)\/(..)\/(?=p-\2)/, "$1/")) ?? (name === "library/catalog.json" ? NO_LIBRARY : undefined);
      response.writeHead(content ? 200 : 404, { "content-type": types[extname(name)] }).end(content);
      return;
    }
    if (!path.startsWith("/puzzle/") || !existsSync(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { "content-type": types[extname(file)] });
    const content = typeof changed[name] === "function" ? changed[name](searchParams.get("v")) : changed[name] ?? (real ? undefined : replaced[name]);
    if (content) response.end(content); else createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}/puzzle/`, changed, asked, state, stop: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }) };
}

export async function visit(t, { language = "en-GB", query = "", size = { width: 1112, height: 834 }, dark = false, reduced = false, library, shows = ".grid .card", real } = {}) {
  const server = await serve(library, real);
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, locale: language, colorScheme: dark ? "dark" : "light", reducedMotion: reduced ? "reduce" : "no-preference", acceptDownloads: true });
  const page = await context.newPage(), problems = [], elsewhere = [];
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(String(e)));
  // WebKit reports saving that was cut off by leaving the page. It continues at the next visit.
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("Context is stopped")) problems.push(m.text()); });
  page.on("request", (r) => { if (!r.url().startsWith(server.url) && !/^(data|blob):/.test(r.url())) elsewhere.push(r.url()); });
  t.after(async () => { if (problems.length) t.diagnostic(`Error on the page: ${problems.join(" | ")}`); await context.close(); await server.stop(); });
  await page.goto(server.url + query);
  // The pictures come a moment later than the page.
  await page.waitForSelector(shows);
  // Playwright adds an inline style for each screenshot, which our security policy refuses: not a fault of the page.
  const shot = async (name) => {
    const already = problems.length;
    await page.screenshot({ path: `${shots}${name}.png` });
    await page.waitForTimeout(100);
    problems.push(...problems.splice(already).filter((text) => !text.startsWith("Refused to apply a stylesheet")));
  };
  return { page, server, problems, elsewhere, shot };
}

export const version = () => readFileSync(join(site, "sw.js"), "utf8").match(/VERSION = "(\w+)"/)[1];
/** What the app has stored, read through its own code. */
export const stored = (page, what, ...values) => page.evaluate(async ([name, args]) => {
  const { store } = await import("./js/store.js");
  return store[name](...args);
}, [what, values]);
export const saved = async (page) => (await stored(page, "games"))[0]?.data;

export async function start(page, picture, count, { rotates = false } = {}) {
  await page.click(`[data-picture="${picture}"]`);
  await page.click(`#size-${count}`);
  if (rotates) await page.click("label:has(#rotates)");
  await page.click("#start");
  await onBoard(page);
}
export const onBoard = (page) => page.waitForSelector("#piece-count", { state: "visible" }).then(() => page.waitForSelector(".busy", { state: "hidden" }));

/** Where a piece belongs on the fitted board. */
export const placeOf = (page, piece) => page.evaluate(async (wanted) => {
  const { store } = await import("./js/store.js"), { PuzzleGrid } = await import("./js/engine.js");
  const grid = new PuzzleGrid((await store.games())[0].data.grid), home = grid.home(wanted);
  const sides = document.getElementById("game").classList.contains("sides"), top = sides ? 10 : 66, bottom = innerHeight - 116 - 60;
  const zoom = Math.min((innerWidth - (sides ? 144 : 24)) / grid.width, (bottom - top) / grid.height);
  return [(innerWidth - grid.width * zoom) / 2 + home.x * zoom, top + (bottom - top - grid.height * zoom) / 2 + home.y * zoom];
}, piece);
export const inTray = (index, height = 834) => [58 + index * 88, height - 54];

export async function dragTo(page, from, to) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0], from[1] - 30, { steps: 4 });
  await page.mouse.move(...to, { steps: 8 });
  await page.mouse.up();
}

/** Waits until table and tray show pieces, judged by the pixels themselves. Put several pieces on the table first: a single one may be plain. */
export async function painted(page) {
  let colours;
  for (let i = 0; i < 40; i++) {
    colours = await page.evaluate(() => [".table", ".tray"].map((name) => {
      const canvas = document.querySelector(name), { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height), seen = new Set();
      for (let i = 0; i < data.length; i += 4 * 97) seen.add(data[i] << 16 | data[i + 1] << 8 | data[i + 2]);
      return seen.size;
    }));
    // An empty table has fewer than ten colours.
    if (colours[0] > 60 && colours[1] > 200) return colours;
    await page.waitForTimeout(250);
  }
  throw new Error(`Hardly anything drawn, colours in table and tray: ${colours}`);
}
/** Whether every picture in view is loaded. */
export const picturesShown = (page) => page.waitForFunction(() => {
  const inView = [...document.querySelectorAll("main img")].filter((i) => { const r = i.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
  return inView.length > 0 && inView.every((i) => i.complete && i.naturalWidth > 0) && inView.length;
}).then((handle) => handle.jsonValue());
