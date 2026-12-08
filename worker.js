// Maty Ross – kniha obrazů. Statické soubory + malé API pro stavy a ceny obrazů.
const OK_ST = new Set(['prodano', 'nedostupne', 'kopie', 'skryto']);
const J = (o, st = 200) => new Response(typeof o === 'string' ? o : JSON.stringify(o), {
  status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function same(a, b) {
  const e = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', e.encode(a)), crypto.subtle.digest('SHA-256', e.encode(b))]);
  const p = new Uint8Array(x), q = new Uint8Array(y); let d = 0;
  for (let i = 0; i < p.length; i++) d |= p[i] ^ q[i];
  return d === 0;
}
async function authed(req, env) {
  const h = req.headers.get('authorization') || '';
  const pw = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!env.ADMIN_HESLO || !pw) return false;
  const ok = await same(pw, env.ADMIN_HESLO);
  if (!ok) await new Promise(r => setTimeout(r, 800));
  return ok;
}
function clean(d) {
  const out = { s: {}, c: {}, r: {} };
  const dg = x => String(x ?? '').replace(/[^0-9]/g, '').slice(0, 10);
  if (d && typeof d.s === 'object') for (const [k, v] of Object.entries(d.s))
    if (/^\d{1,3}$/.test(k) && OK_ST.has(v)) out.s[k] = v;
  if (d && typeof d.c === 'object') for (const [k, v] of Object.entries(d.c)) {
    if (!/^\d{1,3}$/.test(k) || !v || typeof v !== 'object') continue;
    const o = {}; if (dg(v.k)) o.k = dg(v.k); if (dg(v.e)) o.e = dg(v.e);
    if (o.k || o.e) out.c[k] = o;
  }
  if (d && typeof d.r === 'object') for (const [k, v] of Object.entries(d.r)) {
    const c = String(v ?? '').replace(/[^0-9 ×x,.cm]/g, '').replace(/\s+/g, ' ').slice(0, 30).trim();
    if (/^\d{1,3}$/.test(k) && c) out.r[k] = c;
  }
  return out;
}

// Denní kurz EUR z ČNB, uložený v KV na 6 hodin
async function kurz(env) {
  try {
    const old = env.STAV ? JSON.parse((await env.STAV.get('kurz')) || 'null') : null;
    if (old && Date.now() - old.t < 6 * 3600e3) return old.r;
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 3000);
    const r = await fetch('https://api.cnb.cz/cnbapi/exrates/daily?lang=EN', { signal: ac.signal }); clearTimeout(tm);
    const j = await r.json();
    const e = (j.rates || []).find(x => x.currencyCode === 'EUR');
    const rate = e && +e.rate / (+e.amount || 1);
    if (rate > 10 && rate < 60) { if (env.STAV) await env.STAV.put('kurz', JSON.stringify({ r: rate, t: Date.now() })); return rate; }
    return old ? old.r : null;
  } catch { return null; }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/api/stav') {
      if (req.method === 'GET') {
        let v = env.STAV ? await env.STAV.get('stav') : null;
        if (!v) v = await (await env.ASSETS.fetch(new URL('/stav.json', u))).text();
        let d; try { d = JSON.parse(v); } catch { d = {}; }
        const k = await kurz(env);
        if (k) d.kurz = k;
        return J(d);
      }
      if (req.method === 'PUT') {
        if (!env.STAV || !env.ADMIN_HESLO) return J({ chyba: 'sprava neni zapnuta' }, 503);
        if (!(await authed(req, env))) return J({ chyba: 'heslo' }, 401);
        const t = await req.text();
        if (t.length > 50000) return J({ chyba: 'moc velke' }, 413);
        let d; try { d = JSON.parse(t); } catch { return J({ chyba: 'json' }, 400); }
        await env.STAV.put('stav', JSON.stringify(clean(d)));
        return J({ ok: true });
      }
      return J({ chyba: 'metoda' }, 405);
    }
    if (u.pathname === '/api/login') {
      if (req.method !== 'POST') return J({ chyba: 'metoda' }, 405);
      if (!env.STAV || !env.ADMIN_HESLO) return J({ chyba: 'sprava neni zapnuta' }, 503);
      return (await authed(req, env)) ? J({ ok: true }) : J({ chyba: 'heslo' }, 401);
    }
    const o = u.searchParams.get('o');
    if (req.method === 'GET' && /^\d{1,3}$/.test(o || '') && (u.pathname === '/' || u.pathname === '/index.html')) {
      const res = await env.ASSETS.fetch(new Request(new URL('/', u), req));
      let m = null;
      try { m = (await (await env.ASSETS.fetch(new URL('/sdilet/meta.json', u))).json())[o]; } catch {}
      if (!m || !res.ok) return res;
      const en = u.searchParams.get('lang') === 'en';
      const t = (en ? m.en : m.t) + ' – Maty Ross';
      const d = (m.d ? m.d + ' · ' : '') + (en ? m.se : m.sc);
      const img = new URL('/sdilet/' + o + '.jpg', u).href;
      const set = (sel, v) => ({ element(e) { e.setAttribute('content', v); } });
      return new HTMLRewriter()
        .on('meta[property="og:title"]', set(0, t))
        .on('meta[property="og:description"]', set(0, d))
        .on('meta[name="description"]', set(0, d))
        .on('meta[property="og:image"]', set(0, img))
        .on('meta[property="og:url"]', set(0, u.href))
        .on('title', { element(e) { e.setInnerContent(t); } })
        .transform(res);
    }
    return env.ASSETS.fetch(req);
  }
};
