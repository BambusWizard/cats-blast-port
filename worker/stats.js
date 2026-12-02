// Paste this into the cats-blast Worker (Edit code) and deploy.
// Bindings: STATS (KV), BOT_TOKEN (secret), SUMMARY_SECRET (secret), DEV_ID (secret).

function cors() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
  };
}

function dayStamp(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

async function hmac(keyBytes, message) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
}

function hex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function player(initData, botToken) {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash || !botToken) return null;
  params.delete('hash');
  const dataCheck = [...params.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secret = await hmac(new TextEncoder().encode('WebAppData'), botToken);
  const signature = hex(await hmac(secret, dataCheck));
  if (signature !== hash) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null;
  let user;
  try {
    user = JSON.parse(params.get('user') || 'null');
  } catch {
    return null;
  }
  if (!user?.id) return null;
  return user;
}

async function bump(kv, key) {
  const next = (Number(await kv.get(key)) || 0) + 1;
  await kv.put(key, String(next));
  return next;
}

async function launch(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400, headers: cors() });
  }
  const user = await player(body?.initData, env.BOT_TOKEN);
  if (!user) return new Response(null, { status: 401, headers: cors() });

  const today = dayStamp();
  const id = String(user.id);
  if (!(await env.STATS.get(`u:${id}`))) {
    await env.STATS.put(`u:${id}`, today);
    await bump(env.STATS, 'players');
  }
  if (!(await env.STATS.get(`d:${today}:${id}`))) {
    await env.STATS.put(`d:${today}:${id}`, '1', { expirationTtl: 60 * 60 * 72 });
    await bump(env.STATS, `players:${today}`);
  }
  await bump(env.STATS, 'launches');
  await bump(env.STATS, `launches:${today}`);
  return new Response(null, { status: 204, headers: cors() });
}

function cleanNick(name) {
  const text = String(name || '')
    .replace(/[^\p{L}\p{N} _.-]/gu, '')
    .trim()
    .slice(0, 16);
  return text || 'Cat';
}

function showBoard(board, me) {
  return {
    top: board.slice(0, 20).map((row, index) => ({
      rank: index + 1,
      nickname: row.nickname,
      score: row.score,
      me: row.id === me,
    })),
  };
}

async function readBoard(kv) {
  try {
    const parsed = JSON.parse((await kv.get('board')) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function score(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400, headers: cors() });
  }
  const user = await player(body?.initData, env.BOT_TOKEN);
  if (!user) return new Response(null, { status: 401, headers: cors() });
  const value = Math.floor(Number(body?.score) || 0);
  if (value < 0 || value > 1000000000) return new Response(null, { status: 400, headers: cors() });

  const id = String(user.id);
  const nickname = cleanNick(body?.nickname);
  const prev = Number(await env.STATS.get(`best:${id}`)) || 0;
  const best = Math.max(prev, value);
  if (best !== prev) await env.STATS.put(`best:${id}`, String(best));
  await env.STATS.put(`nick:${id}`, nickname);

  const board = await readBoard(env.STATS);
  const row = { id, nickname, score: best };
  const index = board.findIndex((entry) => entry.id === id);
  if (index >= 0) board[index] = row;
  else board.push(row);
  board.sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname));
  const top = board.slice(0, 50);
  await env.STATS.put('board', JSON.stringify(top));
  return Response.json(showBoard(top, id), { headers: cors() });
}

async function board(request, env) {
  const top = await readBoard(env.STATS);
  let me = '';
  if (request.method === 'POST') {
    try {
      const body = await request.json();
      const user = await player(body?.initData, env.BOT_TOKEN);
      if (user) me = String(user.id);
    } catch {
      /* a public listing */
    }
  }
  return Response.json(showBoard(top, me), { headers: cors() });
}

function sameId(a, b) {
  const left = String(a ?? '');
  const right = String(b ?? '');
  const len = Math.max(left.length, right.length);
  let diff = left.length ^ right.length;
  for (let i = 0; i < len; i++) diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  return diff === 0 && left.length > 0;
}

async function dev(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400, headers: cors() });
  }
  const user = await player(body?.initData, env.BOT_TOKEN);
  if (!user || !sameId(user.id, env.DEV_ID)) return new Response(null, { status: 403, headers: cors() });
  return Response.json({ dev: true }, { headers: cors() });
}

async function summary(request, env) {
  const url = new URL(request.url);
  if (!env.SUMMARY_SECRET || url.searchParams.get('key') !== env.SUMMARY_SECRET) {
    return new Response('unauthorized', { status: 401 });
  }
  const today = dayStamp();
  const [players, launches, todayPlayers, todayLaunches] = await Promise.all([
    env.STATS.get('players'),
    env.STATS.get('launches'),
    env.STATS.get(`players:${today}`),
    env.STATS.get(`launches:${today}`),
  ]);
  return Response.json({
    players: Number(players) || 0,
    launches: Number(launches) || 0,
    today: {
      date: today,
      players: Number(todayPlayers) || 0,
      launches: Number(todayLaunches) || 0,
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors() });
    if (url.pathname === '/') return new Response('cats-blast is up', { headers: { 'content-type': 'text/plain;charset=UTF-8' } });
    if (url.pathname === '/launch' && request.method === 'POST') return launch(request, env);
    if (url.pathname === '/score' && request.method === 'POST') return score(request, env);
    if (url.pathname === '/board') return board(request, env);
    if (url.pathname === '/dev' && request.method === 'POST') return dev(request, env);
    if (url.pathname === '/summary') return summary(request, env);
    return new Response('not found', { status: 404 });
  },
};
