// Second photo source: sneaker news sites with an open article search. Finds the article by exact style code.
// Writes data/stock-news.json, so it can run beside fetch-stock.mjs. Resumable.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';

const SITES = ['sneakernews.com', 'justfreshkicks.com', 'www.sneakerfiles.com', 'housakicks.com'];
const WANT = 2, KEEP = 4, OUT = 'data/stock-news.json';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const squash = (s) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const read = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {});
const found = read(OUT), shops = read('data/stock.json');
mkdirSync('data/stock', { recursive: true });

async function search(site, code) {
  await pause(900);
  const r = await fetch(`https://${site}/wp-json/wp/v2/posts?search=${encodeURIComponent(code)}&per_page=5&_fields=link,title,content`, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${site} ${r.status}`);
  return r.json();
}
function pictures(post, code, s) {
  const html = post.content?.rendered ?? '';
  if (!squash(html).includes(squash(code))) return [];
  const urls = [...html.matchAll(/https?:\/\/[^\s"'<>\\)]+?\.(?:jpe?g|png|webp)/gi)].map((m) => m[0])
    .filter((u) => /uploads/.test(u) && !/logo|banner|avatar|icon/i.test(u)).map((u) => u.replace(/-\d+x\d+(?=\.\w+$)/, ''));
  const all = [...new Set(urls)], named = all.filter((u) => squash(u).includes(squash(code)));
  if (named.length >= WANT) return named;
  // Side links also carry codes, so other pictures count only when the headline itself names this shoe.
  const title = squash(post.title.rendered), words = (s.nickname ?? '').split(/[^A-Za-z0-9]+/).filter((w) => w.length > 2 && !/^\d+$/.test(w));
  return words.length && words.every((w) => title.includes(squash(w))) && !/release dates|best|top|preview/i.test(post.title.rendered) ? [...new Set([...named, ...all])] : named;
}
const shoes = new DatabaseSync('data/kickfolio.db', { readOnly: true }).prepare('SELECT slug, sku, nickname FROM shoes WHERE sku IS NOT NULL AND (SELECT count(*) FROM images i WHERE i.shoe_id = shoes.id) < 2').all();
for (const s of shoes) {
  if (found[s.slug]?.files.length >= WANT || shops[s.slug]?.files?.length >= WANT) continue;
  let best = null;
  search: for (const code of s.sku.split(' / ')) for (const site of SITES) {
    try {
      for (const post of await search(site, code)) {
        const images = pictures(post, code, s);
        if (images.length > (best?.images.length ?? 0)) best = { page: post.link, title: post.title.rendered, images };
        if (best?.images.length >= WANT) break search;
      }
    } catch (e) { console.log('   ', e.message); }
  }
  const files = [];
  for (const url of best?.images ?? []) {
    if (files.length === KEEP) break;
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      const data = Buffer.from(await r.arrayBuffer()), m = await sharp(data).metadata();
      if (m.width < 500 || m.height < 300) continue;
      const file = `${s.slug}-n${files.length + 1}.${m.format}`;
      writeFileSync(`data/stock/${file}`, data); files.push(file);
    } catch {}
  }
  if (files.length) { found[s.slug] = { sku: s.sku, page: best.page, title: best.title, by: 'article', files }; writeFileSync(OUT, JSON.stringify(found, null, 1) + '\n'); }
  console.log(files.length, s.slug, '<-', best?.title ?? 'none');
}
console.log('done', Object.values(found).filter((f) => f.files.length >= WANT).length);
