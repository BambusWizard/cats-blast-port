// Rules and run state. Port of CatsGame: place, clear, regrow, combo, director, revive.
// Drawing lives in render.js. This object is the model the canvas reads.

import { Board, ROWS, COLS } from './bits.js';
import { getShape } from './shapes.js';
import { PieceDirector, createDirectorState } from './director.js';
import { scoreMove, ComboWindow, MercyHealth, PointsPerCell } from './balance.js';
import { profileOf, reportSkill } from './skill.js';
import { devTools } from './dev.js';
import { segmentsForShape } from './cats.js';
import { SKINS } from './skins.js';
import { persist as writeSave } from './save.js';
import { tr, formatNumber, praise } from './i18n.js';

const SIZE = 8;

function emptyCell() {
  return { id: -1, skin: 0, part: 0, rot: 0, sleep: 0, landAt: 0, hopAt: 0 };
}

export function createGame(save, audio, haptic, hooks = {}) {
  const game = new Game(save, audio, haptic, hooks);
  game.showMenu();
  return game;
}

class Game {
  constructor(save, audio, haptic, hooks = {}) {
    this.save = save;
    this.audio = audio;
    this.haptic = haptic;
    this.hooks = hooks;
    this.board = new Board();
    this.director = new PieceDirector();
    this.cells = Array.from({ length: SIZE * SIZE }, emptyCell);
    this.tray = [null, null, null];
    this.run = null;
    this.over = false;
    this.ended = false;
    this.token = 1;
    this.events = [];
    this.rows = [];
    this.cols = [];
    this.nextHop = performance.now() + 1600;
    this.scoreAnim = null;
    this.view = {
      mode: 'menu',
      overlay: null,
      settingsOpen: false,
      sheet: 0,
      pressed: null,
      drag: null,
      ghost: [],
      ghostStrong: false,
      glow: [],
      shake: 0,
      shownScore: 0,
      scorePunch: 0,
      comboPunch: 0,
      banners: [],
      floaters: [],
      particles: [],
      results: null,
      hasRun: false,
      danger: false,
      frame: 'border',
      bestFlash: 0,
      nickname: hooks.nickname || 'Cat',
      dev: !!hooks.dev,
      avatar: null,
      board: null,
    };
  }

  showMenu() {
    this.view.mode = 'menu';
    this.view.overlay = null;
    this.view.settingsOpen = false;
    this.view.drag = null;
    this.view.ghost = [];
    this.view.glow = [];
    this.view.hasRun = !!(this.save.run && this.save.run.catIds && this.save.run.catIds.length === 64);
    this.syncChrome();
  }

  syncChrome() {
    const run = this.run;
    const beating = !!(run && run.score > this.save.best && this.save.best > 0);
    this.view.beating = beating;
    this.view.bestNumber = Math.max(this.save.best, beating ? run.score : 0);
    this.view.combo = run?.combo ?? 0;
    this.view.comboOn = (run?.combo ?? 0) >= 2;
    this.view.comboLeft = ComboWindow - (run?.movesSinceClear ?? 0);
    this.view.over = this.over;
    this.view.danger = false;
    if (run && !this.over) {
      const stuck = this.tray.some((p) => p && !p.fits);
      this.view.danger = this.board.health() < MercyHealth * 0.6 || stuck;
    }
    if (this.over) this.view.frame = 'red';
    else if (this.view.danger) this.view.frame = 'red';
    else if (this.view.comboOn) this.view.frame = 'gold';
    else this.view.frame = 'border';
    this.view.settings = {
      sound: this.save.sound,
      music: this.save.music,
      vibration: this.save.vibration,
    };
  }

