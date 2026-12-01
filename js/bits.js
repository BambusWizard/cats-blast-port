// Port of Board / Bitboard. The 8x8 grid is one 64-bit word (bit y * 8 + x).
// JavaScript numbers are 53-bit, so the word is two int32 halves: lo = bits 0..31, hi = bits 32..63.
// Shifts match C# ulong shifts for every placement that fits on the board.

export const SIZE = 8;

export function shl(lo, hi, n) {
  lo |= 0;
  hi |= 0;
  if (n <= 0) return [lo, hi];
  if (n >= 64) return [0, 0];
  if (n >= 32) {
    const k = n - 32;
    return [0, ((lo << k) | (hi << k)) | 0];
  }
  return [(lo << n) | 0, ((hi << n) | (lo >>> (32 - n))) | 0];
}

export function bit(x, y) {
  return shl(1, 0, y * SIZE + x);
}

export function popcount(lo, hi) {
  let c = 0;
  let x = lo | 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  x = hi | 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

export function popcount32(n) {
  let c = 0;
  let x = n | 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

function rowMask(i) {
  return shl(0xff, 0, i * SIZE);
}

function colMask(i) {
  return shl(0x01010101, 0x01010101, i);
}

export const ROWS = Array.from({ length: SIZE }, (_, i) => rowMask(i));
export const COLS = Array.from({ length: SIZE }, (_, i) => colMask(i));

const WINDOWS = [];
for (let y = 0; y < SIZE - 1; y++) {
  for (let x = 0; x < SIZE - 1; x++) {
    let lo = 0;
    let hi = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const b = bit(x + dx, y + dy);
      lo = (lo | b[0]) | 0;
      hi = (hi | b[1]) | 0;
    }
    WINDOWS.push([lo, hi]);
  }
}

export function emptyBits(lo, hi) {
  return (lo | 0) === 0 && (hi | 0) === 0;
}

export function covers(lo, hi, mlo, mhi) {
  return (lo & mlo) === (mlo | 0) && (hi & mhi) === (mhi | 0);
}

export function overlaps(lo, hi, mlo, mhi) {
  return (lo & mlo) !== 0 || (hi & mhi) !== 0;
}

export function orBits(lo, hi, mlo, mhi) {
  return [(lo | mlo) | 0, (hi | mhi) | 0];
}

export function andNot(lo, hi, mlo, mhi) {
  return [(lo & ~mlo) | 0, (hi & ~mhi) | 0];
}

export function health(lo, hi) {
  let open = 0;
  for (const w of WINDOWS) if (!overlaps(lo, hi, w[0], w[1])) open++;
  return Math.min(1, open / (WINDOWS.length * 0.33));
}

function lineByte(lo, hi, i, columns) {
  if (!columns) {
    const word = i < 4 ? lo : hi;
    const shift = (i % 4) * 8;
    return (word >>> shift) & 0xff;
  }
  let col = 0;
  for (let k = 0; k < SIZE; k++) {
    const index = k * SIZE + i;
    const word = index < 32 ? lo : hi;
    const shift = index < 32 ? index : index - 32;
    if ((word >>> shift) & 1) col |= 1 << k;
  }
  return col;
}

function oneGap(empty) {
  empty &= 0xff;
  if (empty === 0 || popcount32(empty) > 4) return false;
  while ((empty & 1) === 0) empty >>= 1;
  return (empty & (empty + 1)) === 0;
}

// Lines one block away from clearing (a straight run of at most 4 empty cells).
export function setups(lo, hi) {
  let count = 0;
  for (let i = 0; i < SIZE; i++) {
    if (oneGap(~lineByte(lo, hi, i, false) & 0xff)) count++;
    if (oneGap(~lineByte(lo, hi, i, true) & 0xff)) count++;
  }
  return count;
}

export function placeAndClear(lo, hi, mlo, mhi) {
  let bits = orBits(lo, hi, mlo, mhi);
  let clearLo = 0;
  let clearHi = 0;
  let lines = 0;
  for (let i = 0; i < SIZE; i++) {
    if (covers(bits[0], bits[1], ROWS[i][0], ROWS[i][1])) {
      clearLo = (clearLo | ROWS[i][0]) | 0;
      clearHi = (clearHi | ROWS[i][1]) | 0;
      lines++;
    }
    if (covers(bits[0], bits[1], COLS[i][0], COLS[i][1])) {
      clearLo = (clearLo | COLS[i][0]) | 0;
      clearHi = (clearHi | COLS[i][1]) | 0;
      lines++;
    }
  }
  bits = andNot(bits[0], bits[1], clearLo, clearHi);
  return { lo: bits[0], hi: bits[1], lines };
}

function has(lo, hi, x, y) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return true;
  const b = bit(x, y);
  return overlaps(lo, hi, b[0], b[1]);
}

