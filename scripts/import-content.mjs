// Adds stories, grails and downloaded stock photos to the database. Safe to run again: it only fills gaps.
import { existsSync, readFileSync } from 'node:fs';
import { all, db, one, run } from '../server/db.js';
import { addPhoto } from '../server/photos.js';
import { grails, stories } from './content.mjs';

grails.forEach((g, i) => {
  const s = one('SELECT id, launch_story FROM shoes WHERE sku = ?', g.sku);
  if (!s) throw new Error(`No shoe ${g.sku}`);
  if (!s.launch_story) run('UPDATE shoes SET launch_story=?, source_urls=?, grail_rank=?, release_type=?, released_on=?, designers=? WHERE id=?', g.story, g.sources.join('\n'), i + 1, g.type, g.released, g.designers, s.id);
});
stories.forEach((s, i) => run('INSERT OR IGNORE INTO stories (slug, title, body, shoes, source_url, position, published) VALUES (?,?,?,?,?,?,?)', s.slug, s.title, s.body, s.shoes, s.source, i, s.published));

const read = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {});
const shops = read('data/stock.json'), news = read('data/stock-news.json');
// matches that turned out to be another shoe when looked at
const wrong = new Set(read('data/stock-wrong.json').files ?? []);
let added = 0;
for (const s of all('SELECT id, slug, (SELECT count(*) FROM images WHERE shoe_id = shoes.id) AS n FROM shoes')) {
  if (s.n >= 2) continue;
  const had = new Set(all('SELECT credit FROM images WHERE shoe_id = ?', s.id).map((i) => i.credit));
  for (const from of [shops[s.slug], news[s.slug]]) for (const f of from && !had.has(from.page) ? from.files : []) {
    if (wrong.has(f)) continue;
    try { await addPhoto(s.id, readFileSync(`data/stock/${f}`), { kind: 'stock', credit: from.page }); added++; } catch (e) { console.log('skipped', f, e.message); }
  }
}
const n = one('SELECT count(*) AS shoes, sum(n >= 2) AS two, sum(n = 0) AS none FROM (SELECT (SELECT count(*) FROM images WHERE shoe_id = shoes.id) AS n FROM shoes)');
console.log(`${added} photos added. ${n.two} of ${n.shoes} shoes have two or more, ${n.none} have none.`);
db.close();