  tick(now, dt) {
    const v = this.view;
    v.shake *= Math.exp(-dt * 8);
    const sheetTarget = v.settingsOpen ? 1 : 0;
    v.sheet += (sheetTarget - v.sheet) * Math.min(1, dt * 10);
    if (!v.settingsOpen && v.sheet < 0.02 && v.overlay === 'settings') v.overlay = null;

    if (this.scoreAnim) {
      const k = Math.min(1, (now - this.scoreAnim.t0) / 350);
      const e = 1 - (1 - k) ** 3;
      v.shownScore = this.scoreAnim.from + (this.scoreAnim.to - this.scoreAnim.from) * e;
      if (k >= 1) this.scoreAnim = null;
    }

    if (v.results && !v.results.done) {
      const dur = Math.min(1.4, Math.max(0.5, v.results.score / 1500)) * 1000;
      const k = Math.min(1, (now - v.results.t0) / dur);
      const e = 1 - (1 - k) ** 3;
      const shown = Math.round(v.results.score * e);
      if (shown - v.results.tickAt >= Math.max(1, v.results.score / 14)) {
        v.results.tickAt = shown;
        this.audio.play('tick', 0.9 + 0.4 * (shown / Math.max(1, v.results.score)), 0.5);
      }
      v.results.shown = shown;
      if (k >= 1) {
        v.results.done = true;
        v.results.shown = v.results.score;
        v.scorePunch = now;
        if (v.results.newBest) {
          this.audio.play('fanfare');
          this.haptic('medium');
          this.burstLogical(v.results.cx, v.results.cy, '#f2c14e', 46);
        }
      }
    }

    if (v.mode === 'play' && this.run && !this.over) {
      this.run.playSeconds += Math.min(dt, 1);
      if (now >= this.nextHop) {
        this.nextHop = now + 1600 + Math.random() * 1600;
        for (let n = 0; n < 6; n++) {
          const x = (Math.random() * SIZE) | 0;
          const y = (Math.random() * SIZE) | 0;
          const cell = this.cells[y * SIZE + x];
          if (cell.id < 0 || (cell.part !== 0 && cell.part !== 3)) continue;
          cell.hopAt = now;
          break;
        }
      }
    }

    const pending = this.events;
    this.events = [];
    for (const ev of pending) {
      if (ev.token !== this.token) continue;
      if (ev.at <= now) ev.fn();
      else this.events.push(ev);
    }

    v.banners = v.banners.filter((b) => now - b.born < b.life);
    v.floaters = v.floaters.filter((f) => now - f.born < f.life);
    v.particles = v.particles.filter((p) => now - p.born < p.life);
  }

  later(ms, fn) {
    this.events.push({ at: performance.now() + ms, fn, token: this.token });
  }

  // ── Input ──

  onDown(layout, p, pointerId) {
    const hit = hitAt(layout, p);
    if (hit && hit.startsWith('tray-') && this.canDrag()) {
      const index = Number(hit.slice(5));
      const piece = this.tray[index];
      if (piece) {
        this.view.drag = { index, pointerId, x: p.x, y: p.y };
        this.view.pressed = null;
        this.audio.play('pick', 1.15);
        this.haptic('light');
        this.updateGhost(layout);
        return 'drag';
      }
    }
    this.view.pressed = hit;
    return hit;
  }

  onMove(layout, p, pointerId) {
    const drag = this.view.drag;
    if (!drag || drag.pointerId !== pointerId) return;
    drag.x = p.x;
    drag.y = p.y;
    this.updateGhost(layout);
  }

  onUp(layout, p, pointerId) {
    const drag = this.view.drag;
    if (drag && drag.pointerId === pointerId) {
      this.view.drag = null;
      this.view.ghost = [];
      this.view.glow = [];
      const piece = this.tray[drag.index];
      const cell = piece && !this.over ? this.targetCell(layout, piece, drag) : null;
      if (!cell) {
        if (piece) {
          const center = dragCenter(layout, piece, drag);
          piece.fly = { x: center.x, y: center.y, start: performance.now(), dur: 220 };
          this.audio.play('invalid', 1, 0.7);
        }
      } else {
        this.place(layout, drag.index, cell);
      }
      this.view.pressed = null;
      return;
    }
    const hit = hitAt(layout, p);
    if (hit && hit === this.view.pressed) this.activate(layout, hit);
    this.view.pressed = null;
  }

  canDrag() {
    return this.view.mode === 'play' && !this.over && !this.view.overlay && !this.view.drag;
  }

