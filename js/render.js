// Canvas presentation. Logical space is 1080 wide; height follows a tall phone and letterboxes on a wide window.

import { dragCenter } from './game.js';
import { devTools } from './dev.js';
import { tr, formatNumber } from './i18n.js';
import { easeOutCubic, easeOutBack, clamp01 } from './math.js';

export const PAL = {
  bg: '#15142b',
  panel: '#1b1f35',
  raised: '#262b47',
  border: '#3b4366',
  text: '#eceaf5',
  muted: '#8e93ad',
  dark: '#1a1626',
  gold: '#f2c14e',
  green: '#3ddc6e',
  red: '#e5484d',
  tileA: '#22274a',
  tileB: '#1e2342',
};

const FRAME = { border: PAL.border, gold: PAL.gold, red: PAL.red };

export function metrics() {
  const ww = window.innerWidth;
  const hh = window.innerHeight;
  const aspect = hh / Math.max(1, ww);
  const tall = 1920 / 1080;
  let scale;
  let ox = 0;
  let oy = 0;
  let lh;
  if (aspect >= tall * 0.92) {
    lh = 1080 * aspect;
    scale = ww / 1080;
  } else {
    lh = 1920;
    scale = hh / 1920;
    ox = (ww - 1080 * scale) / 2;
  }
  const tg = window.Telegram?.WebApp;
  const a = tg?.safeAreaInset || {};
  const b = tg?.contentSafeAreaInset || {};
  const top = ((a.top || 0) + (b.top || 0)) / scale + 24;
  const bottom = ((a.bottom || 0) + (b.bottom || 0)) / scale + 20;
  return { lw: 1080, lh, ox, oy, scale, top, bottom, ww, hh };
}

export function pointerPos(e, m) {
  return { x: (e.clientX - m.ox) / m.scale, y: (e.clientY - m.oy) / m.scale };
}

