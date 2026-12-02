// Players call this pages.dev host. It reaches the Worker, whose workers.dev name their VPN drops.

const ORIGIN = 'https://cats-blast.bambuswizard.workers.dev';

export default {
  async fetch(request) {
    const incoming = new URL(request.url);
    const headers = new Headers();
    const type = request.headers.get('content-type');
    if (type) headers.set('content-type', type);
    const init = { method: request.method, headers, redirect: 'manual' };
    if (request.method !== 'GET' && request.method !== 'HEAD') init.body = await request.arrayBuffer();
    const response = await fetch(ORIGIN + incoming.pathname + incoming.search, init);
    const out = new Headers(response.headers);
    out.set('access-control-allow-origin', '*');
    out.set('access-control-allow-headers', 'content-type');
    out.set('access-control-allow-methods', 'GET, POST, OPTIONS');
    return new Response(response.body, { status: response.status, headers: out });
  },
};
