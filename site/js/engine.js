// The puzzle rules, a port of JigsawCore. Same seed, same pieces, same save format; see tests/vectors.json.

export class SeededRandom {
  constructor(seed) {
    this.a = seed >>> 0; this.b = 0x9E3779B9; this.c = 0x243F6A88; this.counter = 1;
    for (let i = 0; i < 12; i++) this.next();
  }
  next() {
    const t = (this.a + this.b + this.counter) >>> 0;
    this.counter = (this.counter + 1) >>> 0;
    this.a = (this.b ^ (this.b >>> 9)) >>> 0;
    this.b = (this.c + (this.c << 3)) >>> 0;
    this.c = (((this.c << 21) | (this.c >>> 11)) + t) >>> 0;
    return t;
  }
  unit() { return this.next() / 4294967296; }
  jitter(amount) { return (this.unit() * 2 - 1) * amount; }
  below(bound) { return this.next() % bound; }
  shuffled(items) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = this.below(i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
}

export const rotated = (p, turns) => {
  switch (((turns % 4) + 4) % 4) {
    case 1: return { x: -p.y, y: p.x };
    case 2: return { x: -p.x, y: -p.y };
    case 3: return { x: p.y, y: -p.x };
    default: return p;
  }
};

/** Board space has an area of 1,000,000 and the picture's aspect ratio; y points down. */
export class PuzzleGrid {
  constructor({ columns, rows, aspect }) { Object.assign(this, { columns, rows, aspect }); }

  static closest(pieceCount, aspect) {
    let best = { score: Infinity, columns: 2, rows: 2 };
    for (let columns = 2; columns <= Math.max(2, Math.floor(pieceCount / 2)); columns++) {
      const exact = Math.floor(pieceCount / columns);
      for (const rows of [exact, exact + 1]) {
        if (rows < 2) continue;
        const cell = aspect * rows / columns;
        const score = Math.max(cell, 1 / cell) - 1 + 2 * Math.abs(columns * rows - pieceCount) / pieceCount;
        if (score < best.score) best = { score, columns, rows };
      }
    }
    return new PuzzleGrid({ columns: best.columns, rows: best.rows, aspect });
  }