  activate(layout, hit) {
    if (hit === 'dim' || hit === 'close') {
      if (this.view.overlay === 'profile') this.closeProfile();
      else this.closeSettings();
      return;
    }
    if (hit === 'block') return;
    this.audio.play('click');
    const tool = this.view.dev ? devTools.find((item) => item.id === hit) : null;
    if (hit === 'settings') this.openSettings();
    else if (hit === 'profile') this.openProfile();
    else if (hit === 'sound') this.toggle('sound');
    else if (hit === 'music') this.toggle('music');
    else if (hit === 'vibration') this.toggle('vibration');
    else if (tool) tool.run(this, layout);
    else if (hit === 'play') this.playFromMenu();
    else if (hit === 'new') this.newFromMenu();
    else if (hit === 'back') this.goHome();
    else if (hit === 'again') this.again(layout);
    else if (hit === 'home') this.leaveResults();
    else if (hit === 'revive') this.revive(layout);
  }

  toggle(key) {
    if (key === 'music') {
      this.audio.setMusic(!this.save.music);
    } else if (key === 'sound') {
      this.save.sound = !this.save.sound;
    } else {
      this.save.vibration = !this.save.vibration;
      if (this.save.vibration) this.haptic('medium');
    }
    this.persist();
    this.syncChrome();
  }

  openSettings() {
    this.view.settingsOpen = true;
    this.view.overlay = 'settings';
    this.audio.play('open');
    this.syncChrome();
  }

  closeSettings() {
    this.view.settingsOpen = false;
    this.audio.play('close');
  }

  openProfile() {
    this.view.settingsOpen = false;
    this.view.overlay = 'profile';
    this.view.board = null;
    this.audio.play('open');
    this.hooks.onProfile?.();
  }

  closeProfile() {
    if (this.view.overlay !== 'profile') return;
    this.view.overlay = null;
    this.audio.play('close');
  }

  playFromMenu() {
    this.audio.play('praise');
    if (this.save.run && this.save.run.catIds) this.restore(this.save.run);
    else this.newRun();
  }

  newFromMenu() {
    this.save.run = null;
    this.persist();
    this.audio.play('praise');
    this.newRun();
  }

  goHome() {
    if (this.view.mode !== 'play') {
      this.showMenu();
      return;
    }
    if (this.over) this.endRun();
    else this.capture();
    this.view.results = null;
    this.showMenu();
  }

  // ── Run ──

  newRun() {
    this.token++;
    this.events = [];
    this.over = false;
    this.ended = false;
    this.board.clear();
    this.cells = Array.from({ length: SIZE * SIZE }, emptyCell);
    this.tray = [null, null, null];
    const profile = profileOf(this.save);
    this.run = {
      score: 0,
      combo: 0,
      movesSinceClear: 0,
      lines: 0,
      maxCombo: 0,
      nextCatId: 0,
      beatBest: false,
      director: createDirectorState(profile.intro, profile.skill),
      moves: 0,
      allClears: 0,
      reliefSets: 0,
      fallbackSets: 0,
      revives: 0,
      playSeconds: 0,
    };
    this.director.load(this.run.director);
    this.view.mode = 'play';
    this.view.overlay = null;
    this.view.results = null;
    this.view.shownScore = 0;
    this.view.banners = [];
    this.view.floaters = [];
    this.view.particles = [];
    this.deal();
    this.capture();
    this.syncChrome();
  }

  restore(saved) {
    this.token++;
    this.events = [];
    this.run = saved;
    this.run.director = saved.director || createDirectorState(1, 0.25);
    if (!this.run.director.recent) this.run.director.recent = [];
    this.director.load(this.run.director);
    this.over = false;
    this.ended = false;
    this.board.clear();
    const now = performance.now();
    for (let i = 0; i < 64; i++) {
      const id = saved.catIds[i];
      const x = i % SIZE;
      const y = (i / SIZE) | 0;
      if (id < 0) {
        this.cells[i] = emptyCell();
        continue;
      }
      this.board.set(x, y, true);
      this.cells[i] = {
        id,
        skin: saved.skins[i] | 0,
        part: saved.parts[i] | 0,
        rot: saved.rotations[i] | 0,
        sleep: 0,
        landAt: now + (x + y) * 20,
        hopAt: 0,
      };
    }
    this.tray = [null, null, null];
    let any = false;
    for (let i = 0; i < 3; i++) {
      const shape = saved.tray ? getShape(saved.tray[i]) : null;
      if (!shape) continue;
      this.fillSlot(i, shape, saved.traySkins?.[i] ?? 0, 100 + i * 70);
      any = true;
    }
    this.view.mode = 'play';
    this.view.overlay = null;
    this.view.results = null;
    this.view.shownScore = this.run.score;
    this.view.banners = [];
    if (!any) this.deal();
    this.refreshFits();
    this.syncChrome();
    if (!this.anyFits()) this.gameOver();
  }