export function fitCanvas(canvas, m) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.max(1, Math.round(m.ww * dpr));
  const h = Math.max(1, Math.round(m.hh * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, m.ww, m.hh);
  ctx.setTransform(dpr * m.scale, 0, 0, dpr * m.scale, dpr * m.ox, dpr * m.oy);
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

function push(layout, id, rect) {
  layout.hits.push({ id, x: rect.x, y: rect.y, w: rect.w, h: rect.h });
}

export function computeLayout(game, m) {
  const view = game.view;
  const layout = { lw: m.lw, lh: m.lh, top: m.top, bottom: m.bottom, hits: [] };
  if (view.mode === 'play') layoutPlay(layout, view);
  else layoutMenu(layout, view, game);
  if (view.overlay === 'settings') layoutSettings(layout, game);
  if (view.overlay === 'profile') layoutProfile(layout);
  if (view.overlay === 'results' && view.results) layoutResults(layout, view);
  return layout;
}

function layoutMenu(L, view, game) {
  const cx = L.lw / 2;
  L.gear = { x: L.lw - 152, y: L.top, w: 112, h: 112 };
  L.profile = { x: 36, y: L.top, w: 390, h: 112 };
  if (!view.overlay) {
    push(L, 'settings', L.gear);
    push(L, 'profile', L.profile);
  }
  L.logoY = L.top + 210;
  L.titleY = L.logoY + 250;
  L.subY = L.titleY + 100;
  L.bestBox = { x: cx - 280, y: L.subY + 90, w: 560, h: 200 };
  const playY = L.bestBox.y + 250;
  L.play = {
    x: cx - 340,
    y: playY,
    w: 680,
    h: 156,
    label: view.hasRun ? tr('CONTINUE', 'ПРОДОЛЖИТЬ') : tr('PLAY', 'ИГРАТЬ'),
  };
  push(L, 'play', L.play);
  if (view.hasRun) {
    L.play.sub = tr('Score ', 'Счет ') + formatNumber(game.save.run?.score ?? 0);
    L.fresh = { x: cx - 270, y: playY + 190, w: 540, h: 116, label: tr('NEW GAME', 'НОВАЯ ИГРА') };
    push(L, 'new', L.fresh);
  }
  L.games = game.save.gamesPlayed;
  L.lines = game.save.totalLines;
  L.bestValue = game.save.best;
  L.creditY = L.lh - L.bottom - 28;
}

function layoutPlay(L, view) {
  const top = L.top;
  L.back = { x: 36, y: top, w: 112, h: 112 };
  L.gear = { x: L.lw - 148, y: top, w: 112, h: 112 };
  L.bestPill = { x: (L.lw - 420) / 2, y: top + 6, w: 420, h: 100 };
  if (!view.overlay) {
    push(L, 'back', L.back);
    push(L, 'settings', L.gear);
  }

  let trayH = 280;
  let scoreBlock = 210;
  const gap = 24;
  const headerBottom = top + 130;
  let avail = L.lh - headerBottom - L.bottom - scoreBlock - trayH - gap * 2;
  let boardOuter = Math.min(L.lw - 72, avail);
  if (boardOuter < 560) {
    trayH = 210;
    scoreBlock = 170;
    avail = L.lh - headerBottom - L.bottom - scoreBlock - trayH - gap * 2;
    boardOuter = Math.min(L.lw - 56, Math.max(420, avail));
  }
  const cell = boardOuter / 8.36;
  const pad = (boardOuter - cell * 8) / 2;
  const blockH = scoreBlock + boardOuter + gap + trayH;
  const slack = L.lh - headerBottom - L.bottom - blockH;
  // Phone webviews already inset for Telegram. Keep the score and board up under the buttons.
  let y = headerBottom + (slack > 80 ? Math.min(28, slack * 0.12) : Math.max(0, slack) / 2);
  L.score = { x: 80, y, w: L.lw - 160, h: scoreBlock * 0.62 };
  L.combo = { x: (L.lw - 560) / 2, y: y + scoreBlock * 0.62, w: 560, h: scoreBlock * 0.38 };
  y += scoreBlock;
  const boardX = (L.lw - boardOuter) / 2;
  L.board = { x: boardX, y, outer: boardOuter, cell, pad, cellsX: boardX + pad, cellsY: y + pad };
  y += boardOuter + gap;
  L.tray = { x: 28, y, w: L.lw - 56, h: trayH, slots: [] };
  const slotW = L.tray.w / 3;
  for (let i = 0; i < 3; i++) {
    const slot = { x: L.tray.x + i * slotW + 8, y: L.tray.y, w: slotW - 16, h: trayH };
    L.tray.slots.push(slot);
    if (!view.overlay) push(L, `tray-${i}`, slot);
  }
}

function layoutProfile(L) {
  push(L, 'dim', { x: 0, y: 0, w: L.lw, h: L.lh });
  const margin = 20;
  const w = Math.min(920, L.lw - margin * 2);
  const h = Math.min(1180, L.lh - L.top - L.bottom - margin * 2);
  const sheet = { x: (L.lw - w) / 2, y: Math.max(L.top + margin, (L.lh - h) / 2), w, h };
  L.profileSheet = sheet;
  push(L, 'block', sheet);
  L.close = { x: sheet.x + sheet.w - 124, y: sheet.y + 22, w: 96, h: 96 };
  push(L, 'close', L.close);
  L.nickField = { x: sheet.x + 188, y: sheet.y + 156, w: w - 236, h: 84 };
  const listTop = sheet.y + 290;
  const room = sheet.y + h - 36 - listTop;
  L.boardRows = Math.max(4, Math.min(12, Math.floor(room / 64)));
  L.boardList = { x: sheet.x + 36, y: listTop, w: w - 72, h: room };
}

export function settingsItems(game) {
  const items = [
    { id: 'sound', icon: 'sound', label: tr('Sound', 'Звук'), kind: 'toggle', on: game.save.sound },
    { id: 'music', icon: 'music', label: tr('Music', 'Музыка'), kind: 'toggle', on: game.save.music },
    { id: 'vibration', icon: 'vibrate', label: tr('Vibration', 'Вибрация'), kind: 'toggle', on: game.save.vibration },
  ];
  if (!game.view.dev) return items;
  for (const tool of devTools) {
    items.push({
      id: tool.id,
      icon: tool.icon,
      label: tr(tool.en, tool.ru),
      kind: tool.toggle ? 'toggle' : 'dev',
      on: tool.toggle ? !!tool.on(game) : false,
      pill: tool.toggle ? '' : tr(tool.pillEn, tool.pillRu),
    });
  }
  return items;
}

function layoutSettings(L, game) {
  push(L, 'dim', { x: 0, y: 0, w: L.lw, h: L.lh });
  const margin = 20;
  const items = settingsItems(game);
  const w = Math.min(920, L.lw - margin * 2);
  const titleH = 118;
  const rowH = items.length > 3 ? 112 : 156;
  const h = Math.min(L.lh - L.top - L.bottom - margin * 2, titleH + 28 + items.length * rowH);
  const k = game.view.sheet ?? 0;
  const restY = Math.max(L.top + margin, L.lh - L.bottom - margin - h);
  const y = restY + (1 - k) * (h + 40);
  const sheet = { x: (L.lw - w) / 2, y, w, h };
  L.sheet = sheet;
  push(L, 'block', sheet);
  L.close = { x: sheet.x + sheet.w - 124, y: sheet.y + 22, w: 96, h: 96 };
  push(L, 'close', L.close);
  const rowGap = (h - titleH - 28) / items.length;
  L.rows = items.map((item, i) => {
    const row = { x: sheet.x + 32, y: sheet.y + titleH + i * rowGap, w: w - 64, h: rowGap - 12 };
    const pillW = Math.min(230, row.w * 0.36);
    const pillH = Math.min(104, row.h);
    const pill = { x: row.x + row.w - pillW, y: row.y + (row.h - pillH) / 2, w: pillW, h: pillH };
    push(L, item.id, pill);
    return { row, pill, item };
  });
}

function layoutResults(L, view) {
  push(L, 'block', { x: 0, y: 0, w: L.lw, h: L.lh });
  const tall = view.results.revive;
  const w = Math.min(900, L.lw - 80);
  const h = tall ? 1180 : 1020;
  const panel = { x: (L.lw - w) / 2, y: Math.max(L.top, (L.lh - h) / 2 - 10), w, h };
  L.resultsPanel = panel;
  const again = {
    x: panel.x + 70,
    y: panel.y + h - (tall ? 290 : 250),
    w: w - 140,
    h: tall ? 110 : 140,
    label: tr('PLAY AGAIN', 'ЕЩЕ РАЗ'),
    gold: !tall,
  };
  const home = {
    x: panel.x + 70,
    y: panel.y + h - (tall ? 160 : 100),
    w: w - 140,
    h: tall ? 96 : 110,
    label: tr('HOME', 'МЕНЮ'),
  };
  L.resultButtons = { again, home };
  if (tall) {
    L.resultButtons.revive = {
      x: panel.x + 70,
      y: panel.y + h - 430,
      w: w - 140,
      h: 124,
      label: view.adBusy ? '...' : tr('CONTINUE FOR AN AD', 'ПРОДОЛЖИТЬ ЗА РЕКЛАМУ'),
      icon: view.adBusy ? null : 'reward',
    };
    if (view.results.done) push(L, 'revive', L.resultButtons.revive);
  }
  if (view.results.done) {
    push(L, 'again', again);
    push(L, 'home', home);
  }
  L.scoreAnchor = { x: panel.x + w / 2, y: panel.y + 500 };
}

export function drawLoading(ctx, m) {
  text(ctx, 'CATS BLOCKS', m.lw / 2, m.lh / 2 - 40, 72, PAL.text, 'center');
  text(ctx, 'PawBlast', m.lw / 2, m.lh / 2 + 50, 40, PAL.gold, 'center');
}

export function draw(ctx, assets, game, layout, now) {
  const view = game.view;
  if (view.mode === 'menu') drawMenu(ctx, assets, game, layout, now);
  else drawPlay(ctx, assets, game, layout, now);
  for (const p of view.particles) {
    const t = (now - p.born) / p.life;
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = p.color;
    const x = p.x + p.vx * t * (p.life / 1000);
    const y = p.y + p.vy * t * (p.life / 1000) + 180 * t * t;
    ctx.fillRect(x, y, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  if (view.overlay === 'settings') drawSettings(ctx, assets, game, layout, now);
  if (view.overlay === 'profile') drawProfile(ctx, assets, game, layout);
  if (view.overlay === 'results' && view.results) drawResults(ctx, assets, game, layout, now);
}

function drawMenu(ctx, assets, game, L, now) {
  const bob = Math.sin(now / 500);
  const logoCell = 104;
  longCat(ctx, assets, 0, L.lw / 2 - (7 * logoCell) / 2, L.logoY, 5, logoCell, now, 1);
  text(ctx, 'CATS BLOCKS', L.lw / 2, L.titleY, 104, PAL.text, 'center');
  ctx.save();
  ctx.translate(L.lw / 2, L.subY);
  ctx.rotate(-4 * Math.PI / 180);
  ctx.scale(1 + bob * 0.03, 1 + bob * 0.03);
  text(ctx, 'PawBlast', 0, 0, 72, PAL.gold, 'center');
  ctx.restore();

  panel(ctx, L.bestBox.x, L.bestBox.y, L.bestBox.w, L.bestBox.h, PAL.panel, PAL.gold);
  text(ctx, tr('BEST', 'РЕКОРД'), L.lw / 2, L.bestBox.y + 48, 28, PAL.muted, 'center', 6);
  blitIcon(ctx, assets, 'crown', PAL.gold, L.lw / 2 - 200, L.bestBox.y + 100, 64, 64);
  text(ctx, formatNumber(L.bestValue), L.lw / 2 + 30, L.bestBox.y + 132, 80, PAL.text, 'center');

  const pulse = 1 + Math.sin(now / 280) * 0.02;
  const pressed = game.view.pressed === 'play';
  drawButton(ctx, L.play, PAL.gold, textOn(PAL.gold), pressed ? 0.94 : pulse);
  if (L.fresh) drawButton(ctx, L.fresh, PAL.raised, PAL.text, game.view.pressed === 'new' ? 0.94 : 1);
  if (L.games > 0) {
    const line = tr(
      `Games ${L.games}   ·   Lines ${formatNumber(L.lines)}`,
      `Игры ${L.games}   ·   Линии ${formatNumber(L.lines)}`,
    );
    text(ctx, line, L.lw / 2, L.lh - L.bottom - 80, 28, PAL.muted, 'center');
  }
  text(ctx, tr('Music: Snowy Village — Louswan', 'Музыка: Snowy Village — Louswan'), L.lw / 2, L.creditY, 22, PAL.muted, 'center');
  drawProfileChip(ctx, game.view, L.profile, game.view.pressed === 'profile');
  iconButton(ctx, assets, L.gear, 'gear', PAL.text, game.view.pressed === 'settings');

  if (L.lh > 1700) {
    for (let i = 0; i < 3; i++) {
      const cell = 56;
      const len = (3 + i) * cell;
      const span = L.lw + len + 80;
      const x = ((now * (0.04 + i * 0.01) + i * 400) % span) - len;
      longCat(ctx, assets, 1 + ((i * 3) % 8), x, L.lh - L.bottom - 150 - i * 70, 1 + i, cell, now, 0.45);
    }
  }
}

function drawPlay(ctx, assets, game, L, now) {
  const view = game.view;
  iconButton(ctx, assets, L.back, 'chevron', PAL.text, view.pressed === 'back', -Math.PI / 2);
  iconButton(ctx, assets, L.gear, 'gear', PAL.text, view.pressed === 'settings');
  const pillStroke = view.beating ? PAL.gold : PAL.border;
  panel(ctx, L.bestPill.x, L.bestPill.y, L.bestPill.w, L.bestPill.h, PAL.panel, pillStroke);
  blitIcon(ctx, assets, 'crown', PAL.gold, L.bestPill.x + 24, L.bestPill.y + 18, 64, 64);
  text(ctx, formatNumber(view.bestNumber || 0), L.bestPill.x + 250, L.bestPill.y + 52, 44, view.beating ? PAL.gold : PAL.text, 'center');

  ctx.save();
  const punch = view.scorePunch ? Math.max(0, 1 - (now - view.scorePunch) / 250) : 0;
  const scoreScale = 1 + punch * 0.12;
  ctx.translate(L.lw / 2, L.score.y + L.score.h / 2);
  ctx.scale(scoreScale, scoreScale);
  text(ctx, formatNumber(view.shownScore || 0), 0, 0, Math.min(120, L.score.h * 0.85), PAL.text, 'center');
  ctx.restore();

  if (view.comboOn) {
    const comboScale = 1 + (view.comboPunch ? Math.max(0, 1 - (now - view.comboPunch) / 250) * 0.12 : 0);
    ctx.save();
    ctx.translate(L.combo.x + L.combo.w / 2, L.combo.y + L.combo.h / 2);
    ctx.scale(comboScale, comboScale);
    blitIcon(ctx, assets, 'flame', PAL.gold, -250, -24, 48, 48);
    text(ctx, tr(`COMBO x${view.combo}`, `КОМБО x${view.combo}`), -40, 2, 40, PAL.gold, 'center');
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < view.comboLeft ? PAL.gold : PAL.raised;
      roundRect(ctx, 120 + i * 40, -12, 26, 26, 6);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.save();
  if (view.shake > 0.5) ctx.translate((Math.random() - 0.5) * view.shake, (Math.random() - 0.5) * view.shake);
  drawBoard(ctx, assets, game, L, now);
  ctx.restore();

  drawBanners(ctx, view, L, now);
  drawTray(ctx, assets, game, L, now);
}

function drawBoard(ctx, assets, game, L, now) {
  const b = L.board;
  const view = game.view;
  panel(ctx, b.x, b.y, b.outer, b.outer, PAL.panel, null);
  const inset = Math.max(2, b.cell * 0.06);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const cx = b.cellsX + x * b.cell;
      const cy = b.cellsY + y * b.cell;
      ctx.fillStyle = (x + y) % 2 === 0 ? PAL.tileA : PAL.tileB;
      roundRect(ctx, cx + inset, cy + inset, b.cell - inset * 2, b.cell - inset * 2, 8);
      ctx.fill();
    }
  }
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const cell = game.cells[y * 8 + x];
      if (cell.id < 0) continue;
      drawCellCat(ctx, assets, cell, b, x, y, now);
    }
  }
  // Landing cells stay green, underneath the piece being dragged.
  const landing = new Set(view.ghost.map((g) => `${g.x},${g.y}`));
  ctx.fillStyle = 'rgba(61, 220, 110, 0.72)';
  for (const g of view.ghost) fillCell(ctx, b, g.x, g.y);
  // A line about to clear is drawn over the cats already on the board.
  const glowA = 0.42 + 0.2 * Math.sin(now / 200);
  ctx.fillStyle = `rgba(242, 193, 78, ${glowA})`;
  for (const g of view.glow) {
    if (landing.has(`${g.x},${g.y}`)) continue;
    fillCell(ctx, b, g.x, g.y);
  }

  ctx.beginPath();
  roundRect(ctx, b.x + 4, b.y + 4, b.outer - 8, b.outer - 8, 26);
  ctx.lineWidth = 8;
  ctx.strokeStyle = FRAME[view.frame] || PAL.border;
  ctx.globalAlpha = view.frame === 'red' && !view.over ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(now / 160)) : 1;
  ctx.stroke();
  ctx.globalAlpha = 1;

  for (const f of view.floaters) {
    const t = (now - f.born) / f.life;
    ctx.globalAlpha = 1 - t;
    text(ctx, f.text, f.x, f.y - t * 80, f.size, f.color, 'center');
  }
  ctx.globalAlpha = 1;
}

