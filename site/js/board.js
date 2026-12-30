// The table: camera, touch handling and drawing. Three layers, so that moving a piece redraws only that piece.
import { rotated } from "./engine.js";

export const TRAY_HEIGHT = 116;
const TRAY_STEP = 88, TRAY_PIECE = 62, GAP = 14, SLOP = 8, HINT_TIME = 5000, REVEAL_TIME = 900;
/** How long the finished puzzle and the show are alone on the screen, before the message. */
const SHOW_TIME = 5000;
/** Space for the row of buttons above the tray. */
export const BUTTONS = 60;

const scratch = document.createElement("canvas").getContext("2d");

export class Board {
  /**
   * `onChange` runs after every move, `onSnap` when pieces connect, `onComplete` at the last piece and `onDone` after
   * the picture was revealed. `freeArea(width, height)` gives what the controls leave for the picture.
   */
  constructor(root, { game, pieces, table, ghost, freeArea, onChange, onSnap, onComplete, onDone }) {
    Object.assign(this, { root, game, pieces, freeArea, onChange, onSnap, onComplete, onDone });
    this.tableColour = table;
    this.ghost = ghost;
    this.grid = game.grid;
    this.table = root.querySelector(".table").getContext("2d", { alpha: false });
    this.tray = root.querySelector(".tray").getContext("2d", { alpha: false });
    this.lifted = root.querySelector(".lifted").getContext("2d");
    this.camera = { x: 0, y: 0, zoom: 1 };
    this.scroll = 0;
    this.speed = 0;
    this.edgesOnly = false;
    this.pointers = new Map();
    this.drag = null;
    this.dirty = { table: true, tray: true, lifted: true };
    this.done = false;
    this.reserved = 0;
    this.abort = new AbortController();
    this.#drawLockedLayer();
    this.#listen();
    this.resize();
    if (pieces.stale) this.#restore(); else this.#check();
  }

  close() {
    this.abort.abort();
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.closed = true;
    this.pieces.release();
    for (const canvas of [this.lockedLayer, this.table.canvas, this.tray.canvas, this.lifted.canvas]) canvas.width = canvas.height = 0;
  }

  // Layout

  /** Also fits the picture again, for example after the iPad was turned. */
  resize() {
    const { clientWidth: w, clientHeight: h } = this.root;
    if (!w || !h) return;
    this.width = w; this.height = h;
    this.safeBottom = parseFloat(getComputedStyle(this.root).paddingBottom) || 0;
    this.trayTop = h - TRAY_HEIGHT - this.safeBottom;
    this.ratio = Math.min(devicePixelRatio || 1, 2);
    for (const [ctx, height] of [[this.table, h], [this.tray, h - this.trayTop], [this.lifted, h]]) {
      ctx.canvas.width = Math.round(w * this.ratio);
      ctx.canvas.height = Math.round(height * this.ratio);
      ctx.canvas.style.height = `${height}px`;
    }
    // At the end the picture has the whole screen, less what the message needs.
    this.area = this.done
      ? { left: 14, right: w - 14, top: 14 + (parseFloat(getComputedStyle(this.root.parentElement).paddingTop) || 0), bottom: h - Math.max(14, this.safeBottom) - this.reserved }
      : this.freeArea(w, this.trayTop - BUTTONS);
    this.fitZoom = Math.min((this.area.right - this.area.left) / this.grid.width, (this.area.bottom - this.area.top) / this.grid.height);
    this.fit();
    this.#limitScroll();
    this.#arrange();
    this.redraw();
  }