  deal() {
    const set = this.director.next(this.board.lo, this.board.hi, this.run.score);
    if (this.director.lastMode === 'relief') this.run.reliefSets++;
    else if (this.director.lastMode === 'fallback') this.run.fallbackSets++;
    for (let i = 0; i < 3; i++) {
      const skin = (Math.random() * SKINS.length) | 0;
      this.fillSlot(i, set[i], skin, i * 70);
    }
    this.audio.play('pick', 0.8, 0.6);
    this.refreshFits();
  }

  fillSlot(index, shape, skin, delay) {
    this.tray[index] = {
      shape,
      skin,
      segments: segmentsForShape(shape),
      fits: true,
      arrive: performance.now() + delay,
      fly: null,
    };
  }

  refreshFits() {
    for (const piece of this.tray) {
      if (piece) piece.fits = this.board.fits(piece.shape);
    }
    this.syncChrome();
  }

  anyFits() {
    return this.tray.some((p) => p && p.fits);
  }

  place(layout, index, at) {
    const piece = this.tray[index];
    const shape = piece.shape;
    const id = ++this.run.nextCatId;
    const now = performance.now();
    let order = 0;
    for (const seg of piece.segments) {
      const x = at.x + seg.x;
      const y = at.y + seg.y;
      const i = y * SIZE + x;
      this.cells[i] = {
        id,
        skin: piece.skin,
        part: seg.part,
        rot: seg.rot,
        sleep: 0,
        landAt: now + order * 25,
        hopAt: 0,
      };
      order++;
    }
    this.board.place(shape, at.x, at.y);
    this.tray[index] = null;
    this.run.moves++;
    this.audio.play('place', 0.95 + Math.random() * 0.13);
    this.haptic('light');

    this.board.fullLines(this.rows, this.cols);
    const lines = this.rows.length + this.cols.length;
    let clearLo = 0;
    let clearHi = 0;
    for (const r of this.rows) {
      clearLo |= ROWS[r][0];
      clearHi |= ROWS[r][1];
    }
    for (const c of this.cols) {
      clearLo |= COLS[c][0];
      clearHi |= COLS[c][1];
    }
    const allClear = lines > 0 && (this.board.lo & ~clearLo) === 0 && (this.board.hi & ~clearHi) === 0;
    const comboState = { combo: this.run.combo, movesSinceClear: this.run.movesSinceClear };
    const points = scoreMove(shape.count, lines, allClear, comboState);
    this.run.combo = comboState.combo;
    this.run.movesSinceClear = comboState.movesSinceClear;

    if (lines > 0) {
      this.run.lines += lines;
      this.run.maxCombo = Math.max(this.run.maxCombo, this.run.combo);
      if (allClear) this.run.allClears++;
      this.clearLines(layout, at, shape, lines, points - shape.count * PointsPerCell, allClear);
    }

    this.addScore(layout, points);
    if (this.run.combo >= 2 && lines > 0) this.view.comboPunch = now;
    this.syncChrome();

    const empty = this.tray.every((p) => !p);
    if (empty) this.deal();
    this.refreshFits();
    if (this.tray.some((p) => p) && !this.anyFits()) {
      this.gameOver();
      return;
    }
    this.capture();
  }