  get pieceCount() { return this.columns * this.rows; }
  get width() { return 1000 * Math.sqrt(this.aspect); }
  get height() { return 1000 / Math.sqrt(this.aspect); }
  get cellWidth() { return this.width / this.columns; }
  get cellHeight() { return this.height / this.rows; }
  column(piece) { return piece % this.columns; }
  row(piece) { return Math.floor(piece / this.columns); }
  home(piece) { return { x: (this.column(piece) + 0.5) * this.cellWidth, y: (this.row(piece) + 0.5) * this.cellHeight }; }
  isEdge(piece) {
    const c = this.column(piece), r = this.row(piece);
    return c === 0 || r === 0 || c === this.columns - 1 || r === this.rows - 1;
  }
  isCorner(piece) {
    const c = this.column(piece), r = this.row(piece);
    return (c === 0 || c === this.columns - 1) && (r === 0 || r === this.rows - 1);
  }
  neighbours(piece) {
    const c = this.column(piece), r = this.row(piece), result = [];
    if (r > 0) result.push(piece - this.columns);
    if (c < this.columns - 1) result.push(piece + 1);
    if (r < this.rows - 1) result.push(piece + this.columns);
    if (c > 0) result.push(piece - 1);
    return result;
  }
  toJSON() { return { columns: this.columns, rows: this.rows, aspect: this.aspect }; }
}

const reversed = (side) => ({
  start: side.curves.at(-1).end,
  curves: side.curves.map((curve, i) => ({
    control1: curve.control2, control2: curve.control1, end: i === 0 ? side.start : side.curves[i - 1].end,
  })).reverse(),
});

const straight = (from, to) => {
  const dx = (to.x - from.x) / 3, dy = (to.y - from.y) / 3;
  return { start: from, curves: [{
    control1: { x: from.x + dx, y: from.y + dy }, control2: { x: to.x - dx, y: to.y - dy }, end: to,
  }] };
};

// Half width, height, neck, roundness: round, wide, slim, pointed, large.
const KNOBS = [[0.115, 0.235, 0.52, 0.58], [0.150, 0.205, 0.50, 0.72], [0.085, 0.250, 0.62, 0.62], [0.120, 0.265, 0.46, 0.34], [0.140, 0.270, 0.58, 0.60]];
const VARIATION = {
  classic: { position: 0.15, size: 0.12, asymmetry: 0.2, roundness: 0.08, lean: 0.035, bow: 0.05, room: 0.25 },
  irregular: { position: 0.17, size: 0.18, asymmetry: 0.32, roundness: 0.12, lean: 0.05, bow: 0.08, room: 0.27 },
};

/** Shoulder, neck, head in two halves, neck, shoulder. See "Cut" in the iPad app's shared/SPEC.md. */
const tab = (from, to, unit, style, random) => {
  const vary = VARIATION[style];
  const side = (random.next() & 1) === 0 ? 1 : -1;
  const [halfWidth, tall, slim, roundness] = KNOBS[random.below(KNOBS.length)];
  const dx = to.x - from.x, dy = to.y - from.y, length = Math.sqrt(dx * dx + dy * dy);
  let centre = (0.5 + random.jitter(vary.position)) * length;
  const width = halfWidth * (1 + random.jitter(vary.size)) * unit;
  const asymmetry = random.jitter(vary.asymmetry), left = width * (1 + asymmetry), right = width * (1 - asymmetry);
  const neck = width * slim * (1 + random.jitter(vary.size));
  const height = tall * (1 + random.jitter(vary.size)) * unit;
  const k = roundness + random.jitter(vary.roundness);
  const lean = random.jitter(vary.lean) * unit;
  const bow1 = random.jitter(vary.bow) * unit, bow2 = random.jitter(vary.bow) * unit;
  const room = Math.min(vary.room * unit + Math.max(left, right) + Math.abs(lean), length / 2);
  centre = Math.min(Math.max(centre, room), length - room);

  const along = { x: dx / length, y: dy / length }, across = { x: -along.y * side, y: along.x * side };
  const at = (l, w) => ({ x: from.x + along.x * l + across.x * w, y: from.y + along.y * l + across.y * w });
  const curve = (control1, control2, end) => ({ control1, control2, end });
  const neckAt = 0.3 * height, widest = 0.66 * height, rise = widest - neckAt;
  const neckLeft = centre - neck + 0.3 * lean, neckRight = centre + neck + 0.3 * lean;
  const top = centre + lean, headLeft = top - left, headRight = top + right, shoulder = widest + k * (height - widest);
  return { start: from, curves: [
    curve(at(neckLeft * 0.5, bow1), at(neckLeft, -0.12 * height), at(neckLeft, neckAt)),
    curve(at(neckLeft, neckAt + 0.35 * rise), at(headLeft, widest - 0.55 * rise), at(headLeft, widest)),
    curve(at(headLeft, shoulder), at(top - k * left, height), at(top, height)),
    curve(at(top + k * right, height), at(headRight, shoulder), at(headRight, widest)),
    curve(at(headRight, widest - 0.55 * rise), at(neckRight, neckAt + 0.35 * rise), at(neckRight, neckAt)),
    curve(at(neckRight, -0.12 * height), at((neckRight + length) / 2, bow2), to),
  ] };
};

/** One closed outline per piece, row by row, clockwise from the top left corner. */
export function cutOutlines(grid, style, seed) {
  const random = new SeededRandom(seed), { columns, rows } = grid;
  const unit = Math.min(grid.cellWidth, grid.cellHeight);
  const corners = [], horizontal = [], vertical = [], outlines = [];
  for (let r = 0; r <= rows; r++) {
    corners.push([]);
    for (let c = 0; c <= columns; c++) {
      const point = { x: c * grid.cellWidth, y: r * grid.cellHeight };
      if (style === "irregular" && r > 0 && r < rows && c > 0 && c < columns) {
        point.x += random.jitter(0.05) * grid.cellWidth;
        point.y += random.jitter(0.05) * grid.cellHeight;
      }
      corners[r].push(point);
    }
  }
  const side = (from, to, border) => border ? straight(from, to) : tab(from, to, unit, style, random);
  for (let r = 0; r <= rows; r++) {
    horizontal.push([]);
    for (let c = 0; c < columns; c++) horizontal[r].push(side(corners[r][c], corners[r][c + 1], r === 0 || r === rows));
  }
  for (let r = 0; r < rows; r++) {
    vertical.push([]);
    for (let c = 0; c <= columns; c++) vertical[r].push(side(corners[r][c], corners[r + 1][c], c === 0 || c === columns));
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      outlines.push({ start: corners[r][c], curves: [
        ...horizontal[r][c].curves, ...vertical[r][c + 1].curves,
        ...reversed(horizontal[r + 1][c]).curves, ...reversed(vertical[r][c]).curves,
      ] });
    }
  }
  return outlines;
}

