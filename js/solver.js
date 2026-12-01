// Port of SetSolver. Solvable is an exact proof. Quality (dependency / lines) is budgeted.

import { overlaps, placeAndClear, health, contact } from './bits.js';
import { setDifficulty } from './balance.js';

export const ORDERS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

export const QualityBudget = 4000;

function fits(lo, hi, shape) {
  for (let i = 0; i < shape.masksLo.length; i++) {
    if (!overlaps(lo, hi, shape.masksLo[i], shape.masksHi[i])) return true;
  }
  return false;
}

export function exists3(lo, hi, a, b, c) {
  for (let i = 0; i < a.masksLo.length; i++) {
    if (overlaps(lo, hi, a.masksLo[i], a.masksHi[i])) continue;
    const after = placeAndClear(lo, hi, a.masksLo[i], a.masksHi[i]);
    if (exists2(after.lo, after.hi, b, c)) return true;
  }
  return false;
}

export function exists2(lo, hi, a, b) {
  for (let i = 0; i < a.masksLo.length; i++) {
    if (overlaps(lo, hi, a.masksLo[i], a.masksHi[i])) continue;
    const after = placeAndClear(lo, hi, a.masksLo[i], a.masksHi[i]);
    if (fits(after.lo, after.hi, b)) return true;
  }
  return false;
}

export function solvable(lo, hi, a, b, c) {
  const set = [a, b, c];
  for (const order of ORDERS) {
    if (exists3(lo, hi, set[order[0]], set[order[1]], set[order[2]])) return true;
  }
  return false;
}

function quality(startLo, startHi, lo, hi, a, b, c, dependency, lines, clearing, stats, budget) {
  for (let i = 0; i < a.masksLo.length; i++) {
    if (budget.left <= 0) return;
    const mlo = a.masksLo[i];
    const mhi = a.masksHi[i];
    if (overlaps(lo, hi, mlo, mhi)) continue;
    budget.left--;
    const dep = dependency + (overlaps(mlo, mhi, startLo, startHi) ? 1 : 0);
    const after = placeAndClear(lo, hi, mlo, mhi);
    const clears = clearing + (after.lines > 0 ? 1 : 0);
    if (b == null) {
      const total = lines + after.lines;
      if (clears > stats.clearingPieces) stats.clearingPieces = clears;
      if (dep < stats.dependency) stats.dependency = dep;
      const afterHealth = health(after.lo, after.hi);
      if (total > stats.maxLines || (total === stats.maxLines && afterHealth > stats.healthAfter)) {
        stats.maxLines = total;
        stats.healthAfter = afterHealth;
        stats.boardLo = after.lo;
        stats.boardHi = after.hi;
      }
      continue;
    }
    quality(startLo, startHi, after.lo, after.hi, b, c, null, dep, lines + after.lines, clears, stats, budget);
  }
}

export function analyze(lo, hi, a, b, c) {
  const set = [a, b, c];
  const stats = {
    solvable: false,
    orders: 0,
    forgiveness: 0,
    dependency: 3,
    maxLines: 0,
    clearingPieces: 0,
    healthAfter: health(lo, hi),
    boardLo: lo,
    boardHi: hi,
    spots: 0,
    cells: a.count + b.count + c.count,
    difficulty: 1,
  };

  for (const order of ORDERS) {
    if (exists3(lo, hi, set[order[0]], set[order[1]], set[order[2]])) stats.orders++;
  }
  stats.solvable = stats.orders > 0;
  if (!stats.solvable) return stats;

  let moves = 0;
  let safe = 0;
  stats.spots = Number.MAX_SAFE_INTEGER;
  for (let i = 0; i < 3; i++) {
    const p = set[i];
    const q = set[(i + 1) % 3];
    const r = set[(i + 2) % 3];
    let spots = 0;
    for (let m = 0; m < p.masksLo.length; m++) {
      if (overlaps(lo, hi, p.masksLo[m], p.masksHi[m])) continue;
      moves++;
      const after = placeAndClear(lo, hi, p.masksLo[m], p.masksHi[m]);
      if (exists2(after.lo, after.hi, q, r) || exists2(after.lo, after.hi, r, q)) spots++;
    }
    safe += spots;
    if (spots < stats.spots) stats.spots = spots;
  }
  stats.forgiveness = moves === 0 ? 0 : safe / moves;

  const budget = { left: QualityBudget };
  for (const order of ORDERS) {
    quality(lo, hi, lo, hi, set[order[0]], set[order[1]], set[order[2]], 0, 0, 0, stats, budget);
  }
  stats.difficulty = setDifficulty(stats);
  return stats;
}

export function bestSpot(lo, hi, shape) {
  let spot = null;
  let lines = 0;
  let best = -Infinity;
  for (let i = 0; i < shape.masksLo.length; i++) {
    if (overlaps(lo, hi, shape.masksLo[i], shape.masksHi[i])) continue;
    const cleared = placeAndClear(lo, hi, shape.masksLo[i], shape.masksHi[i]).lines;
    const s = shape.spots[i];
    const score = cleared * 100 + contact(lo, hi, shape, s.x, s.y);
    if (score <= best) continue;
    best = score;
    spot = s;
    lines = cleared;
  }
  return spot ? { spot, lines } : null;
}

export { fits as shapeFits };