function drawCellCat(ctx, assets, cell, b, x, y, now) {
  const cx = b.cellsX + (x + 0.5) * b.cell;
  const cy = b.cellsY + (y + 0.5) * b.cell;
  let sx = 1;
  let sy = 1;
  if (cell.landAt) {
    const t = (now - cell.landAt) / 320;
    if (t < 1) {
      const k = easeOutBack(clamp01(t));
      sx = 1.25 + (1 - 1.25) * k;
      sy = 0.75 + (1 - 0.75) * k;
    }
  } else if (cell.hopAt) {
    const t = (now - cell.hopAt) / 350;
    if (t >= 0 && t < 1) sy = 1 + Math.sin(t * Math.PI) * 0.16;
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sx, sy);
  const variant = cell.sleep > 0.5 ? 'grey' : null;
  drawPart(ctx, assets, cell.skin, cell.part, 0, 0, b.cell + 2, cell.rot, 1, variant);
  ctx.restore();
}

function drawTray(ctx, assets, game, L, now) {
  const cell = L.board.cell;
  const drag = game.view.drag;
  L.tray.slots.forEach((slot, i) => {
    const piece = game.tray[i];
    if (piece && !piece.fits && drag?.index !== i) {
      ctx.strokeStyle = PAL.red;
      ctx.lineWidth = 6;
      roundRect(ctx, slot.x + 6, slot.y + 10, slot.w - 12, slot.h - 20, 24);
      ctx.stroke();
    }
    if (!piece || drag?.index === i) return;
    const home = { x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 };
    const rest = restScale(slot, piece, cell);
    let cx = home.x;
    let cy = home.y;
    let scale = rest;
    if (piece.fly) {
      const k = clamp01((now - piece.fly.start) / piece.fly.dur);
      const e = easeOutCubic(k);
      cx = piece.fly.x + (home.x - piece.fly.x) * e;
      cy = piece.fly.y + (home.y - piece.fly.y) * e;
      scale = 1 + (rest - 1) * e;
      if (k >= 1) piece.fly = null;
    } else {
      const t = now - piece.arrive;
      if (t < 0) return;
      const k = clamp01(t / 400);
      const e = easeOutCubic(k);
      cx = home.x + (1 - e) * 260;
      scale = rest * easeOutBack(k);
    }
    drawPiece(ctx, assets, piece, cx, cy, cell, scale, !piece.fits);
  });

  if (drag) {
    const piece = game.tray[drag.index];
    if (!piece) return;
    const center = dragCenter(L, piece, drag);
    drawPiece(ctx, assets, piece, center.x, center.y, cell, 1, false);
  }
}