const SNAP = 0.24, VERSION = 2;

/** All rules and state of one puzzle. `toJSON` is the save format shared with the iPad app. */
export class Game {
  static create({ picture, grid, style = "classic", seed, rotates = false }) {
    const random = new SeededRandom((seed ^ 0x5A5A5A5A) >>> 0);
    const order = random.shuffled(Array.from({ length: grid.pieceCount }, (_, i) => i));
    const tray = order.map((piece) => ({ piece, quarterTurns: rotates ? random.below(4) : 0 }));
    return new Game({
      version: VERSION, picture, grid, style, seed, rotates, locked: [], groups: [],
      trays: [tray],
      hintsUsed: 0, moves: 0, elapsedSeconds: 0, nextGroupID: 0,
    });
  }

  /** Throws when the save is damaged or from another version. */
  constructor(save) {
    Object.assign(this, structuredClone({ ...save, grid: { ...save.grid } }));
    this.grid = new PuzzleGrid(save.grid);
    this.locked = new Set(save.locked);
    // A list of lists, because there once were several trays. Their pieces all come together.
    this.tray = this.trays.flat();
    delete this.trays;
    const all = [...this.locked, ...this.groups.flatMap((g) => g.pieces), ...this.tray.map((t) => t.piece)];
    all.sort((a, b) => a - b);
    if (this.version !== VERSION || all.length !== this.grid.pieceCount || all.some((p, i) => p !== i)
      || !this.groups.every((g) => Number.isFinite(g.offset?.x) && Number.isFinite(g.offset?.y) && [0, 1, 2, 3].includes(g.quarterTurns))) {
      throw new Error("Unusable save");
    }
  }

  toJSON() {
    const { tray, ...rest } = this;
    return { ...rest, trays: [tray], grid: this.grid.toJSON(), locked: [...this.locked].sort((a, b) => a - b) };
  }

  get snapDistance() { return Math.min(this.grid.cellWidth, this.grid.cellHeight) * SNAP; }
  get isComplete() {
    return this.locked.size === this.grid.pieceCount || this.groups.some((g) => g.pieces.length === this.grid.pieceCount);
  }
  get progress() {
    if (this.isComplete) return 1;
    return (this.locked.size + this.groups.reduce((sum, g) => sum + g.pieces.length - 1, 0)) / this.grid.pieceCount;
  }
  group(id) { return this.groups.find((g) => g.id === id); }

  takeFromTray(piece, position) {
    const i = this.tray.findIndex((t) => t.piece === piece);
    if (i < 0) return null;
    const [{ quarterTurns }] = this.tray.splice(i, 1);
    const home = rotated(this.grid.home(piece), quarterTurns);
    const id = this.nextGroupID++;
    this.groups.push({ id, pieces: [piece], offset: { x: position.x - home.x, y: position.y - home.y }, quarterTurns });
    return id;
  }

  returnToTray(id, index = Infinity) {
    const g = this.groups.findIndex((group) => group.id === id);
    if (g < 0 || this.groups[g].pieces.length !== 1) return false;
    const [group] = this.groups.splice(g, 1);
    const at = Math.min(Math.max(index, 0), this.tray.length);
    this.tray.splice(at, 0, { piece: group.pieces[0], quarterTurns: group.quarterTurns });
    return true;
  }

  bringToFront(id) {
    const i = this.groups.findIndex((g) => g.id === id);
    if (i >= 0) this.groups.push(...this.groups.splice(i, 1));
  }

  move(id, dx, dy) {
    const group = this.group(id);
    if (group) group.offset = { x: group.offset.x + dx, y: group.offset.y + dy };
  }

