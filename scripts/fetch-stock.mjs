// Finds stock photos by exact style code in public shop catalogues. Resumable: re-run to fill gaps.
// Photos belong to the shops and brands. They go to data/stock (never in git) with the page they came from.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const SHOPS = ['stadiumgoods.com', 'crepdogcrew.com', 'www.mainstreet.co.in', 'www.dawntown.co.in', 'shopnicekicks.com', 'www.superkicks.in',
  'feature.com', 'www.lapstoneandhammer.com', 'www.limitededt.com', 'limitededt.in', 'renarts.com', 'www.xhibition.co', 'www.solefly.com', 'kith.com'];
const WANT = 2, KEEP = 4, OUT = 'data/stock.json';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const found = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const resting = new Map();
mkdirSync('data/stock', { recursive: true });

const tally = { busy: 0, asked: 0 };
async function get(url, shop, again = true) {
  await pause(1600); tally.asked++;
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (r.status === 429) {
    const wait = Math.min(120, Number(r.headers.get('retry-after')) || 60);
    tally.busy++; resting.set(shop, Date.now() + wait * 1000);
    if (again) { await pause(wait * 1000); return get(url, shop, false); }
    throw new Error('busy');
  }
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
// Shops index codes they do not always print. A code search hit counts when the code is on the page,
// or when the shoe's own name is in the title too (marked by: 'name' for a visual check).
function matches(s, code, hit, p) {
  if (squash(JSON.stringify([hit, p.title, p.handle, p.tags, p.description, p.variants?.map((v) => v.sku)])).includes(squash(code))) return 'code';
  const title = squash(p.title), words = (t) => (t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^A-Za-z0-9]+/);
  const number = words(s.model).filter((w) => /^\d+$/.test(w)).every((w) => title.includes(w));
  const named = [...words(s.nickname), ...words(s.collab)].filter((w) => w.length > 3 && !/^(retro|grey|black|white|green)$/i.test(w));
  const model = words(s.model).filter((w) => w.length > 3 && !/^(retro|jordan)$/i.test(w));
  return number && (named.length ? named : model).some((w) => title.includes(squash(w))) ? 'name' : null;
}
async function look(shop, code, s) {
  const j = await get(`https://${shop}/search/suggest.json?q=${encodeURIComponent(code)}&resources[type]=product&resources[limit]=4`, shop);
  for (const hit of j.resources?.results?.products ?? []) {
    const path = hit.url.split('?')[0];
    const p = await get(`https://${shop}${path}.js`, shop);
    const by = matches(s, code, hit, p);
    if (!by) continue;
    const images = [...new Set((p.images ?? []).map((i) => (i.startsWith('//') ? `https:${i}` : i)))];
    if (images.length) return { page: `https://${shop}${path}`, title: p.title, by, images };
  }
  return null;
}
const shoes = new DatabaseSync('data/kickfolio.db', { readOnly: true }).prepare("SELECT slug, sku, brand, model, nickname, (SELECT group_concat(name, ' ') FROM collaborators c WHERE c.shoe_id = shoes.id) AS collab FROM shoes").all();
for (let pass = 1; pass <= 2; pass++) for (const s of process.env.ONLY ? shoes.filter((x) => process.env.ONLY.split(',').includes(x.sku)) : shoes) {
  if (found[s.slug]?.files?.length >= WANT) continue;
  const codes = s.sku ? s.sku.split(' / ') : [`${s.model} ${s.nickname}`];
  let best = null;
  search: for (const code of codes) for (const shop of SHOPS) {
    if ((resting.get(shop) ?? 0) > Date.now()) continue; // busy shops get another chance on the second pass
    try {
      const hit = await look(shop, code, s);
      if (hit && (!best || hit.images.length > best.images.length)) best = hit;
      if (best?.images.length >= WANT) break search;
    } catch (e) { if (process.env.LOUD) console.log('   ', shop, code, e.message); }
  }
  if (!best) { console.log('none ', s.slug, s.sku); continue; }
  const files = [];
  for (const [i, url] of best.images.slice(0, KEEP).entries()) {
    try {
      const u = new URL(url); u.searchParams.set('width', '1400');
      const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
      const type = r.headers.get('content-type') ?? '';
      if (!r.ok || !type.startsWith('image/')) continue;
      const file = `${s.slug}-${i + 1}.${type.split('/')[1].split(';')[0].replace('jpeg', 'jpg')}`;
      writeFileSync(`data/stock/${file}`, Buffer.from(await r.arrayBuffer())); files.push(file);
    } catch {}
  }
  found[s.slug] = { sku: s.sku, page: best.page, title: best.title, by: best.by, files };
  writeFileSync(OUT, JSON.stringify(found, null, 1) + '\n');
  console.log(files.length, best.by, s.slug, '<-', best.title);
}
console.log(JSON.stringify(tally));
console.log('done', Object.values(found).filter((f) => f.files.length >= WANT).length, 'of', shoes.length);
