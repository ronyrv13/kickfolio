// Finds a shoe by exact style code in public shop catalogues, for the admin's "Look up" button.
const SHOPS = ['stadiumgoods.com', 'crepdogcrew.com', 'www.mainstreet.co.in', 'www.superkicks.in', 'shopnicekicks.com'];
const ask = async (url) => {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
export const codeOk = (code) => /^[A-Za-z0-9][A-Za-z0-9 .\-]{3,24}$/.test(code);
export async function lookup(code) {
  for (const shop of SHOPS) {
    try {
      const j = await ask(`https://${shop}/search/suggest.json?q=${encodeURIComponent(code)}&resources[type]=product&resources[limit]=1`);
      const hit = j.resources?.results?.products?.[0];
      if (!hit) continue;
      const path = new URL(hit.url, `https://${shop}`).pathname;
      const p = await ask(`https://${shop}${path}.js`);
      const images = (p.images ?? []).map((i) => new URL(i, `https://${shop}`)).filter((u) => u.hostname === shop || u.hostname === 'cdn.shopify.com').map((u) => u.href).slice(0, 4);
      return { title: String(p.title), page: `https://${shop}${path}`, images };
    } catch (e) { console.error('shop lookup:', e.message); /* try the next shop */ }
  }
  return null;
}
export async function download(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !(u.hostname === 'cdn.shopify.com' || SHOPS.includes(u.hostname))) throw new Error('not an allowed photo address');
  u.searchParams.set('width', '1400');
  const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
  if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('image/')) throw new Error('no photo');
  return Buffer.from(await r.arrayBuffer());
}
