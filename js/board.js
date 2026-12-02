// Scores only. The Telegram photo stays in the page and is never sent.

const ROOT = 'https://cats-blast-stats.pages.dev';

export function cleanNickname(name) {
  const text = String(name || '')
    .replace(/[^\p{L}\p{N} _.-]/gu, '')
    .trim()
    .slice(0, 16);
  return text || 'Cat';
}

async function post(path, body) {
  const res = await fetch(`${ROOT}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) return null;
  return res.json();
}

export function submitScore(initData, nickname, score) {
  if (!initData || score <= 0) return Promise.resolve(null);
  return post('/score', { initData, nickname: cleanNickname(nickname), score }).catch(() => null);
}

export function fetchBoard(initData) {
  return post('/board', { initData: initData || '' }).catch(() => null);
}

export function claimDev(initData) {
  if (!initData) return Promise.resolve(false);
  return post('/dev', { initData }).then((data) => data?.dev === true).catch(() => false);
}