function drawBanners(ctx, view, L, now) {
  const cx = L.board.x + L.board.outer / 2;
  const cy = L.board.y + L.board.outer / 2;
  for (const b of view.banners) {
    const t = (now - b.born) / b.life;
    const pop = t < 0.18 ? easeOutBack(t / 0.18) : 1;
    ctx.save();
    ctx.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
    ctx.translate(cx, cy + b.dy);
    ctx.scale(pop, pop);
    text(ctx, b.text, 0, 0, b.size, b.color, 'center');
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawAvatar(ctx, view, x, y, size) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  if (view.avatar) {
    ctx.drawImage(view.avatar, x, y, size, size);
  } else {
    ctx.fillStyle = PAL.raised;
    ctx.fillRect(x, y, size, size);
    text(ctx, (view.nickname || 'C').slice(0, 1).toUpperCase(), x + size / 2, y + size / 2 + 2, size * 0.42, PAL.text, 'center');
  }
  ctx.restore();
}

function drawProfileChip(ctx, view, rect, pressed) {
  const s = pressed ? 0.94 : 1;
  ctx.save();
  ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
  ctx.scale(s, s);
  panel(ctx, -rect.w / 2, -rect.h / 2, rect.w, rect.h, PAL.panel, PAL.border);
  drawAvatar(ctx, view, -rect.w / 2 + 16, -rect.h / 2 + 16, 80);
  const labelW = rect.w - 128;
  const size = fitSize(ctx, view.nickname || 'Cat', labelW, 32);
  text(ctx, view.nickname || 'Cat', -rect.w / 2 + 112, 2, size, PAL.text, 'left');
  ctx.restore();
}

function drawProfile(ctx, assets, game, L) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(0, 0, L.lw, L.lh);
  const sheet = L.profileSheet;
  panel(ctx, sheet.x, sheet.y, sheet.w, sheet.h, PAL.panel, PAL.border);
  text(ctx, tr('LEADERBOARD', 'РЕЙТИНГ'), sheet.x + sheet.w / 2, sheet.y + 70, 52, PAL.text, 'center');
  iconButton(ctx, assets, L.close, 'close', PAL.text, game.view.pressed === 'close');
  drawAvatar(ctx, game.view, sheet.x + 48, sheet.y + 140, 96);
  const field = L.nickField;
  roundRect(ctx, field.x, field.y, field.w, field.h, 16);
  ctx.fillStyle = PAL.raised;
  ctx.fill();

  const rows = game.view.board;
  const list = L.boardList;
  if (!rows) {
    text(ctx, '...', list.x + list.w / 2, list.y + 48, 32, PAL.muted, 'center');
    return;
  }
  if (!rows.length) {
    text(ctx, tr('No scores yet', 'Пока пусто'), list.x + list.w / 2, list.y + 48, 32, PAL.muted, 'center');
    return;
  }
  const rowH = list.h / L.boardRows;
  rows.slice(0, L.boardRows).forEach((row, i) => {
    const y = list.y + i * rowH + rowH / 2;
    const color = row.me ? PAL.gold : PAL.text;
    text(ctx, String(row.rank), list.x + 28, y, 28, color, 'left');
    const nameSize = fitSize(ctx, row.nickname, list.w - 280, 32);
    text(ctx, row.nickname, list.x + 90, y, nameSize, color, 'left');
    text(ctx, formatNumber(row.score), list.x + list.w - 12, y, 32, color, 'right');
  });
}

