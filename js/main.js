import { createGame } from './game.js';
import { loadAssets } from './assets.js';
import { createAudio } from './audio.js';
import { loadSave } from './save.js';
import { detectRussian, setRussian } from './i18n.js';
import { computeLayout, draw, drawLoading, fitCanvas, metrics, pointerPos } from './render.js';

const canvas = document.getElementById('game');
const save = loadSave();
setRussian(detectRussian());

const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
tg?.disableVerticalSwipes?.();
tg?.setHeaderColor?.('#15142b');
tg?.setBackgroundColor?.('#15142b');

let game = null;
let audio = null;
let assets = null;
let bootError = null;
let last = performance.now();
let hapticAt = 0;

function haptic(kind) {
  if (!save.vibration) return;
  const now = performance.now();
  const gap = kind === 'heavy' ? 120 : kind === 'medium' ? 80 : 60;
  if (now < hapticAt) return;
  hapticAt = now + gap;
  const fb = tg?.HapticFeedback;
  if (fb?.impactOccurred) fb.impactOccurred(kind);
  else if (navigator.vibrate) navigator.vibrate(kind === 'heavy' ? 40 : 20);
}

function frame(now) {
  const m = metrics();
  const ctx = fitCanvas(canvas, m);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (bootError) {
    drawLoading(ctx, m);
    ctx.fillStyle = '#e5484d';
    ctx.font = '28px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(bootError, m.lw / 2, m.lh / 2 + 140);
  } else if (!game || !assets) {
    drawLoading(ctx, m);
  } else {
    try {
      game.tick(now, dt);
      if (game.view.mode === 'play' && game.run && !game.over) tg?.enableClosingConfirmation?.();
      else tg?.disableClosingConfirmation?.();
      const layout = computeLayout(game, m);
      draw(ctx, assets, game, layout, now);
    } catch (error) {
      console.error(error);
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function withLayout(e, fn) {
  if (!game) return;
  const m = metrics();
  const layout = computeLayout(game, m);
  fn(layout, pointerPos(e, m));
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio?.unlock();
  withLayout(e, (layout, p) => game.onDown(layout, p, e.pointerId));
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!game?.view.drag) return;
  withLayout(e, (layout, p) => game.onMove(layout, p, e.pointerId));
});
canvas.addEventListener('pointerup', (e) => {
  withLayout(e, (layout, p) => game.onUp(layout, p, e.pointerId));
});
canvas.addEventListener('pointercancel', (e) => {
  withLayout(e, (layout, p) => game.onUp(layout, p, e.pointerId));
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('visibilitychange', () => {
  if (document.hidden) game?.flush();
});
window.addEventListener('pagehide', () => game?.flush());

const fontReady = document.fonts?.load
  ? Promise.race([
      document.fonts.load('16px Pixellari').catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ])
  : Promise.resolve();
try {
  audio = createAudio(save);
} catch {
  audio = { play() {}, unlock() {}, setMusic() {}, warm() {} };
}
Promise.all([loadAssets(), fontReady])
  .then(([loaded]) => {
    assets = loaded;
    game = createGame(save, audio, haptic);
    audio.warm();
  })
  .catch((error) => {
    bootError = error?.message || String(error);
    console.error(error);
  });
