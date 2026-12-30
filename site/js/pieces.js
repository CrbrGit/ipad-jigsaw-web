// Draws every piece once, side by side on a few large sheets, so the board only has to copy rectangles.
import { cutOutlines } from "./engine.js";

const MARGIN = 0.4, MAX_SHEET = 4096;

const newCanvas = (width, height) => Object.assign(document.createElement("canvas"), { width, height });

const pathOf = (outline, home) => {
  const path = new Path2D(), x = (p) => p.x - home.x, y = (p) => p.y - home.y;
  path.moveTo(x(outline.start), y(outline.start));
  for (const { control1: a, control2: b, end } of outline.curves) path.bezierCurveTo(x(a), y(a), x(b), y(b), x(end), y(end));
  path.closePath();
  return path;
};

/** One kind of image for all pieces, spread over as many sheets as needed. */
class Sheets {
  constructor(count, unitWidth, unitHeight, scale) {
    // Whole pixels plus a gap, so neighbours never bleed into each other.
    this.width = Math.ceil(unitWidth * scale) + 2;
    this.height = Math.ceil(unitHeight * scale) + 2;
    this.scale = scale;
    this.columns = Math.min(count, Math.floor(MAX_SHEET / this.width));
    this.perSheet = this.columns * Math.floor(MAX_SHEET / this.height);
    this.contexts = [];
    for (let left = count; left > 0; left -= this.perSheet) {
      const rows = Math.ceil(Math.min(left, this.perSheet) / this.columns);
      this.contexts.push(newCanvas(this.columns * this.width, rows * this.height).getContext("2d"));
    }
  }
  #place(piece) {
    const n = piece % this.perSheet;
    return [this.contexts[Math.floor(piece / this.perSheet)], (n % this.columns) * this.width, Math.floor(n / this.columns) * this.height];
  }
  /** Lets `body` draw one piece in board units around its centre. */
  draw(piece, body) {
    const [ctx, x, y] = this.#place(piece);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, this.width, this.height); ctx.clip();
    ctx.clearRect(x, y, this.width, this.height);
    ctx.translate(x + this.width / 2, y + this.height / 2);
    ctx.scale(this.scale, this.scale);
    body(ctx);
    ctx.restore();
  }
  /** Whether any piece has no image. Looks at the middle of each, all together, since reading pixels is slow. */
  hasBlank(count) {
    const probe = newCanvas(count, 1), ctx = probe.getContext("2d");
    for (let piece = 0; piece < count; piece++) {
      const [sheet, x, y] = this.#place(piece);
      ctx.drawImage(sheet.canvas, x + Math.floor(this.width / 2), y + Math.floor(this.height / 2), 1, 1, piece, 0, 1, 1);
    }
    const { data } = ctx.getImageData(0, 0, count, 1);
    probe.width = probe.height = 0;
    for (let piece = 0; piece < count; piece++) if (data[piece * 4 + 3] < 100) return true;
    return false;
  }
  /** iPadOS limits the memory of all canvases together, so it is given back at once. */
  release() { for (const { canvas } of this.contexts) canvas.width = canvas.height = 0; }
  /** Copies one piece so that its centre lands on (x, y) of `target`, in the target's units. */
  copy(target, piece, x, y, size = 1) {
    const [ctx, sx, sy] = this.#place(piece), w = this.width / this.scale * size, h = this.height / this.scale * size;
    target.drawImage(ctx.canvas, sx, sy, this.width, this.height, x - w / 2, y - h / 2, w, h);
  }
}

export class Pieces {
  static async make(game, picture, onProgress = () => {}) {
    const pieces = new Pieces(game, picture);
    await pieces.draw(onProgress);
    return pieces;
  }

  constructor(game, picture) {
    this.grid = game.grid;
    this.picture = picture;
    this.outlines = cutOutlines(game.grid, game.style, game.seed);
    this.paths = this.outlines.map((outline, i) => pathOf(outline, this.grid.home(i)));
    this.margin = Math.max(this.grid.cellWidth, this.grid.cellHeight) * MARGIN;
    const width = this.grid.cellWidth + 2 * this.margin, height = this.grid.cellHeight + 2 * this.margin;
    /** Furthest a piece reaches from its centre. */
    this.reach = Math.max(width, height) / 2;
    this.scale = Math.min(picture.naturalWidth / this.grid.width, 2);
    this.faces = new Sheets(this.grid.pieceCount, width, height, this.scale);
    this.shadows = new Sheets(this.grid.pieceCount, width, height, this.scale / 2);
    // iPadOS may take the contents of a sheet away and give it back empty, even while pieces are being drawn.
    this.stale = false;
    for (const { canvas } of [...this.faces.contexts, ...this.shadows.contexts]) canvas.addEventListener("contextrestored", () => { this.stale = true; });
  }

  hasBlank() { return this.faces.hasBlank(this.grid.pieceCount) || this.shadows.hasBlank(this.grid.pieceCount); }

  release() { this.released = true; this.faces.release(); this.shadows.release(); }

  /** Starts over when a sheet comes back empty meanwhile; otherwise the pieces drawn before that would stay invisible. */
  async draw(onProgress) {
    const count = this.grid.pieceCount;
    let pause = performance.now();
    this.stale = false;
    for (let i = 0; i < count; i++) {
      this.#drawFace(i);
      this.#drawShadow(i);
      if (performance.now() - pause > 40) {
        onProgress(i / count);
        await new Promise((resolve) => setTimeout(resolve));
        if (this.released) return;
        if (this.stale) { this.stale = false; i = -1; }
        pause = performance.now();
      }
    }
  }

  #drawFace(piece) {
    const { grid, picture, paths, margin } = this, home = grid.home(piece), path = paths[piece];
    const unit = Math.min(grid.cellWidth, grid.cellHeight) * 0.018;
    this.faces.draw(piece, (ctx) => {
      ctx.save();
      ctx.clip(path);
      const perUnit = picture.naturalWidth / grid.width;
      const left = Math.max(0, home.x - grid.cellWidth / 2 - margin), top = Math.max(0, home.y - grid.cellHeight / 2 - margin);
      const right = Math.min(grid.width, home.x + grid.cellWidth / 2 + margin), bottom = Math.min(grid.height, home.y + grid.cellHeight / 2 + margin);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(picture, left * perUnit, top * perUnit, (right - left) * perUnit, (bottom - top) * perUnit,
        left - home.x, top - home.y, right - left, bottom - top);
      // Bevel: strokes shifted along the light, clipped to the piece.
      ctx.lineWidth = unit * 1.6;
      for (const [shift, colour] of [[unit * 1.1, "rgb(255 255 255 / .42)"], [-unit * 1.1, "rgb(0 0 0 / .38)"]]) {
        ctx.save();
        ctx.translate(shift, shift);
        ctx.strokeStyle = colour;
        ctx.stroke(path);
        ctx.restore();
      }
      ctx.restore();
      ctx.lineWidth = unit * 0.5;
      ctx.strokeStyle = "rgb(0 0 0 / .35)";
      ctx.stroke(path);
    });
  }

  #drawShadow(piece) {
    this.shadows.draw(piece, (ctx) => {
      ctx.shadowColor = "rgb(0 0 0 / .9)";
      ctx.shadowBlur = 5;
      ctx.fillStyle = "rgb(0 0 0 / .8)";
      ctx.fill(this.paths[piece]);
    });
  }
}