function drawSettings(ctx, assets, game, L) {
  const k = game.view.sheet;
  ctx.fillStyle = `rgba(0, 0, 0, ${0.6 * Math.max(k, 0.15)})`;
  ctx.fillRect(0, 0, L.lw, L.lh);
  const sheet = L.sheet;
  panel(ctx, sheet.x, sheet.y, sheet.w, sheet.h, PAL.panel, PAL.border);
  text(ctx, tr('SETTINGS', 'НАСТРОЙКИ'), sheet.x + sheet.w / 2, sheet.y + 70, 56, PAL.text, 'center');
  iconButton(ctx, assets, L.close, 'close', PAL.text, game.view.pressed === 'close');
  for (const r of L.rows) {
    const item = r.item;
    const icon = Math.min(72, r.row.h - 8);
    const mid = r.row.y + r.row.h / 2;
    blitIcon(ctx, assets, item.icon, PAL.muted, r.row.x, mid - icon / 2, icon, icon);
    const labelW = r.pill.x - (r.row.x + icon + 28) - 12;
    const size = fitSize(ctx, item.label, Math.max(80, labelW), Math.min(42, r.row.h * 0.42));
    text(ctx, item.label, r.row.x + icon + 20, mid, size, PAL.text, 'left');
    const on = item.kind === 'toggle' && item.on;
    const pill = { ...r.pill, label: item.kind === 'dev' ? item.pill : on ? tr('ON', 'ВКЛ') : tr('OFF', 'ВЫКЛ') };
    const fill = item.kind === 'dev' ? PAL.gold : on ? PAL.green : PAL.red;
    drawButton(ctx, pill, fill, textOn(fill), game.view.pressed === item.id ? 0.94 : 1);
  }
}