  /** One quarter turn clockwise around a table point. Call `drop` afterwards to let it snap. */
  rotate(id, pivot) {
    const group = this.group(id);
    if (!this.rotates || !group) return;
    const turned = rotated({ x: group.offset.x - pivot.x, y: group.offset.y - pivot.y }, 1);
    group.offset = { x: turned.x + pivot.x, y: turned.y + pivot.y };
    group.quarterTurns = (group.quarterTurns + 1) % 4;
  }

  rotateInTray(piece) {
    const entry = this.rotates && this.tray.find((t) => t.piece === piece);
    if (entry) entry.quarterTurns = (entry.quarterTurns + 1) % 4;
  }

  shuffleTray(seed) { this.tray = new SeededRandom(seed).shuffled(this.tray); }

  /**
   * Keeps every loose group findable: its middle inside `area` ({ left, top, right, bottom } in board units), larger groups
   * below smaller ones. Groups that had to move do not end up exactly on others. The group `held` by a finger stays where it is.
   */
  arrange(area, held = null) {
    const step = Math.min(this.grid.cellWidth, this.grid.cellHeight) / 2, taken = [], outside = [];
    // Rounding must not make a group at the very edge move again and again.
    const inside = (p) => p.x >= area.left - 1e-6 && p.x <= area.right + 1e-6 && p.y >= area.top - 1e-6 && p.y <= area.bottom + 1e-6;
    for (const group of this.groups) {
      if (group.id === held) continue;
      const middle = this.#middle(group);
      if (inside(middle)) taken.push(middle); else outside.push([group, middle]);
    }
    for (const [group, middle] of outside) {
      const nearest = { x: Math.min(Math.max(middle.x, area.left), area.right), y: Math.min(Math.max(middle.y, area.top), area.bottom) };
      const place = this.#freePlace(nearest, step, (p) => inside(p) && taken.every((t) => Math.hypot(t.x - p.x, t.y - p.y) >= step * 0.9));
      group.offset = { x: group.offset.x + place.x - middle.x, y: group.offset.y + place.y - middle.y };
      taken.push(place);
    }
    this.groups.sort((a, b) => b.pieces.length - a.pieces.length);
  }

