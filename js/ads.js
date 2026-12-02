// Rewarded continue. The block id is the Reward block in the AdsGram dashboard (Show code).

export const BLOCK_ID = '63253';

const SCRIPT = 'https://sad.adsgram.ai/js/sad.min.js';

function localHost() {
  return location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.hostname === '::1';
}

function loadScript() {
  if (window.Adsgram) return Promise.resolve();
  return new Promise((resolve) => {
    const existing = document.querySelector(`script[src="${SCRIPT}"]`);
    const done = () => resolve();
    const timer = setTimeout(done, 8000);
    const finish = () => {
      clearTimeout(timer);
      done();
    };
    if (existing) {
      existing.addEventListener('load', finish, { once: true });
      existing.addEventListener('error', finish, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = finish;
    script.onerror = finish;
    document.head.appendChild(script);
  });
}

let controller = null;

function controllerReady() {
  if (controller || !window.Adsgram || !BLOCK_ID) return controller;
  controller = window.Adsgram.init({ blockId: BLOCK_ID, debug: localHost() });
  return controller;
}

export function prepareAds() {
  if (!BLOCK_ID) return Promise.resolve(null);
  return loadScript().then(() => controllerReady());
}

export function showRewarded() {
  if (!BLOCK_ID) return Promise.resolve(!window.Telegram?.WebApp?.initData);
  return prepareAds().then((ad) => {
    if (!ad) return false;
    return ad.show().then(() => true).catch(() => false);
  });
}