  /** Loose pieces stay where the fitted view shows them, clear of the tray and the buttons, whatever the zoom is now. */
  #arrange() {
    if (this.done || this.testing || !this.width) return;
    const { left, right, top, bottom } = this.area, zoom = this.fitZoom;
    const x = (left + right - this.grid.width * zoom) / 2, y = (top + bottom - this.grid.height * zoom) / 2;
    this.game.arrange({ left: (left - x) / zoom, right: (right - x) / zoom, top: (top - y) / zoom, bottom: (bottom - y) / zoom },
      this.drag?.kind === "piece" ? this.drag.group : null);
  }

  fit() {
    const { left, right, top, bottom } = this.area, zoom = this.fitZoom;
    this.camera = { zoom, x: (left + right - this.grid.width * zoom) / 2, y: (top + bottom - this.grid.height * zoom) / 2 };
    this.redraw();
  }

  /** The picture stays in view: entirely when it fits, otherwise it fills the space but for a little slack at its edges. */
  #limitCamera() {
    const c = this.camera, { left, right, top, bottom } = this.area;
    const limited = (start, length, low, high) => {
      const extra = length - (high - low), slack = Math.min((high - low) / 4, extra);
      return extra > 0 ? Math.min(Math.max(start, high - length - slack), low + slack) : Math.min(Math.max(start, low), high - length);
    };
    c.x = limited(c.x, this.grid.width * c.zoom, left, right);
    c.y = limited(c.y, this.grid.height * c.zoom, top, bottom);
  }

  redraw() { this.dirty = { table: true, tray: true, lifted: true }; this.#schedule(); }

  toBoard(x, y) { return { x: (x - this.camera.x) / this.camera.zoom, y: (y - this.camera.y) / this.camera.zoom }; }

  /** Never smaller than fitted: then the whole picture is in view already. */
  #zoomAround(x, y, factor) {
    const c = this.camera, zoom = Math.min(Math.max(c.zoom * factor, this.fitZoom), this.fitZoom * 6), k = zoom / c.zoom;
    this.camera = { zoom, x: x - (x - c.x) * k, y: y - (y - c.y) * k };
  }

  #panned() {
    this.#limitCamera();
    this.dirty.table = this.dirty.lifted = true;
    this.#schedule();
  }

  // Tray

  get trayPieces() {
    const all = this.game.tray;
    return this.edgesOnly ? all.filter((t) => this.grid.isEdge(t.piece)) : all;
  }

  #resetTray() { this.scroll = 0; this.speed = 0; this.dirty.tray = true; this.#schedule(); }
  setEdgesOnly(on) { this.edgesOnly = on; this.#resetTray(); }
  shuffleTray() {
    this.game.shuffleTray(crypto.getRandomValues(new Uint32Array(1))[0]);
    this.#resetTray();
    this.onChange();
  }
  setTable(colour) { this.tableColour = colour; this.redraw(); }
  setGhost(on) { this.ghost = on; this.redraw(); }

  #limitScroll() {
    const most = Math.max(0, this.trayPieces.length * TRAY_STEP + 2 * GAP - this.width);
    const limited = Math.min(Math.max(this.scroll, 0), most);
    if (limited !== this.scroll) this.speed = 0;
    this.scroll = limited;
  }

  #trayIndex(x) { return Math.floor((x + this.scroll - GAP) / TRAY_STEP); }

  // Touch

  #listen() {
    const on = (target, type, handler, options = {}) => target.addEventListener(type, handler, { signal: this.abort.signal, ...options });
    const surface = this.lifted.canvas;
    on(surface, "pointerdown", (e) => this.#down(e));
    on(surface, "pointermove", (e) => this.#move(e));
    on(surface, "pointerup", (e) => this.#up(e));
    on(surface, "pointercancel", (e) => this.#up(e));
    on(surface, "wheel", (e) => {
      e.preventDefault();
      this.#zoomAround(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.002));
      this.#panned();
    }, { passive: false });
    // Safari's own page zoom would fight with ours.
    on(document, "gesturestart", (e) => e.preventDefault(), { passive: false });
    on(document, "visibilitychange", () => { if (!document.hidden) { this.#sizeChanged(); this.#check(); this.#repaintLocked(); this.redraw(); } });
    // iPadOS may drop canvas contents under memory pressure.
    for (const sheets of [this.pieces.faces, this.pieces.shadows]) {
      for (const ctx of sheets.contexts) on(ctx.canvas, "contextrestored", () => this.#restore());
    }
    for (const canvas of [this.lockedLayer, this.table.canvas, this.tray.canvas, this.lifted.canvas]) on(canvas, "contextrestored", () => this.#restore());
    this.observer = new ResizeObserver(() => this.#sizeChanged());
    this.observer.observe(this.root);
  }

  /** In the background the size may change for a moment, for the pictures in the app switcher. That must not move anything. */
  #sizeChanged() {
    const { clientWidth: w, clientHeight: h } = this.root;
    if (!document.hidden && (w !== this.width || h !== this.height)) this.resize();
  }

  async #restore() {
    if (this.restoring) return;
    this.restoring = true;
    await this.pieces.draw(() => {});
    this.restoring = false;
    if (this.closed) return;
    this.#repaintLocked();
    this.redraw();
  }

  /** Draws the pieces again if any lost its image, in case the browser did not tell. */
  #check() { if (!this.restoring && this.pieces.hasBlank()) this.#restore(); }

  #down(e) {
    if (this.done || this.testing) return;
    e.target.setPointerCapture?.(e.pointerId);
    const x = e.offsetX, y = e.offsetY;
    this.pointers.set(e.pointerId, { x, y });
    this.speed = 0;
    if (this.drag?.kind === "piece" || this.drag?.kind === "tray") return;
    this.hint = null;
    this.dirty.lifted = true;
    this.#schedule();
    if (this.pointers.size > 1) { this.drag = { kind: "pinch" }; return; }
    if (y >= this.trayTop) {
      this.drag = { kind: "tray", id: e.pointerId, x, y, piece: this.trayPieces[this.#trayIndex(x)]?.piece, time: e.timeStamp };
      return;
    }
    const group = this.#groupAt(x, y);
    this.drag = group ? { ...this.#lift(group.id, e.pointerId), from: { x, y }, time: e.timeStamp } : { kind: "pan" };
  }

  #lift(id, pointer) {
    this.game.bringToFront(id);
    this.dirty.table = this.dirty.lifted = true;
    this.#schedule();
    return { kind: "piece", id: pointer, group: id };
  }

  #move(e) {
    const last = this.pointers.get(e.pointerId);
    if (!last || !this.drag) return;
    const x = e.offsetX, y = e.offsetY, dx = x - last.x, dy = y - last.y, drag = this.drag;
    if (drag.kind === "pinch") {
      const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(last.x - other.x, last.y - other.y), after = Math.hypot(x - other.x, y - other.y);
        this.camera.x += dx / 2; this.camera.y += dy / 2;
        if (before > 10 && after > 10) this.#zoomAround((x + other.x) / 2, (y + other.y) / 2, after / before);
        this.#panned();
      }
    } else if (drag.kind === "pan") {
      this.camera.x += dx; this.camera.y += dy;
      this.#panned();
    } else if (drag.id === e.pointerId && drag.kind === "piece") {
      if (drag.from && Math.hypot(x - drag.from.x, y - drag.from.y) > SLOP) drag.from = null;
      this.game.move(drag.group, dx / this.camera.zoom, dy / this.camera.zoom);
      this.dirty.lifted = true;
      this.#schedule();
    } else if (drag.id === e.pointerId && drag.kind === "tray") {
      const up = drag.y - y, along = Math.abs(x - drag.x);
      // A finger that leaves the tray upwards takes the piece along, however far to the side it went.
      if (drag.piece !== undefined && (y < this.trayTop || (!drag.scrolling && up > SLOP && up > along))) {
        this.speed = 0;
        const id = this.game.takeFromTray(drag.piece, this.toBoard(x, y));
        this.dirty.tray = true;
        this.#limitScroll();
        this.drag = this.#lift(id, e.pointerId);
      } else if (drag.scrolling || along > SLOP) {
        if (!drag.scrolling) { drag.scrolling = true; drag.time = e.timeStamp; }
        const time = Math.max(1, e.timeStamp - drag.time);
        this.speed = 0.7 * this.speed + 0.3 * (-dx / time);
        drag.time = e.timeStamp;
        this.scroll -= dx;
        this.#limitScroll();
        this.dirty.tray = true;
        this.#schedule();
      }
    }
    this.pointers.set(e.pointerId, { x, y });
  }

  #up(e) {
    const at = this.pointers.get(e.pointerId), drag = this.drag;
    this.pointers.delete(e.pointerId);
    if (!at || !drag) return;
    if (drag.kind === "piece" && drag.id === e.pointerId) {
      this.drag = null;
      // A short tap turns a piece around the finger.
      if (drag.from && e.type === "pointerup" && e.timeStamp - drag.time < 400) this.game.rotate(drag.group, this.toBoard(at.x, at.y));
      this.#drop(drag.group, at);
    } else if (drag.kind === "tray" && drag.id === e.pointerId) {
      if (!drag.scrolling || e.timeStamp - drag.time > 80) this.speed = 0;
      if (!drag.scrolling && drag.piece !== undefined && e.type === "pointerup" && this.game.rotates) {
        this.game.rotateInTray(drag.piece);
        this.dirty.tray = true;
        this.onChange();
      }
      this.drag = null;
      this.#schedule();
    } else if (drag.kind === "pinch" || drag.kind === "pan") {
      this.drag = this.pointers.size > 1 ? { kind: "pinch" } : this.pointers.size === 1 ? { kind: "pan" } : null;
    }
  }

  #drop(id, at) {
    if (at.y >= this.trayTop && this.game.group(id).pieces.length === 1) {
      const next = this.trayPieces[Math.max(0, Math.round((at.x + this.scroll - GAP) / TRAY_STEP))]?.piece;
      const index = next === undefined ? Infinity : this.game.tray.findIndex((t) => t.piece === next);
      this.game.returnToTray(id, index);
      this.dirty.tray = true;
      this.#changed();
    } else {
      const result = this.game.drop(id);
      if (!this.game.isComplete) this.#arrange();
      this.#settle(result);
    }
  }

  #changed() {
    this.dirty.table = this.dirty.lifted = true;
    this.#schedule();
    this.onChange();
  }

  /** Shows what a move led to, and ends the game when nothing is left. */
  #settle(result) {
    const complete = this.game.isComplete;
    if (result.locked.length) this.#paintLocked(result.locked);
    if (result.locked.length || result.joined) {
      this.flash = { pieces: result.locked.length ? result.locked : this.game.group(result.group).pieces, group: result.group, start: performance.now() };
      if (!complete) this.onSnap();
    }
    if (complete) this.finish(); else this.#changed();
  }

  /** The picture may have been assembled beside its frame: then it moves into place first. */
  finish() {
    if (this.done) return;
    this.done = true;
    const shown = () => { clearTimeout(waiting); if (!this.closed && this.reserved === 0 && !this.told) { this.told = true; this.onDone(); } };
    const waiting = setTimeout(shown, matchMedia("(prefers-reduced-motion: reduce)").matches ? REVEAL_TIME + 500 : SHOW_TIME);
    // A tap goes on at once, but not the one that placed the last piece.
    setTimeout(() => this.root.addEventListener("pointerdown", shown, { once: true, signal: this.abort.signal }), 800);
    this.hint = null;
    this.onComplete();
    if (this.game.locked.size < this.grid.pieceCount) this.#paintLocked(this.game.placeAtHome(0).locked);
    this.tray.canvas.hidden = true;
    this.makeRoom(0);
    this.reveal = performance.now();
    this.#schedule();
  }

  /** At the end: moves the whole picture into the space above the lowest `height` pixels. */
  makeRoom(height) {
    this.reserved = height;
    const from = { ...this.camera };
    this.resize();
    const to = { ...this.camera }, start = performance.now();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const step = () => {
      const part = Math.min(1, (performance.now() - start) / 600), k = part * part * (3 - 2 * part);
      if (this.closed || this.reserved !== height) return;
      for (const key of ["x", "y", "zoom"]) this.camera[key] = from[key] + (to[key] - from[key]) * k;
      this.redraw();
      if (part < 1) requestAnimationFrame(step);
    };
    step();
  }

  // Hints

  /** Points out a piece and its place. */
  showHint() {
    const piece = this.done || this.testing || this.drag ? null : this.game.nextHint();
    if (piece === null) return;
    this.#check();
    this.game.hintsUsed++;
    if (this.game.tray.some((entry) => entry.piece === piece)) {
      if (!this.grid.isEdge(piece)) this.edgesOnly = false;
      this.scroll = GAP + (this.trayPieces.findIndex((t) => t.piece === piece) + 0.5) * TRAY_STEP - this.width / 2;
      this.speed = 0;
      this.#limitScroll();
      this.dirty.tray = true;
    }
    this.fit();
    this.hint = { piece, start: performance.now() };
    this.#changed();
  }

  placeOnePiece() {
    const piece = this.done || this.testing || this.drag ? null : this.game.nextHint();
    if (piece === null) return;
    this.game.hintsUsed++;
    this.hint = null;
    this.dirty.tray = true;
    const result = this.game.placeAtHome(piece);
    this.#limitScroll();
    this.#settle(result);
  }

  /** The topmost loose group under a finger; small pieces also react to a near miss. */
  #groupAt(x, y) {
    const p = this.toBoard(x, y), near = 24 / this.camera.zoom;
    let best = null, nearest = near;
    for (let g = this.game.groups.length - 1; g >= 0; g--) {
      const group = this.game.groups[g];
      const q = rotated({ x: p.x - group.offset.x, y: p.y - group.offset.y }, -group.quarterTurns);
      for (const piece of group.pieces) {
        const home = this.grid.home(piece), dx = q.x - home.x, dy = q.y - home.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < this.pieces.reach && scratch.isPointInPath(this.pieces.paths[piece], dx, dy)) return group;
        const distance = Math.hypot(dx, dy);
        if (distance < nearest) { best = group; nearest = distance; }
      }
    }
    return best;
  }

  // Drawing

  #schedule() { if (!this.frame && !this.closed) this.frame = requestAnimationFrame((now) => this.#tick(now)); }

  #tick(now) {
    this.frame = 0;
    const elapsed = Math.min(now - (this.lastTick ?? now), 50);
    this.lastTick = now;
    if (!this.drag && Math.abs(this.speed) > 0.02) {
      this.scroll += this.speed * elapsed;
      this.speed *= Math.exp(-elapsed / 325);
      this.#limitScroll();
      this.dirty.tray = true;
      this.#schedule();
    } else {
      this.lastTick = undefined;
    }
    if (this.flash) {
      this.dirty.lifted = true;
      if (now - this.flash.start > 350) this.flash = null; else this.#schedule();
    }
    if (this.hint) {
      this.dirty.lifted = true;
      if (now - this.hint.start > HINT_TIME) this.hint = null; else this.#schedule();
    }
    if (this.reveal && now - this.reveal < REVEAL_TIME + 100) { this.dirty.table = true; this.#schedule(); }
    if (this.dirty.table) this.#drawTable();
    if (this.dirty.tray) this.#drawTray();
    if (this.dirty.lifted) this.#drawLifted();
    this.dirty = { table: false, tray: false, lifted: false };
  }

  /** Placed pieces are painted once onto a picture of the board and never drawn singly again. */
  #drawLockedLayer() {
    this.lockedLayer = Object.assign(document.createElement("canvas"), {
      width: Math.round(this.grid.width * this.pieces.scale), height: Math.round(this.grid.height * this.pieces.scale),
    });
    this.#paintLocked(this.game.locked);
  }

  #repaintLocked() {
    const ctx = this.lockedLayer.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    this.#paintLocked(this.game.locked);
  }

  #paintLocked(list) {
    const ctx = this.lockedLayer.getContext("2d");
    ctx.setTransform(this.pieces.scale, 0, 0, this.pieces.scale, 0, 0);
    for (const piece of list) {
      const home = this.grid.home(piece);
      this.pieces.faces.copy(ctx, piece, home.x, home.y);
    }
  }

  #view(ctx) {
    const { x, y, zoom } = this.camera, r = this.ratio;
    ctx.setTransform(zoom * r, 0, 0, zoom * r, x * r, y * r);
  }

  #drawGroup(ctx, group, lift) {
    const { grid, pieces, camera } = this, depth = Math.min(grid.cellWidth, grid.cellHeight) * 0.035 * lift, reach = pieces.reach * camera.zoom;
    const shown = [], turns = group.quarterTurns;
    // Turned pieces are drawn around their centre; everything else needs no change of coordinates.
    const copy = (sheets, piece, x, y) => {
      if (!turns) return sheets.copy(ctx, piece, x, y);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turns * Math.PI / 2);
      sheets.copy(ctx, piece, 0, 0);
      ctx.restore();
    };
    for (const piece of group.pieces) {
      const home = rotated(grid.home(piece), turns), x = home.x + group.offset.x, y = home.y + group.offset.y;
      const sx = x * camera.zoom + camera.x, sy = y * camera.zoom + camera.y;
      if (sx > -reach && sx < this.width + reach && sy > -reach && sy < this.height + reach) shown.push([piece, x, y]);
    }
    ctx.globalAlpha = 0.6;
    for (const [piece, x, y] of shown) copy(pieces.shadows, piece, x + depth, y + depth);
    ctx.globalAlpha = 1;
    for (const [piece, x, y] of shown) copy(pieces.faces, piece, x, y);
  }

  #drawTable() {
    const ctx = this.table, { width, height } = this.grid, held = this.drag?.kind === "piece" ? this.drag.group : null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.tableColour;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    this.#view(ctx);
    ctx.fillStyle = "rgb(0 0 0 / .22)";
    ctx.fillRect(-5, -5, width + 10, height + 10);
    ctx.lineWidth = 1.5 / this.camera.zoom;
    ctx.strokeStyle = "rgb(255 255 255 / .35)";
    ctx.strokeRect(-5, -5, width + 10, height + 10);
    if (this.ghost && !this.testing) {
      ctx.globalAlpha = 0.28;
      ctx.drawImage(this.pieces.picture, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }
    if (this.game.locked.size) ctx.drawImage(this.lockedLayer, 0, 0, width, height);
    if (this.reveal) {
      ctx.globalAlpha = Math.min(1, (performance.now() - this.reveal) / REVEAL_TIME);
      ctx.drawImage(this.pieces.picture, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }
    for (const group of this.game.groups) if (group.id !== held) this.#drawGroup(ctx, group, 1);
  }

  #drawLifted() {
    const ctx = this.lifted;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    this.#view(ctx);
    if (this.drag?.kind === "piece") {
      const group = this.game.group(this.drag.group);
      if (group) this.#drawGroup(ctx, group, 2.6);
    }
    if (this.flash) {
      const at = this.flash.group === null ? { offset: { x: 0, y: 0 }, quarterTurns: 0 } : this.game.group(this.flash.group);
      if (at) {
        ctx.fillStyle = `rgb(255 255 255 / ${0.55 * Math.max(0, 1 - (performance.now() - this.flash.start) / 350)})`;
        for (const piece of this.flash.pieces) {
          this.#atPiece(ctx, piece, at, () => ctx.fill(this.pieces.paths[piece]));
        }
      }
    }
    if (this.hint) this.#drawHint(ctx);
  }

  /** Runs `body` with the origin at the piece's centre, turned like its group. */
  #atPiece(ctx, piece, { offset, quarterTurns }, body) {
    const home = rotated(this.grid.home(piece), quarterTurns);
    ctx.save();
    ctx.translate(home.x + offset.x, home.y + offset.y);
    ctx.rotate(quarterTurns * Math.PI / 2);
    body();
    ctx.restore();
  }

  #drawHint(ctx) {
    const { piece, start } = this.hint, pulse = 0.65 + 0.35 * Math.cos((performance.now() - start) / 160);
    const outline = () => {
      ctx.fillStyle = `rgb(255 214 10 / ${0.3 * pulse})`;
      ctx.fill(this.pieces.paths[piece]);
      ctx.lineWidth = 4 / this.camera.zoom;
      ctx.strokeStyle = `rgb(255 214 10 / ${pulse})`;
      ctx.stroke(this.pieces.paths[piece]);
    };
    this.#atPiece(ctx, piece, { offset: { x: 0, y: 0 }, quarterTurns: 0 }, outline);
    const group = this.game.groups.find((g) => g.pieces.includes(piece));
    if (group) return this.#atPiece(ctx, piece, group, outline);
    const index = this.trayPieces.findIndex((t) => t.piece === piece);
    if (index < 0) return;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.beginPath();
    ctx.roundRect(GAP + index * TRAY_STEP - this.scroll + 2, this.trayTop + 8, TRAY_STEP - 4, TRAY_HEIGHT - 16, 16);
    ctx.lineWidth = 4;
    ctx.strokeStyle = `rgb(255 214 10 / ${pulse})`;
    ctx.stroke();
  }

  #drawTray() {
    const ctx = this.tray, list = this.trayPieces, size = TRAY_PIECE / Math.max(this.grid.cellWidth, this.grid.cellHeight);
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.fillStyle = this.tableColour;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.fillStyle = "rgb(0 0 0 / .42)";
    ctx.fillRect(0, 0, this.width, this.height);
    const first = Math.max(0, this.#trayIndex(0) - 1), last = Math.min(list.length, this.#trayIndex(this.width) + 2);
    for (let i = first; i < last; i++) {
      ctx.save();
      ctx.translate(GAP + (i + 0.5) * TRAY_STEP - this.scroll, TRAY_HEIGHT / 2);
      ctx.rotate(list[i].quarterTurns * Math.PI / 2);
      this.pieces.faces.copy(ctx, list[i].piece, 0, 0, size);
      ctx.restore();
    }
  }

  // Speed test

  /**
   * Worst case: all pieces loose on the table, moved and zoomed for `seconds`. The puzzle itself is not changed.
   * First measures with nothing to draw: that is the most this device allows, for example 30 in Low Power Mode.
   */
  async measure(seconds = 6) {
    const kept = this.game, camera = { ...this.camera };
    const scattered = Object.assign(Object.create(Object.getPrototypeOf(kept)), {
      grid: this.grid, locked: new Set(), tray: [],
      groups: Array.from({ length: this.grid.pieceCount }, (_, i) => ({
        id: i, pieces: [i], quarterTurns: 0,
        offset: { x: Math.sin(i * 12.9898) * this.grid.width * 0.3, y: Math.sin(i * 78.233) * this.grid.height * 0.3 },
      })),
    });
    const frames = async (animate, length = seconds / 2) => {
      const times = [], start = performance.now();
      let last;
      for (;;) {
        const now = await new Promise(requestAnimationFrame);
        if (this.closed || document.hidden) return null;
        if (last !== undefined) times.push(now - last);
        last = now;
        const t = (now - start) / 1000;
        if (t > length) break;
        animate(t);
      }
      // Reading a pixel waits for all drawing still queued, so a backlog counts too. Only once: it is slow in itself.
      this.table.getImageData(0, 0, 1, 1);
      this.lifted.getImageData(0, 0, 1, 1);
      const fps = 1000 * times.length / (performance.now() - start);
      times.sort((a, b) => a - b);
      return { fps, slow: times[Math.floor(times.length * 0.95)] };
    };
    this.testing = true;
    this.game = scattered;
    this.fit();
    try {
      const idle = await frames(() => {}, 1);
      const table = idle && await frames((t) => {
        this.camera.x += Math.cos(t * 3) * 6;
        this.#zoomAround(this.width / 2, this.height / 2, 1 + 0.01 * Math.sin(t * 4));
        this.#drawTable();
      });
      const held = scattered.groups.at(-1).id;
      this.drag = { kind: "piece", group: held, id: -1 };
      const piece = table && await frames((t) => {
        scattered.move(held, Math.cos(t * 5) * 8, Math.sin(t * 5) * 8);
        this.#drawLifted();
      });
      return idle && table && piece && { idle, table, piece };
    } finally {
      this.drag = null;
      this.game = kept;
      this.camera = camera;
      this.testing = false;
      this.pointers.clear();
      if (!this.closed) { this.#arrange(); this.redraw(); }
    }
  }
}