  #middle(group) {
    const places = group.pieces.map((piece) => rotated(this.grid.home(piece), group.quarterTurns));
    const mean = (axis) => places.reduce((sum, p) => sum + p[axis], 0) / places.length + group.offset[axis];
    return { x: mean("x"), y: mean("y") };
  }

  /** The first free place in growing squares around `start`, or `start` itself on a very full table. */
  #freePlace(start, step, isFree) {
    for (let ring = 0; ring <= 12; ring++) {
      for (let row = -ring; row <= ring; row++) {
        for (let column = -ring; column <= ring; column++) {
          if (Math.max(Math.abs(row), Math.abs(column)) !== ring) continue;
          const place = { x: start.x + column * step, y: start.y + row * step };
          if (isFree(place)) return place;
        }
      }
    }
    return start;
  }

  /** In its final place and, unless `anywhere`, held there by a corner or a locked neighbour. */
  #holds(group, anywhere = false) {
    return group.quarterTurns === 0 && Math.hypot(group.offset.x, group.offset.y) <= this.snapDistance
      && (anywhere || group.pieces.some((p) => this.grid.isCorner(p) || this.grid.neighbours(p).some((n) => this.locked.has(n))));
  }

  #lock(group) {
    for (const piece of group.pieces) this.locked.add(piece);
    this.groups.splice(this.groups.indexOf(group), 1);
    return group.pieces;
  }

  /** Ends a move: joins matching neighbours in reach, and locks what holds. A right but unconnected piece gives no sign of it. */
  drop(id, anywhere = false) {
    const result = { group: id, locked: [], joined: false };
    const group = this.group(id);
    if (!group) return { ...result, group: null };
    this.moves++;
    for (;;) {
      if (this.#holds(group, anywhere)) {
        result.locked.push(...this.#lock(group));
        // Pieces that were waiting next to it in the right place now hold as well.
        for (let next; (next = this.groups.find((g) => this.#holds(g)));) result.locked.push(...this.#lock(next));
        return { ...result, group: null };
      }
      const other = this.#nearestMatch(group);
      if (!other) return result;
      // The resting group keeps its place; the dropped one adjusts.
      group.offset = { ...other.offset };
      group.pieces.push(...other.pieces);
      this.groups.splice(this.groups.indexOf(other), 1);
      result.joined = true;
    }
  }

  #nearestMatch(mine) {
    const wanted = new Set(mine.pieces.flatMap((p) => this.grid.neighbours(p)));
    let best = null, nearest = Infinity;
    for (const other of this.groups) {
      if (other === mine || other.quarterTurns !== mine.quarterTurns) continue;
      const distance = Math.hypot(other.offset.x - mine.offset.x, other.offset.y - mine.offset.y);
      if (distance <= this.snapDistance && distance < nearest && other.pieces.some((p) => wanted.has(p))) {
        best = other; nearest = distance;
      }
    }
    return best;
  }

  /** The most useful piece to place next: touching what is already placed, then corners, then edges. */
  nextHint() {
    let best = null, most = -1;
    for (let piece = 0; piece < this.grid.pieceCount; piece++) {
      if (this.locked.has(piece)) continue;
      const score = (this.grid.neighbours(piece).some((n) => this.locked.has(n)) ? 4 : 0)
        + (this.grid.isCorner(piece) ? 2 : 0) + (this.grid.isEdge(piece) ? 1 : 0);
      if (score > most) { most = score; best = piece; }
    }
    return best;
  }

  /** Puts a piece, with everything joined to it, straight into the picture. */
  placeAtHome(piece) {
    if (this.locked.has(piece)) return { group: null, locked: [], joined: false };
    const id = this.groups.find((g) => g.pieces.includes(piece))?.id ?? this.takeFromTray(piece, this.grid.home(piece));
    Object.assign(this.group(id), { quarterTurns: 0, offset: { x: 0, y: 0 } });
    return this.drop(id, true);
  }
}

export const Daily = {
  /** Days since 1 January 2001. */
  dayNumber(year, month, day) {
    const y = month <= 2 ? year - 1 : year, m = month <= 2 ? month + 9 : month - 3, whole = Math.floor;
    return 365 * y + whole(y / 4) - whole(y / 100) + whole(y / 400) + whole((153 * m + 2) / 5) + day - 1 - 730791;
  },
  seed: (day) => (Math.max(0, day) ^ 0xDA110000) >>> 0,
};

/**
 * The picture of the day, chosen and remembered on the device, so that new pictures change nothing already decided.
 * Gives the choice for `day`: `last` itself while it still holds, otherwise a new one. New pictures come first, then
 * those never shown, then those never shown but finished, then the one shown longest ago.
 */
export function nextDaily(last, { day, pictures, finished, seed }) {
  if (last && last.day === day && pictures.includes(last.picture)) return last;
  const known = last?.known ?? [...pictures], shown = last?.shown ?? {};
  const waiting = pictures.filter((id) => !(id in shown));
  const group = [waiting.filter((id) => !known.includes(id)), waiting.filter((id) => !finished.includes(id)), waiting].find((g) => g.length);
  const picture = group ? group[new SeededRandom(seed).below(group.length)] : pictures.reduce((a, b) => (shown[b] < shown[a] ? b : a));
  return { day, picture, shown: { ...shown, [picture]: day }, known };
}

/**
 * The pictures of the coming days, so that they can be on the device before they are needed. Same order of preference as
 * `nextDaily`. What is already in `last.queue` stays there, except that new pictures go first and finished ones give way.
 */
export function dailyQueue(last, { pictures, finished, seed, length }) {
  const random = new SeededRandom(seed), all = new Set(pictures), known = new Set(last.known), done = new Set(finished);
  const isNew = (id) => !known.has(id) && !(id in last.shown);
  const queue = (last.queue ?? []).filter((id) => all.has(id) && id !== last.picture), queued = new Set(queue);
  const others = pictures.filter((id) => !queued.has(id) && id !== last.picture), waiting = others.filter((id) => !(id in last.shown));
  const unplayed = waiting.filter((id) => !done.has(id) && !isNew(id));
  let spare = unplayed.length;
  const kept = queue.filter((id) => !done.has(id) || spare-- <= 0);
  const oldest = others.filter((id) => id in last.shown).sort((a, b) => last.shown[a] - last.shown[b]);
  return [...kept.filter(isNew), ...random.shuffled(waiting.filter(isNew)), ...kept.filter((id) => !isNew(id)),
    ...random.shuffled(unplayed), ...random.shuffled(waiting.filter((id) => done.has(id) && !isNew(id))), ...oldest].slice(0, length);
}