function drawResults(ctx, assets, game, L, now) {
  const res = game.view.results;
  const k = Math.min(1, (now - res.t0) / 350);
  ctx.fillStyle = `rgba(8, 6, 20, ${0.82 * easeOutCubic(k)})`;
  ctx.fillRect(0, 0, L.lw, L.lh);
  const panelRect = L.resultsPanel;
  const y = panelRect.y + (1 - easeOutCubic(k)) * 280;
  const stroke = res.newBest ? PAL.gold : PAL.border;
  panel(ctx, panelRect.x, y, panelRect.w, panelRect.h, PAL.panel, stroke);
  const title = res.newBest ? tr('NEW BEST!', 'НОВЫЙ РЕКОРД!') : tr('GAME OVER', 'ИГРА ОКОНЧЕНА');
  text(ctx, title, panelRect.x + panelRect.w / 2, y + 70, 56, res.newBest ? PAL.gold : PAL.text, 'center');

  const bob = 1 + Math.sin(now / 400) * 0.04;
  ctx.save();
  ctx.translate(panelRect.x + panelRect.w / 2, y + 210);
  ctx.scale(bob, 2 - bob);
  drawPart(ctx, assets, res.cat, 3, 0, 0, 150, 0, 1, null);
  ctx.restore();

  text(ctx, tr('SCORE', 'СЧЕТ'), panelRect.x + panelRect.w / 2, y + 330, 28, PAL.muted, 'center', 6);
  const scoreY = y + 430;
  res.cx = panelRect.x + panelRect.w / 2;
  res.cy = scoreY;
  text(ctx, formatNumber(res.shown), res.cx, scoreY, 120, PAL.text, 'center');
  blitIcon(ctx, assets, 'crown', PAL.gold, res.cx - 230, y + 500, 52, 52);
  text(ctx, tr('Best ', 'Рекорд ') + formatNumber(res.best), res.cx + 20, y + 526, 40, PAL.gold, 'center');
  const stats = tr(
    `Lines ${res.lines}   ·   Best combo x${res.maxCombo}`,
    `Линии ${res.lines}   ·   Комбо x${res.maxCombo}`,
  );
  text(ctx, stats, res.cx, y + 600, 28, PAL.muted, 'center');

  const shift = y - panelRect.y;
  if (L.resultButtons.revive) {
    const b = shifted(L.resultButtons.revive, shift);
    drawButton(ctx, b, PAL.gold, PAL.dark, game.view.pressed === 'revive' ? 0.94 : 1, assets);
  }
  const again = shifted(L.resultButtons.again, shift);
  drawButton(ctx, again, again.gold ? PAL.gold : PAL.raised, again.gold ? PAL.dark : PAL.text, game.view.pressed === 'again' ? 0.94 : 1);
  const home = shifted(L.resultButtons.home, shift);
  drawButton(ctx, home, PAL.raised, PAL.text, game.view.pressed === 'home' ? 0.94 : 1);
}

