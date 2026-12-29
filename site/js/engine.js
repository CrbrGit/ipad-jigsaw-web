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

const tab = (from, to, style, random) => {
  const side = (random.next() & 1) === 0 ? 1 : -1;
  const classic = style === "classic", wobble = classic ? 0.025 : 0.045;
  const t = (classic ? 0.1 : 0.095) + random.jitter(classic ? 0.004 : 0.012);
  const a = random.jitter(wobble), b = random.jitter(wobble), c = random.jitter(wobble);
  const d = random.jitter(wobble), e = random.jitter(wobble);
  const along = { x: to.x - from.x, y: to.y - from.y }, across = { x: -along.y * side, y: along.x * side };
  const at = (l, w) => ({ x: from.x + along.x * l + across.x * w, y: from.y + along.y * l + across.y * w });
  return { start: from, curves: [
    { control1: at(0.2, a), control2: at(0.5 + b + d, -t + c), end: at(0.5 - t + b, t + c) },
    { control1: at(0.5 - 2 * t + b - d, 3 * t + c), control2: at(0.5 + 2 * t + b - d, 3 * t + c), end: at(0.5 + t + b, t + c) },
    { control1: at(0.5 + b + d, -t + c), control2: at(0.8, e), end: to },
  ] };
};

/** One closed outline per piece, row by row, clockwise from the top left corner. */
export function cutOutlines(grid, style, seed) {
  const random = new SeededRandom(seed), { columns, rows } = grid;
  const corners = [], horizontal = [], vertical = [], outlines = [];
  for (let r = 0; r <= rows; r++) {
    corners.push([]);
    for (let c = 0; c <= columns; c++) {
      const point = { x: c * grid.cellWidth, y: r * grid.cellHeight };
      if (style === "irregular" && r > 0 && r < rows && c > 0 && c < columns) {
        point.x += random.jitter(0.09) * grid.cellWidth;
        point.y += random.jitter(0.09) * grid.cellHeight;
      }
      corners[r].push(point);
    }
  }
  const side = (from, to, border) => border ? straight(from, to) : tab(from, to, style, random);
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

const TRAYS = 4, SNAP = 0.24;

/** All rules and state of one puzzle. `toJSON` is the save format shared with the iPad app. */
export class Game {
  static create({ picture, grid, style = "classic", seed, rotates = false }) {
    const random = new SeededRandom((seed ^ 0x5A5A5A5A) >>> 0);
    const order = random.shuffled(Array.from({ length: grid.pieceCount }, (_, i) => i));
    const main = order.map((piece) => ({ piece, quarterTurns: rotates ? random.below(4) : 0 }));
    return new Game({
      version: 1, picture, grid, style, seed, rotates, locked: [], groups: [],
      trays: [main, ...Array.from({ length: TRAYS - 1 }, () => [])],
      hintsUsed: 0, moves: 0, elapsedSeconds: 0, nextGroupID: 0,
    });
  }

  /** Throws when the save is damaged or from another version. */
  constructor(save) {
    Object.assign(this, structuredClone({ ...save, grid: { ...save.grid } }));
    this.grid = new PuzzleGrid(save.grid);
    this.locked = new Set(save.locked);
    const all = [...this.locked, ...this.groups.flatMap((g) => g.pieces), ...this.trays.flat().map((t) => t.piece)];
    all.sort((a, b) => a - b);
    if (this.version !== 1 || this.trays.length !== TRAYS || all.length !== this.grid.pieceCount || all.some((p, i) => p !== i)) {
      throw new Error("Unusable save");
    }
  }

  toJSON() { return { ...this, grid: this.grid.toJSON(), locked: [...this.locked].sort((a, b) => a - b) }; }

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
    for (const tray of this.trays) {
      const i = tray.findIndex((t) => t.piece === piece);
      if (i < 0) continue;
      const [{ quarterTurns }] = tray.splice(i, 1);
      const home = rotated(this.grid.home(piece), quarterTurns);
      const id = this.nextGroupID++;
      this.groups.push({ id, pieces: [piece], offset: { x: position.x - home.x, y: position.y - home.y }, quarterTurns });
      return id;
    }
    return null;
  }

  returnToTray(id, tray, index = Infinity) {
    const g = this.groups.findIndex((group) => group.id === id);
    if (!this.trays[tray] || g < 0 || this.groups[g].pieces.length !== 1) return false;
    const [group] = this.groups.splice(g, 1);
    const at = Math.min(Math.max(index, 0), this.trays[tray].length);
    this.trays[tray].splice(at, 0, { piece: group.pieces[0], quarterTurns: group.quarterTurns });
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

  /** Ends a move: joins matching neighbours in reach and locks into the picture when in place. */
  drop(id) {
    const result = { group: id, locked: [], joined: false };
    const group = this.group(id);
    if (!group) return { ...result, group: null };
    this.moves++;
    for (;;) {
      if (group.quarterTurns === 0 && Math.hypot(group.offset.x, group.offset.y) <= this.snapDistance) {
        for (const piece of group.pieces) this.locked.add(piece);
        this.groups.splice(this.groups.indexOf(group), 1);
        return { group: null, locked: [...group.pieces], joined: result.joined };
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

  placeAtHome(piece) {
    if (this.locked.has(piece)) return;
    const id = this.groups.find((g) => g.pieces.includes(piece))?.id ?? this.takeFromTray(piece, this.grid.home(piece));
    const group = this.group(id);
    group.quarterTurns = 0;
    group.offset = { x: 0, y: 0 };
    this.drop(id);
  }
}
