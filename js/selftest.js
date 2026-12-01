// Port of the bitboard, the piece set, the solver and one director career.
// Run: node js/selftest.js

import { Board, popcount, health, ROWS, COLS, covers } from './bits.js';
import { ALL, getShape } from './shapes.js';
import { solvable, analyze, bestSpot } from './solver.js';
import { PieceDirector } from './director.js';
import { scoreMove } from './balance.js';
import { introOf, reportSkill } from './skill.js';
import { segmentsForShape, HEAD, BODY, TAIL } from './cats.js';
import { mulberry32 } from './math.js';
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const dot = getShape('Dot_0');
const o4 = getShape('O4_0');
const i3 = ALL.filter((s) => s.family === 'I3');
const horizontal = i3.find((s) => s.width === 3);
const vertical = i3.find((s) => s.height === 3);

assert(ALL.length >= 30, `shape count ${ALL.length}`);
assert(dot && o4 && getShape('O9_0') && getShape('L4_0'), 'missing families');
assert(new Set(ALL.map((s) => s.id)).size === ALL.length, 'duplicate ids');

const board = new Board();
assert(board.filled === 0, 'empty');
assert(health(0, 0) === 1, 'empty health');
board.place(o4, 0, 0);
assert(board.filled === 4, 'o4 place');
assert(!board.canPlace(o4, 0, 0), 'overlap');
assert(board.canPlace(o4, 2, 0), 'beside');

board.lo = ROWS[0][0];
board.hi = ROWS[0][1];
assert(covers(board.lo, board.hi, ROWS[0][0], ROWS[0][1]), 'row 0 full');
const rows = [];
const cols = [];
board.fullLines(rows, cols);
assert(rows.length === 1 && rows[0] === 0 && cols.length === 0, 'fullLines row');
board.clearLines(rows, cols);
assert(board.filled === 0, 'cleared');

board.lo = ROWS[7][0];
board.hi = ROWS[7][1];
board.fullLines(rows, cols);
assert(rows.length === 1 && rows[0] === 7, `row 7 ${rows}`);
board.clearLines(rows, cols);
assert(popcount(board.lo, board.hi) === 0, 'row 7 cleared');

board.clear();
board.lo = COLS[7][0];
board.hi = COLS[7][1];
board.fullLines(rows, cols);
assert(cols.length === 1 && cols[0] === 7, `col 7 ${cols}`);
assert(popcount(board.lo, board.hi) === 8, 'col 7 has 8');

const dot77 = dot.maskAt(7, 7);
assert(popcount(dot77[0], dot77[1]) === 1, 'dot corner pop');
board.clear();
board.place(dot, 7, 7);
assert(board.has(7, 7) && board.filled === 1, 'dot at 7,7');

const i5 = ALL.find((s) => s.family === 'I5' && s.height === 5);
board.clear();
board.place(i5, 7, 3);
assert(board.filled === 5, 'vertical I5 at the corner');
assert(board.has(7, 3) && board.has(7, 7), 'I5 ends');

const hSeg = segmentsForShape(horizontal);
assert(hSeg.length === 3 && hSeg[0].part === HEAD && hSeg[1].part === BODY && hSeg[2].part === TAIL, 'I3 parts');
assert(hSeg.every((s) => s.rot === 90), `horizontal rot ${hSeg.map((s) => s.rot)}`);
const vSeg = segmentsForShape(vertical);
assert(vSeg.every((s) => s.rot === 0), `vertical rot ${vSeg.map((s) => s.rot)}`);

const combo = { combo: 0, movesSinceClear: 0 };
assert(scoreMove(4, 1, false, combo) === 4 + 80, `line score ${scoreMove}`);
assert(combo.combo === 1, 'combo starts');
const again = scoreMove(4, 1, false, combo);
assert(again === 4 + 160 && combo.combo === 2, `combo 2 ${again}`);

assert(introOf(0) === 0, 'intro 0');
assert(introOf(10) === 1, 'intro 1');
const save = { gamesPlayed: 0, skill: 0, skillPeak: 0, skillRated: false };
reportSkill(save, 5000);
assert(save.skillRated && save.skill > 0 && save.skill < 1, 'rating moved');

assert(solvable(0, 0, o4, o4, o4), 'three squares fit on an empty board');
const emptyStats = analyze(0, 0, o4, o4, o4);
assert(emptyStats.solvable && emptyStats.orders === 6, `orders ${emptyStats.orders}`);

const director = new PieceDirector(mulberry32(1));
director.load({ sets: 0, tension: 0, target: 0, reliefLeft: 0, recent: [], intro: 0, skill: 0.25 });
const t0 = performance.now();
let lo = 0;
let hi = 0;
let score = 0;
let deals = 0;
const tray = [null, null, null];
for (let move = 0; move < 36; move++) {
  if (tray.every((p) => !p)) {
    const set = director.next(lo, hi, score);
    deals++;
    const dotOk = solvable(lo, hi, dot, dot, dot);
    if (!solvable(lo, hi, set[0], set[1], set[2]) && dotOk) {
      throw new Error(`deal ${deals} broke the guarantee`);
    }
    if (!set.some((s) => pieceFits(lo, hi, s))) break;
    tray[0] = set[0];
    tray[1] = set[1];
    tray[2] = set[2];
  }
  let placed = false;
  for (let i = 0; i < 3; i++) {
    if (!tray[i]) continue;
    const spot = bestSpot(lo, hi, tray[i]);
    if (!spot) continue;
    const b = new Board();
    b.lo = lo;
    b.hi = hi;
    b.place(tray[i], spot.spot.x, spot.spot.y);
    const rs = [];
    const cs = [];
    b.fullLines(rs, cs);
    const lines = rs.length + cs.length;
    const clearMaskLo = rs.reduce((a, r) => a | ROWS[r][0], 0) | cs.reduce((a, c) => a | COLS[c][0], 0);
    const clearMaskHi = rs.reduce((a, r) => a | ROWS[r][1], 0) | cs.reduce((a, c) => a | COLS[c][1], 0);
    const allClear = lines > 0 && ((b.lo & ~clearMaskLo) | 0) === 0 && ((b.hi & ~clearMaskHi) | 0) === 0;
    score += scoreMove(tray[i].count, lines, allClear, combo);
    b.clearLines(rs, cs);
    lo = b.lo;
    hi = b.hi;
    tray[i] = null;
    placed = true;
    break;
  }
  if (!placed) break;
}

const elapsed = performance.now() - t0;
assert(deals >= 4, `too few deals ${deals}`);
assert(score > 0, 'score');
console.log(`shapes ${ALL.length}`);
console.log(`deals ${deals}  score ${score}  filled ${popcount(lo, hi)}  ${elapsed.toFixed(0)} ms`);
console.log('selftest ok');

function pieceFits(lo, hi, shape) {
  for (let i = 0; i < shape.masksLo.length; i++) {
    if ((lo & shape.masksLo[i]) === 0 && (hi & shape.masksHi[i]) === 0) return true;
  }
  return false;
}