function shifted(rect, dy) {
  return { ...rect, y: rect.y + dy };
}

function restScale(slot, piece, cell) {
  const roomW = slot.w - 36;
  const roomH = slot.h - 36;
  const pw = piece.shape.width * cell;
  const ph = piece.shape.height * cell;
  return Math.min(0.62, roomW / pw, roomH / ph);
}

function drawPiece(ctx, assets, piece, cx, cy, cell, scale, dimmed) {
  const w = piece.shape.width * cell * scale;
  const h = piece.shape.height * cell * scale;
  for (const seg of piece.segments) {
    const x = cx - w / 2 + (seg.x + 0.5) * cell * scale;
    const y = cy - h / 2 + (seg.y + 0.5) * cell * scale;
    drawPart(ctx, assets, piece.skin, seg.part, x, y, cell * scale + 2, seg.rot, dimmed ? 0.55 : 1, dimmed ? 'dim' : null);
  }
}

function fillCell(ctx, b, x, y) {
  const pad = Math.max(1, b.cell * 0.04);
  roundRect(ctx, b.cellsX + x * b.cell + pad, b.cellsY + y * b.cell + pad, b.cell - pad * 2, b.cell - pad * 2, 8);
  ctx.fill();
}

function drawPart(ctx, assets, skin, part, x, y, size, rot, alpha, variant) {
  const key = `${skin}:${part}`;
  const img = variant === 'grey' ? assets.grey[key] : variant === 'dim' ? assets.dim[key] : assets.images[key];
  if (!img) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((-rot * Math.PI) / 180);
  ctx.globalAlpha *= alpha;
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function longCat(ctx, assets, skin, left, y, bodies, cell, now, alpha) {
  const parts = [2];
  for (let i = 0; i < bodies; i++) parts.push(1);
  parts.push(0);
  for (let i = 0; i < parts.length; i++) {
    const bob = Math.sin(now / 280 + i * 0.7) * 8;
    drawPart(ctx, assets, skin, parts[i], left + (i + 0.5) * cell, y + bob, cell, 270, alpha, null);
  }
}

function blitIcon(ctx, assets, name, color, x, y, w, h) {
  const icon = assets.icon(name, color);
  if (!icon) return;
  if (assets.smoothIcons) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }
  ctx.drawImage(icon, x, y, w, h);
  if (assets.smoothIcons) ctx.imageSmoothingEnabled = false;
}

