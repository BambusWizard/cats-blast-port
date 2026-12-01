// Port of CatShapeProcessor. A piece becomes a chain of head / body / corner / tail parts.
// Grid y grows downward. Unity Vector2Int.up is +y, which walks down the board.

export const HEAD = 0;
export const BODY = 1;
export const TAIL = 2;
export const SINGLE = 3;
export const CORNER = 4;

const UP = { x: 0, y: 1 };
const DOWN = { x: 0, y: -1 };
const LEFT = { x: -1, y: 0 };
const RIGHT = { x: 1, y: 0 };

function sameDir(a, b) {
  return a.x === b.x && a.y === b.y;
}

function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function processPattern(cells, width, height) {
  const results = [];
  const visited = Array.from({ length: height }, () => Array(width).fill(false));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cells[y][x] && !visited[y][x]) {
        const chain = getChain({ x, y }, cells, visited, width, height);
        if (chain.length) results.push(...generateSegments(chain));
      }
    }
  }
  return results;
}

function inside(p, width, height, cells) {
  return p.x >= 0 && p.x < width && p.y >= 0 && p.y < height && cells[p.y][p.x];
}

function getChain(start, cells, visited, width, height) {
  const chain = [];
  let current = start;
  const dirs = [RIGHT, LEFT, DOWN, UP];
  while (true) {
    visited[current.y][current.x] = true;
    chain.push(current);
    let found = false;
    for (const dir of dirs) {
      const check = add(current, dir);
      if (inside(check, width, height, cells) && !visited[check.y][check.x]) {
        current = check;
        found = true;
        break;
      }
    }
    if (!found) break;
  }
  return chain;
}

function rotationOf(dir) {
  if (sameDir(dir, UP)) return 0;
  if (sameDir(dir, RIGHT)) return 90;
  if (sameDir(dir, DOWN)) return 180;
  return 270;
}

function cornerRotation(dirIn, dirOut) {
  if (sameDir(dirIn, UP)) return sameDir(dirOut, RIGHT) ? 0 : 90;
  if (sameDir(dirIn, RIGHT)) return sameDir(dirOut, DOWN) ? 90 : 180;
  if (sameDir(dirIn, DOWN)) return sameDir(dirOut, LEFT) ? 180 : 270;
  if (sameDir(dirIn, LEFT)) return sameDir(dirOut, UP) ? 270 : 0;
  return 0;
}

function generateSegments(chain) {
  if (chain.length === 1) {
    return [{ x: chain[0].x, y: chain[0].y, part: SINGLE, rot: 0 }];
  }
  const segments = [];
  for (let i = 0; i < chain.length; i++) {
    let part = BODY;
    let rot = 0;
    if (i === 0) {
      part = HEAD;
      rot = rotationOf(sub(chain[i + 1], chain[i]));
    } else if (i === chain.length - 1) {
      part = TAIL;
      rot = rotationOf(sub(chain[i], chain[i - 1]));
    } else {
      const dirIn = sub(chain[i], chain[i - 1]);
      const dirOut = sub(chain[i + 1], chain[i]);
      if (sameDir(dirIn, dirOut)) {
        part = BODY;
        rot = rotationOf(dirIn);
      } else {
        part = CORNER;
        rot = cornerRotation(dirIn, dirOut);
      }
    }
    segments.push({ x: chain[i].x, y: chain[i].y, part, rot });
  }
  return segments;
}

export function segmentsForShape(shape) {
  return processPattern(shape.grid(), shape.width, shape.height);
}