  clearLines(layout, at, shape, lines, clearPoints, allClear) {
    const origin = { x: at.x + shape.width / 2, y: at.y + shape.height / 2 };
    const cleared = [];
    const seen = new Set();
    for (const r of this.rows) {
      for (let x = 0; x < SIZE; x++) {
        const key = `${x},${r}`;
        if (seen.has(key)) continue;
        seen.add(key);
        cleared.push({ x, y: r });
      }
    }
    for (const c of this.cols) {
      for (let y = 0; y < SIZE; y++) {
        const key = `${c},${y}`;
        if (seen.has(key)) continue;
        seen.add(key);
        cleared.push({ x: c, y });
      }
    }

    const broken = new Set();
    for (const c of cleared) {
      const i = c.y * SIZE + c.x;
      const cell = this.cells[i];
      const dist = Math.hypot(origin.x - c.x, origin.y - c.y);
      this.burstCell(layout, c.x, c.y, cell, dist * 35);
      broken.add(cell.id);
      this.cells[i] = emptyCell();
    }
    this.board.clearLines(this.rows, this.cols);
    for (const id of broken) this.regrow(id);

    const combo = this.run.combo;
    const pitch = 1 + Math.min(combo - 1, 8) * 0.07;
    this.audio.play('clear', pitch);
    if (lines >= 2) this.later(80, () => this.audio.play('clear', pitch * 1.12, 0.8));
    this.view.shake = 6 + lines * 7;
    if (lines >= 3 || combo >= 4) this.haptic('heavy');
    else this.haptic('medium');

    const fx = cellCenter(layout, Math.max(0, Math.min(SIZE - 1, Math.round(origin.x - 0.5))), Math.max(0, Math.min(SIZE - 1, Math.round(origin.y - 0.5))));
    this.floater(`+${formatNumber(clearPoints)}`, fx.x, fx.y, '#f2c14e', 64);

    if (allClear) {
      this.banner(tr('ALL CLEAR!', 'ВСЕ ЧИСТО!'), '#3ddc6e', 96, 0);
      this.burstLogical(layout.board.x + layout.board.outer / 2, layout.board.y + layout.board.outer / 2, '#3ddc6e', 48);
      this.audio.play('fanfare');
      this.haptic('heavy');
    } else {
      const word = praise(lines, combo);
      if (word) {
        this.banner(word, lines >= 3 ? '#f2c14e' : '#eceaf5', lines >= 3 ? 88 : 72, 0);
        this.audio.play('praise', 1 + (lines - 2) * 0.06);
      }
    }
    if (combo >= 2) this.banner(tr(`COMBO x${combo}`, `КОМБО x${combo}`), '#f2c14e', 52, 70);
  }

