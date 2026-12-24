// The one thing the card's site does besides handing out files: it knows whom a card is for.
const say = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const no = (status, error) => say({ error }, status);

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url), card = pathname.match(/^\/to\/(\d{6})\.txt$/);
    const often = async (what) => !(await env.LIMIT.limit({ key: `${what} ${request.headers.get('cf-connecting-ip')}` })).success;
    if (card && request.method === 'GET') {
      if (await often('to')) return new Response(null, { status: 429 }); // or one could walk through all the numbers and read the names
      const name = await env.NAMES.get(card[1]);
      return new Response(name, { status: name ? 200 : 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
    }
    if (/^\/names(\/|$)/.test(pathname)) return await often('names') ? no(429, 'Too many requests, wait a minute.') : names(request, env, pathname, origin);
    return new Response('Not found', { status: 404 });
  },
};

// Whom the cards are for: names.md says how an assistant asks for links. A name is kept under a number that is drawn by lot.
const hash = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).join();
const tidy = (name) => {
  const s = typeof name === 'string' ? name.replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim() : '';
  return s && s.length <= 60 && !s.includes('\ufffd') ? s : null; // the page shows no more than 60; \ufffd: a letter that was not sent as UTF-8
};
async function names(request, env, pathname, origin) {
  if (!env.NAMES_KEY || await hash(request.headers.get('authorization') || '') !== await hash(`Bearer ${env.NAMES_KEY}`)) return no(401, 'The key is missing or wrong: Authorization: Bearer <key>');
  const { method } = request, code = pathname.match(/^\/names\/(\d{6})$/)?.[1];
  const shown = (code, name) => ({ name, link: `${origin}/?to=${code}` });
  const keep = (code, name, made) => env.NAMES.put(code, name, { metadata: { name, made } });
  let body;
  if (method === 'POST' || method === 'PUT') try { body = await request.json(); } catch { return no(400, 'The body is not JSON.'); }

  if (pathname === '/names' && method === 'GET') {
    const all = [];
    for (let cursor; ;) {
      const page = await env.NAMES.list({ cursor });
      all.push(...page.keys);
      if (page.list_complete) break;
      cursor = page.cursor;
    }
    return say({ cards: all.sort((a, b) => a.metadata.made - b.metadata.made).map((k) => shown(k.name, k.metadata.name)) });
  }
  if (pathname === '/names' && method === 'POST') {
    const list = Array.isArray(body?.names) ? body.names : [], clean = list.map(tidy);
    if (!list.length || list.length > 100) return no(400, 'Send {"names": ["..."]} with 1 to 100 names.');
    if (clean.includes(null)) return no(400, `Not a name of 1 to 60 characters: ${JSON.stringify(list[clean.indexOf(null)])}. No links were made.`);
    const cards = [], made = Date.now();
    for (const name of clean) {
      let code;
      do code = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000); while (cards.some((c) => c.link.endsWith(code)) || await env.NAMES.get(code));
      await keep(code, name, made + cards.length);
      cards.push(shown(code, name));
    }
    return say({ cards }, 201);
  }
  if (code && (method === 'PUT' || method === 'DELETE')) {
    const { value, metadata } = await env.NAMES.getWithMetadata(code);
    if (!value) return no(404, 'There is no card with this number.');
    if (method === 'DELETE') { await env.NAMES.delete(code); return say({ removed: shown(code, value) }); }
    const name = tidy(body?.name);
    if (!name) return no(400, 'Send {"name": "..."} of 1 to 60 characters.');
    await keep(code, name, metadata.made);
    return say(shown(code, name));
  }
  return no(404, 'GET or POST /names, PUT or DELETE /names/<number>');
}