export function contact(lo, hi, shape, x, y) {
  const mask = shape.maskAt(x, y);
  let score = 0;
  for (const c of shape.cells) {
    const px = x + c.x;
    const py = y + c.y;
    const self = (nx, ny) => {
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) return true;
      const b = bit(nx, ny);
      const filled = overlaps(lo, hi, b[0], b[1]);
      const mine = overlaps(mask[0], mask[1], b[0], b[1]);
      return filled && !mine;
    };
    if (self(px - 1, py)) score++;
    if (self(px + 1, py)) score++;
    if (self(px, py - 1)) score++;
    if (self(px, py + 1)) score++;
  }
  return score;
}

export class Board {
  constructor() {
    this.lo = 0;
    this.hi = 0;
  }

  clear() {
    this.lo = 0;
    this.hi = 0;
  }

  get filled() {
    return popcount(this.lo, this.hi);
  }

  has(x, y) {
    const b = bit(x, y);
    return overlaps(this.lo, this.hi, b[0], b[1]);
  }

  set(x, y, value) {
    const b = bit(x, y);
    if (value) {
      this.lo = (this.lo | b[0]) | 0;
      this.hi = (this.hi | b[1]) | 0;
    } else {
      this.lo = (this.lo & ~b[0]) | 0;
      this.hi = (this.hi & ~b[1]) | 0;
    }
  }

  canPlace(shape, x, y) {
    if (x < 0 || y < 0 || x + shape.width > SIZE || y + shape.height > SIZE) return false;
    const m = shape.maskAt(x, y);
    return !overlaps(this.lo, this.hi, m[0], m[1]);
  }

  fits(shape) {
    for (let i = 0; i < shape.masksLo.length; i++) {
      if (!overlaps(this.lo, this.hi, shape.masksLo[i], shape.masksHi[i])) return true;
    }
    return false;
  }

  place(shape, x, y) {
    const m = shape.maskAt(x, y);
    this.lo = (this.lo | m[0]) | 0;
    this.hi = (this.hi | m[1]) | 0;
  }

  fullLines(rows, cols) {
    rows.length = 0;
    cols.length = 0;
    for (let i = 0; i < SIZE; i++) {
      if (covers(this.lo, this.hi, ROWS[i][0], ROWS[i][1])) rows.push(i);
      if (covers(this.lo, this.hi, COLS[i][0], COLS[i][1])) cols.push(i);
    }
  }

  linesIfPlaced(shape, x, y, rows, cols) {
    const m = shape.maskAt(x, y);
    const after = orBits(this.lo, this.hi, m[0], m[1]);
    if (rows) rows.length = 0;
    if (cols) cols.length = 0;
    let count = 0;
    for (let i = 0; i < SIZE; i++) {
      const rowNow = covers(after[0], after[1], ROWS[i][0], ROWS[i][1]);
      const rowWas = covers(this.lo, this.hi, ROWS[i][0], ROWS[i][1]);
      if (rowNow && !rowWas) {
        count++;
        rows?.push(i);
      }
      const colNow = covers(after[0], after[1], COLS[i][0], COLS[i][1]);
      const colWas = covers(this.lo, this.hi, COLS[i][0], COLS[i][1]);
      if (colNow && !colWas) {
        count++;
        cols?.push(i);
      }
    }
    return count;
  }

  clearLines(rows, cols) {
    for (const r of rows) {
      this.lo = (this.lo & ~ROWS[r][0]) | 0;
      this.hi = (this.hi & ~ROWS[r][1]) | 0;
    }
    for (const c of cols) {
      this.lo = (this.lo & ~COLS[c][0]) | 0;
      this.hi = (this.hi & ~COLS[c][1]) | 0;
    }
  }

  health() {
    return health(this.lo, this.hi);
  }
}

// silence unused helper warning by referencing has in a way that stays available for tests
export const solidOutside = has;