  regrow(id) {
    const remaining = [];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (this.cells[y * SIZE + x].id === id) remaining.push({ x, y });
      }
    }
    while (remaining.length) {
      const cluster = [remaining.shift()];
      for (let k = 0; k < cluster.length; k++) {
        const c = cluster[k];
        for (let j = remaining.length - 1; j >= 0; j--) {
          const n = remaining[j];
          if (Math.abs(n.x - c.x) + Math.abs(n.y - c.y) !== 1) continue;
          cluster.push(n);
          remaining.splice(j, 1);
        }
      }
      let minX = SIZE;
      let minY = SIZE;
      let maxX = 0;
      let maxY = 0;
      for (const c of cluster) {
        minX = Math.min(minX, c.x);
        minY = Math.min(minY, c.y);
        maxX = Math.max(maxX, c.x);
        maxY = Math.max(maxY, c.y);
      }
      const h = maxY - minY + 1;
      const w = maxX - minX + 1;
      const grid = Array.from({ length: h }, () => Array(w).fill(false));
      for (const c of cluster) grid[c.y - minY][c.x - minX] = true;
      const segs = segmentsForShape({ width: w, height: h, grid: () => grid });
      const newId = ++this.run.nextCatId;
      for (const seg of segs) {
        const x = seg.x + minX;
        const y = seg.y + minY;
        const i = y * SIZE + x;
        this.cells[i].id = newId;
        this.cells[i].part = seg.part;
        this.cells[i].rot = seg.rot;
      }
    }
  }

  addScore(layout, points) {
    const beforeBest = this.run.score <= this.save.best;
    this.run.score += points;
    this.scoreAnim = { from: this.view.shownScore, to: this.run.score, t0: performance.now() };
    this.view.scorePunch = performance.now();
    if (beforeBest && this.run.score > this.save.best && this.save.best > 0 && !this.run.beatBest) {
      this.run.beatBest = true;
      this.view.bestFlash = performance.now();
      const pill = layout.bestPill;
      this.burstLogical(pill.x + pill.w / 2, pill.y + pill.h / 2, '#f2c14e', 24);
      this.banner(tr('NEW BEST!', 'НОВЫЙ РЕКОРД!'), '#f2c14e', 52, -40);
      this.audio.play('fanfare', 1.1, 0.7);
    }
  }

  gameOver() {
    this.over = true;
    this.view.drag = null;
    this.view.ghost = [];
    this.view.glow = [];
    this.syncChrome();
    this.capture();
    this.audio.play('gameOver');
    this.haptic('heavy');
    this.view.shake = 10;
    this.banner(tr('No space!', 'Нет места!'), '#e5484d', 88, 0);
    const token = this.token;
    for (let y = 0; y < SIZE; y++) {
      this.later(500 + y * 70, () => {
        if (token !== this.token) return;
        for (let x = 0; x < SIZE; x++) {
          const cell = this.cells[y * SIZE + x];
          if (cell.id >= 0) cell.sleep = 1;
        }
        this.audio.play('sleep', 1.3 - y * 0.05, 0.5);
      });
    }
    this.later(1600, () => {
      if (token !== this.token || !this.over) return;
      this.openResults();
    });
  }

  openResults() {
    const run = this.run;
    const newBest = run.score > this.save.best;
    this.view.results = {
      score: run.score,
      shown: 0,
      tickAt: 0,
      best: Math.max(this.save.best, run.score),
      lines: run.lines,
      maxCombo: Math.max(1, run.maxCombo),
      revive: run.revives === 0,
      newBest,
      done: run.score === 0,
      t0: performance.now(),
      cat: (Math.random() * SKINS.length) | 0,
      cx: 540,
      cy: 860,
    };
    this.view.overlay = 'results';
  }

  again() {
    this.view.results = null;
    this.view.overlay = null;
    this.endRun();
    this.newRun();
  }

  leaveResults() {
    this.view.results = null;
    this.view.overlay = null;
    this.endRun();
    this.showMenu();
  }

  revive(layout) {
    if (!this.run || this.run.revives > 0 || this.view.adBusy) return;
    const grant = () => {
      if (!this.run || this.run.revives > 0 || !this.over) return;
      this.grantRevive(layout);
    };
    const ask = this.hooks.showRewarded;
    if (!ask) {
      grant();
      return;
    }
    this.view.adBusy = true;
    ask().then((ok) => {
      this.view.adBusy = false;
      if (ok) grant();
    }).catch(() => {
      this.view.adBusy = false;
    });
  }

  grantRevive(layout) {
    this.run.revives++;
    this.over = false;
    this.view.results = null;
    this.view.overlay = null;
    this.token++;
    for (const cell of this.cells) cell.sleep = 0;
    this.tray = [null, null, null];
    this.openRows(layout, 2);
    this.deal();
    this.refreshFits();
    this.syncChrome();
    if (this.tray.some((p) => p) && !this.anyFits()) {
      this.gameOver();
      return;
    }
    this.capture();
    this.banner(tr("You're back!", 'Снова в игре!'), '#f2c14e', 72, 0);
    this.audio.play('praise', 1.05);
    this.haptic('medium');
  }

  openRows(layout, count) {
    const broken = new Set();
    for (let n = 0; n < count; n++) {
      let row = -1;
      let bestFill = 0;
      for (let y = 0; y < SIZE; y++) {
        let fill = 0;
        for (let x = 0; x < SIZE; x++) if (this.board.has(x, y)) fill++;
        if (fill <= bestFill) continue;
        bestFill = fill;
        row = y;
      }
      if (row < 0) break;
      for (let x = 0; x < SIZE; x++) {
        if (!this.board.has(x, row)) continue;
        const i = row * SIZE + x;
        this.burstCell(layout, x, row, this.cells[i], x * 20);
        broken.add(this.cells[i].id);
        this.cells[i] = emptyCell();
      }
      this.board.clearLines([row], []);
    }
    for (const id of broken) this.regrow(id);
  }

  endRun() {
    if (this.ended || !this.run) return;
    this.ended = true;
    const newBest = this.run.score > this.save.best;
    reportSkill(this.save, this.run.score);
    this.save.gamesPlayed++;
    this.save.totalLines += this.run.lines;
    this.save.bestCombo = Math.max(this.save.bestCombo, this.run.maxCombo);
    if (newBest) this.save.best = this.run.score;
    const finished = this.run.score;
    this.save.run = null;
    this.run = null;
    this.persist();
    this.hooks.onScore?.(finished);
  }

  capture() {
    if (!this.run) return;
    this.run.catIds = this.cells.map((c) => c.id);
    this.run.skins = this.cells.map((c) => c.skin);
    this.run.parts = this.cells.map((c) => c.part);
    this.run.rotations = this.cells.map((c) => c.rot);
    this.run.tray = this.tray.map((p) => (p ? p.shape.id : null));
    this.run.traySkins = this.tray.map((p) => (p ? p.skin : 0));
    this.save.run = this.run;
    this.persist();
  }

  persist() {
    writeSave(this.save);
  }

  flush() {
    if (this.view.mode === 'play' && this.run && !this.ended) this.capture();
    else writeSave(this.save);
  }

  // ── Geometry of a drag ──

  targetCell(layout, piece, drag) {
    const b = layout.board;
    const cell = b.cell;
    const w = piece.shape.width * cell;
    const h = piece.shape.height * cell;
    const center = dragCenter(layout, piece, drag);
    const absX = center.x - w / 2 + cell / 2;
    const absY = center.y - h / 2 + cell / 2;
    let gx = Math.round((absX - b.cellsX) / cell - 0.5);
    let gy = Math.round((absY - b.cellsY) / cell - 0.5);
    if (this.board.canPlace(piece.shape, gx, gy)) return { x: gx, y: gy };

    let best = null;
    let bestD = Infinity;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = gx + dx;
        const y = gy + dy;
        if (!this.board.canPlace(piece.shape, x, y)) continue;
        const cx = b.cellsX + (x + 0.5) * cell;
        const cy = b.cellsY + (y + 0.5) * cell;
        const d = (cx - absX) ** 2 + (cy - absY) ** 2;
        if (d >= bestD || d > cell * cell * 0.55) continue;
        bestD = d;
        best = { x, y };
      }
    }
    return best;
  }

  updateGhost(layout) {
    const drag = this.view.drag;
    const piece = drag && this.tray[drag.index];
    if (!piece) {
      this.view.ghost = [];
      this.view.glow = [];
      return;
    }
    const cell = this.targetCell(layout, piece, drag);
    if (!cell) {
      this.view.ghost = [];
      this.view.glow = [];
      return;
    }
    this.view.ghost = piece.segments.map((seg) => ({
      x: cell.x + seg.x,
      y: cell.y + seg.y,
      part: seg.part,
      rot: seg.rot,
      skin: piece.skin,
    }));
    const lines = this.board.linesIfPlaced(piece.shape, cell.x, cell.y, this.rows, this.cols);
    this.view.ghostStrong = lines > 0;
    const glow = [];
    if (lines > 0) {
      for (const r of this.rows) for (let x = 0; x < SIZE; x++) glow.push({ x, y: r });
      for (const c of this.cols) for (let y = 0; y < SIZE; y++) glow.push({ x: c, y });
    }
    this.view.glow = glow;
  }

  burstCell(layout, x, y, cell, delay) {
    const at = cellCenter(layout, x, y);
    const color = SKINS[cell.skin]?.fur ?? '#ffd56a';
    this.later(delay, () => this.burstLogical(at.x, at.y, color, 7));
  }

  burstLogical(x, y, color, n) {
    const now = performance.now();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 80 + Math.random() * 220;
      this.view.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 40,
        born: now,
        life: 450 + Math.random() * 200,
        color,
        size: 8 + Math.random() * 8,
      });
    }
  }

  banner(text, color, size, dy) {
    this.view.banners.push({ text, color, size, dy, born: performance.now(), life: 1100 });
  }

  floater(text, x, y, color, size) {
    this.view.floaters.push({ text, x, y, color, size, born: performance.now(), life: 800 });
  }
}

export function dragCenter(layout, piece, drag) {
  const cell = layout.board.cell;
  const h = piece.shape.height * cell;
  const lift = cell * (170 / 112);
  return { x: drag.x, y: drag.y - lift - h / 2 };
}

export function cellCenter(layout, x, y) {
  const b = layout.board;
  return { x: b.cellsX + (x + 0.5) * b.cell, y: b.cellsY + (y + 0.5) * b.cell };
}

export function hitAt(layout, p) {
  const hits = layout.hits;
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (p.x >= h.x && p.y >= h.y && p.x <= h.x + h.w && p.y <= h.y + h.h) return h.id;
  }
  return null;
}
