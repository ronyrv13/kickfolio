import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DATA = process.env.DATA_DIR ?? 'data';
export const MEDIA = join(DATA, 'media');
mkdirSync(MEDIA, { recursive: true });

const file = join(DATA, 'kickfolio.db');
const fresh = !existsSync(file);
export const db = new DatabaseSync(file);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000');
if (fresh) db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
// older databases gain what was added since
db.exec(readFileSync(new URL('../db/additions.sql', import.meta.url), 'utf8'));
const FLAG = 'INTEGER NOT NULL DEFAULT 0';
for (const [table, column, kind] of [['images', 'cut', FLAG], ['images', 'in_box', FLAG], ['images', 'side', 'TEXT'], ['images', 'hidden', FLAG], ['shoes', 'model3d', 'TEXT'], ['shoes', 'build', 'TEXT'], ['stories', 'photos', 'TEXT'], ['stories', 'own', 'TEXT'],
  ['pairs', 'for_sale', FLAG], ['pairs', 'ask_inr', 'INTEGER'], ['pairs', 'sale_note', 'TEXT'], ['pairs', 'gone', FLAG], ['offers', 'wants_photos', FLAG], ['gallery', 'smudge', 'TEXT']]) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${kind}`);
}

const cache = new Map();
const q = (sql) => cache.get(sql) ?? cache.set(sql, db.prepare(sql)).get(sql);
export const all = (sql, ...a) => q(sql).all(...a);
export const one = (sql, ...a) => q(sql).get(...a);
export const run = (sql, ...a) => q(sql).run(...a);
export function tx(work) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
export const setting = (key, fallback = null) => one('SELECT value FROM settings WHERE key = ?', key)?.value ?? fallback;
export const setSetting = (key, value) => run('INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, String(value));

// Once per database: photos taken from a news site are hidden. Each can be shown again in the admin, and stays that way.
export function hideNewsPhotos() {
  if (setting('news_photos_hidden')) return;
  run("UPDATE images SET hidden = 1 WHERE kind = 'stock' AND (credit LIKE 'https://sneakernews.com/%' OR credit LIKE 'https://www.sneakernews.com/%')");
  setSetting('news_photos_hidden', 1);
}
export const isHidden = (name) => Boolean(one('SELECT 1 AS ok FROM images WHERE hidden = 1 AND (file = ? OR side = ?)', name, name));

// side = the name of a turned copy without background, so every shoe points the same way
const photosOf = (list) => {
  const chosen = list.find((i) => i.in_box), show = chosen ?? list.find((i) => i.cut), cut = show?.cut ? show.side ?? show.file : null;
  // once there is a photo of mine, the stock ones leave the photo grid; their cut-out still comes out of the box
  const mine = list.filter((i) => i.kind === 'own'), grid = mine.length ? mine : list;
  return { images: grid.map((i) => i.file), cut, face: cut ? null : (chosen ?? grid[0])?.file ?? null }; // face: the whole photo, when it has no cut-out
};
// What any visitor may see. Columns are named one by one, so money can never slip in.
export function publicData() {
  const stock = setting('show_stock', '1') === '1';
  const images = Map.groupBy(all(`SELECT shoe_id, file, kind, cut, in_box, side FROM images WHERE hidden = 0 ${stock ? '' : "AND kind = 'own'"} ORDER BY kind = 'own' DESC, position, id`), (i) => i.shoe_id);
  const likes = new Map(all('SELECT shoe_id, count(*) AS n FROM likes GROUP BY shoe_id').map((r) => [r.shoe_id, r.n]));
  const pairs = all(`SELECT p.id, s.id AS shoe, s.slug, s.brand, s.model, s.nickname, s.sku, s.colorway, s.release_type AS type,
      s.released_on AS released, s.designers, s.launch_story AS story, s.build, s.source_urls AS sources, s.grail_rank AS grail, s.model3d,
      s.box_main AS boxMain, s.box_lid AS boxLid, p.size_uk AS size, p.bought_month AS month, p.bought_from AS source,
      p.status, p.for_sale AS sale, CASE WHEN p.for_sale THEN p.ask_inr END AS ask, CASE WHEN p.for_sale THEN p.sale_note END AS saleNote,
      (SELECT group_concat(name, ', ') FROM collaborators c WHERE c.shoe_id = s.id) AS collab
    FROM pairs p JOIN shoes s ON s.id = p.shoe_id WHERE s.published = 1 AND p.gone = 0 ORDER BY p.bought_month, p.id`)
    .map((p) => ({ ...p, likes: likes.get(p.shoe) ?? 0, ...photosOf(images.get(p.shoe) ?? []) }));
  return {
    pairs,
    stories: all('SELECT slug, title, body, shoes, source_url AS source, photos FROM stories WHERE published = 1 ORDER BY position, id').map((s) => ({ ...s, photos: stock && s.photos ? s.photos.split(',') : [] })),
    notes: all("SELECT display_name AS name, body, created_at AS at FROM comments WHERE status = 'approved' ORDER BY id DESC LIMIT 30"),
    about: setting('about', ''),
  };
}
export const cost = () => {
  const r = one('SELECT sum(price_inr + coalesce(extra_fees_inr, 0)) AS total FROM pairs');
  return { total: r.total ?? 0 };
};
