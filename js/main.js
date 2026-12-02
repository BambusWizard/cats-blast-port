import { createGame } from './game.js';
import { loadAssets } from './assets.js';
import { createAudio } from './audio.js';
import { loadSave, persist } from './save.js';
import { detectRussian, setRussian } from './i18n.js';
import { computeLayout, draw, drawLoading, fitCanvas, metrics, pointerPos } from './render.js';
import { claimDev, cleanNickname, fetchBoard, submitScore } from './board.js';
import { prepareAds, showRewarded } from './ads.js';

const canvas = document.getElementById('game');
const nickInput = document.getElementById('nick');
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
tg?.disableVerticalSwipes?.();
tg?.setHeaderColor?.('#15142b');
tg?.setBackgroundColor?.('#15142b');
const save = loadSave();
setRussian(detectRussian());
const tgUser = tg?.initDataUnsafe?.user || null;

function nickname() {
  return cleanNickname(save.nickname || tgUser?.first_name || tgUser?.username || 'Cat');
}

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
      placeNick(layout, m);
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
nickInput.addEventListener('change', commitNick);
nickInput.addEventListener('blur', commitNick);
nickInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') nickInput.blur();
});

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
function placeNick(layout, m) {
  const field = layout.nickField;
  const open = game?.view.overlay === 'profile' && field;
  if (!open) {
    nickInput.style.display = 'none';
    return;
  }
  nickInput.style.display = 'block';
  nickInput.style.left = `${m.ox + field.x * m.scale}px`;
  nickInput.style.top = `${m.oy + field.y * m.scale}px`;
  nickInput.style.width = `${field.w * m.scale}px`;
  nickInput.style.height = `${field.h * m.scale}px`;
  nickInput.style.fontSize = `${32 * m.scale}px`;
  if (document.activeElement !== nickInput && nickInput.value !== game.view.nickname) nickInput.value = game.view.nickname;
}

function commitNick() {
  const next = cleanNickname(nickInput.value);
  save.nickname = next;
  persist(save);
  if (game) game.view.nickname = next;
  nickInput.value = next;
  submitScore(tg?.initData, next, save.best || 0).then((data) => {
    if (data?.top && game) game.view.board = data.top;
  });
}

function reportLaunch() {
  const initData = tg?.initData;
  if (!initData) return;
  fetch('https://cats-blast-stats.pages.dev/launch', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ initData }),
    keepalive: true,
  }).catch(() => {});
}

Promise.all([loadAssets(), fontReady])
  .then(([loaded]) => {
    assets = loaded;
    const localDev = location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.hostname === '::1';
    game = createGame(save, audio, haptic, {
      dev: localDev,
      nickname: nickname(),
      onProfile() {
        fetchBoard(tg?.initData).then((data) => {
          if (data?.top && game?.view.overlay === 'profile') game.view.board = data.top;
        });
      },
      onScore(score) {
        submitScore(tg?.initData, game.view.nickname, score).then((data) => {
          if (data?.top) game.view.board = data.top;
        });
      },
      showRewarded,
    });
    claimDev(tg?.initData).then((dev) => {
      if (game && dev) game.view.dev = true;
    });
    const photo = tgUser?.photo_url;
    if (photo) {
      const img = new Image();
      img.onload = () => {
        game.view.avatar = img;
      };
      img.src = photo;
    }
    audio.warm();
    prepareAds();
    reportLaunch();
  })
  .catch((error) => {
    bootError = error?.message || String(error);
    console.error(error);
  });