function iconButton(ctx, assets, rect, name, color, pressed, rot = 0) {
  const s = pressed ? 0.94 : 1;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  panel(ctx, -rect.w / 2, -rect.h / 2, rect.w, rect.h, PAL.panel, PAL.border);
  ctx.rotate(rot);
  blitIcon(ctx, assets, name, color, -36, -36, 72, 72);
  ctx.restore();
}

function drawButton(ctx, rect, fill, labelColor, scale, assets) {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  roundRect(ctx, -rect.w / 2, -rect.h / 2, rect.w, rect.h, 32);
  ctx.fillStyle = fill;
  ctx.fill();
  const icon = rect.icon && assets?.icon(rect.icon, labelColor);
  const iconSize = icon ? Math.min(56, rect.h * 0.42) : 0;
  const gap = icon ? 18 : 0;
  const size = fitSize(ctx, rect.label, rect.w - 64 - iconSize - gap, rect.sub ? 56 : rect.h > 130 ? 64 : 48);
  ctx.font = `${size}px Pixellari, monospace`;
  const textWidth = ctx.measureText(rect.label).width;
  let labelX = 0;
  if (icon) {
    const left = -(iconSize + gap + textWidth) / 2;
    blitIcon(ctx, assets, rect.icon, labelColor, left, -iconSize / 2, iconSize, iconSize);
    labelX = left + iconSize + gap + textWidth / 2;
  }
  text(ctx, rect.label, labelX, rect.sub ? -28 : 2, size, labelColor, 'center');
  if (rect.sub) {
    ctx.globalAlpha *= 0.72;
    const subSize = fitSize(ctx, rect.sub, rect.w - 80, 28);
    text(ctx, rect.sub, 0, 32, subSize, labelColor, 'center');
  }
  ctx.restore();
}

function panel(ctx, x, y, w, h, fill, stroke) {
  roundRect(ctx, x, y, w, h, 32);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 6;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function text(ctx, value, x, y, size, color, align, tracking = 0) {
  ctx.fillStyle = color;
  ctx.font = `${size}px Pixellari, monospace`;
  ctx.textAlign = tracking ? 'left' : align;
  ctx.textBaseline = 'middle';
  if (!tracking) {
    ctx.fillText(value, x, y);
    return;
  }
  const chars = [...value];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, y);
    cx += widths[i] + tracking;
  }
}

function fitSize(ctx, value, maxW, size) {
  ctx.font = `${size}px Pixellari, monospace`;
  while (size > 28 && ctx.measureText(value).width > maxW) {
    size -= 4;
    ctx.font = `${size}px Pixellari, monospace`;
  }
  return size;
}

function textOn(fill) {
  const rgb = fill.replace('#', '');
  const r = parseInt(rgb.slice(0, 2), 16);
  const g = parseInt(rgb.slice(2, 4), 16);
  const b = parseInt(rgb.slice(4, 6), 16);
  const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
  return lum < 0.35 ? PAL.text : PAL.dark;
}
