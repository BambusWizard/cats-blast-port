// Port of Shapes. Rows are '/'-separated, X = filled. Rotations (and mirrors, when asked) are generated.
// Tier 0 small, 1 regular, 2 big.

import { SIZE, shl } from './bits.js';

export class Shape {
  constructor(id, family, tier, cells, familyShare) {
    this.id = id;
    this.family = family;
    this.tier = tier;
    this.cells = cells;
    this.familyShare = familyShare;
    this.count = cells.length;
    this.width = cells.reduce((m, c) => Math.max(m, c.x), 0) + 1;
    this.height = cells.reduce((m, c) => Math.max(m, c.y), 0) + 1;
    this.index = 0;

    let lo = 0;
    let hi = 0;
    for (const c of cells) {
      const b = shl(1, 0, c.y * SIZE + c.x);
      lo = (lo | b[0]) | 0;
      hi = (hi | b[1]) | 0;
    }
    this.baseLo = lo;
    this.baseHi = hi;

    const masksLo = [];
    const masksHi = [];
    this.spots = [];
    for (let y = 0; y <= SIZE - this.height; y++) {
      for (let x = 0; x <= SIZE - this.width; x++) {
        const m = shl(lo, hi, y * SIZE + x);
        masksLo.push(m[0]);
        masksHi.push(m[1]);
        this.spots.push({ x, y });
      }
    }
    this.masksLo = masksLo;
    this.masksHi = masksHi;
  }

  maskAt(x, y) {
    const i = y * (SIZE - this.width + 1) + x;
    return [this.masksLo[i], this.masksHi[i]];
  }

  grid() {
    const grid = Array.from({ length: this.height }, () => Array(this.width).fill(false));
    for (const c of this.cells) grid[c.y][c.x] = true;
    return grid;
  }
}

function parse(rows) {
  const cells = [];
  const lines = rows.split('/');
  for (let y = 0; y < lines.length; y++) {
    for (let x = 0; x < lines[y].length; x++) {
      if (lines[y][x] === 'X') cells.push({ x, y });
    }
  }
  return cells;
}

function rotate(cells) {
  return cells.map((c) => ({ x: -c.y, y: c.x }));
}

function mirror(cells) {
  return cells.map((c) => ({ x: -c.x, y: c.y }));
}

function normalise(cells) {
  const minX = Math.min(...cells.map((c) => c.x));
  const minY = Math.min(...cells.map((c) => c.y));
  return cells
    .map((c) => ({ x: c.x - minX, y: c.y - minY }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

function same(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i].x !== b[i].x || a[i].y !== b[i].y) return false;
  return true;
}

export const ALL = [];
const BY_ID = new Map();

function family(name, tier, rows, mirrorIt = false) {
  const base = parse(rows);
  const variants = [];
  const seeds = mirrorIt ? [base, mirror(base)] : [base];
  for (const seed of seeds) {
    let cells = seed;
    for (let r = 0; r < 4; r++) {
      cells = normalise(cells);
      if (!variants.some((v) => same(v, cells))) variants.push(cells.map((c) => ({ x: c.x, y: c.y })));
      cells = rotate(cells);
    }
  }
  for (let i = 0; i < variants.length; i++) {
    const shape = new Shape(`${name}_${i}`, name, tier, variants[i], 1 / variants.length);
    shape.index = ALL.length;
    ALL.push(shape);
    BY_ID.set(shape.id, shape);
  }
}

family('Dot', 0, 'X');
family('I2', 0, 'XX');
family('I3', 0, 'XXX');
family('V3', 0, 'XX/X.');
family('O4', 0, 'XX/XX');
family('I4', 1, 'XXXX');
family('T4', 1, 'XXX/.X.');
family('L4', 1, 'X./X./XX', true);
family('S4', 1, 'XX./.XX', true);
family('I5', 2, 'XXXXX');
family('V5', 2, 'X../X../XXX');
family('R6', 2, 'XXX/XXX');
family('O9', 2, 'XXX/XXX/XXX');

export function getShape(id) {
  return id ? BY_ID.get(id) ?? null : null;
}
