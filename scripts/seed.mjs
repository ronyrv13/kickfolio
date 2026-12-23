// Builds the database from data/raw.json + scripts/names.txt.
// Refuses to touch an existing database, so it can never wipe later edits.
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const file = process.argv[2] ?? 'data/kickfolio.db';
if (existsSync(file)) { console.error(`${file} already exists; not overwriting.`); process.exit(1); }

const raw = JSON.parse(readFileSync('data/raw.json', 'utf8'));
const names = new Map(readFileSync('scripts/names.txt', 'utf8').split('\n')
  .filter((l) => l && !l.startsWith('#'))
  .map((l) => { const [line, brand, model, nickname, collabs] = l.split('|');
    return [Number(line), { brand, model, nickname: nickname || null, collabs: collabs ? collabs.split(',') : [] }]; }));
if (names.size !== raw.length) throw new Error(`${raw.length} pairs but ${names.size} names`);

const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f']/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cleanSku = (s) => s?.replace(/^(\S{6}) (\d{3})$/, '$1-$2').replace(/^(\d{6})(\d{3})$/, '$1-$2') ?? null;
const cleanColorway = (s) => s?.replace(/\s*\/\s*/g, '/').replace(/\/Whit$/, '/White')
  .replace(/^WHITE.*$/, (t) => t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())) ?? null;
const cleanDate = (s) => s?.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$3-$2-$1') ?? null;

const db = new DatabaseSync(file);
db.exec('PRAGMA foreign_keys = ON; BEGIN');
db.exec(readFileSync('db/schema.sql', 'utf8'));
const addShoe = db.prepare(`INSERT INTO shoes (slug, brand, model, nickname, sku, colorway, release_type, released_on, description)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const addCollab = db.prepare('INSERT INTO collaborators VALUES (?, ?)');
const addPair = db.prepare(`INSERT INTO pairs (shoe_id, size_uk, bought_month, bought_from, via_forwarder, price_inr, fees_pending, status)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);

const bySku = new Map();
for (const p of raw) {
  const n = names.get(p.line);
  if (!n) throw new Error(`No name for line ${p.line}: ${p.title}`);
  const sku = cleanSku(p.sku);
  let id = sku && bySku.get(sku);
  if (!id) {
    const slug = slugify([n.brand === 'Jordan' ? '' : n.brand, n.model, n.nickname].filter(Boolean).join(' '));
    id = addShoe.run(slug, n.brand, n.model, n.nickname, sku, cleanColorway(p.colorway),
      n.collabs.length ? 'collab' : null, cleanDate(p.released), p.extra.join(' ') || null).lastInsertRowid;
    for (const c of n.collabs) addCollab.run(id, c);
    if (sku) bySku.set(sku, id);
  }
  const forwarded = /Via Freight Forwarder/.test(p.source ?? '');
  // Owner confirmed (2026-12-22): pairs with no shop in the note came from Nike India or SNKRS India.
  // Also confirmed: Asics direct from ASICS India, Anthony Edwards 2 from LimitedEDT, Adistar XLG from Superkicks.
  const source = p.source?.replace(/-?\s*Via Freight Forwarder/, '').replace('Nike India, SNKRS', 'SNKRS India').replace('VNV India', 'VegNonVeg')
    ?? { Nike: 'Nike India or SNKRS India', Jordan: 'Nike India or SNKRS India', Asics: 'ASICS India' }[n.brand]
    ?? null;
  const bought = { 'DD0587-002': 'VegNonVeg', 'HM4740-001': 'Superkicks India', 'IR0609-100': 'VegNonVeg' }[sku] ?? source
    ?? { JS3508: 'LimitedEDT India', HQ7468: 'Superkicks India' }[sku] ?? null;
  // Owner confirmed: the three pairs with fees still to come have not been delivered yet.
  addPair.run(id, p.sizeUk, p.month, bought, forwarded ? 1 : 0, p.price, p.feesPending ? 1 : 0,
    p.feesPending ? 'on_the_way' : 'owned');
}
db.exec('COMMIT');
console.log(db.prepare('SELECT (SELECT count(*) FROM shoes) shoes, count(*) pairs, sum(price_inr) total FROM pairs').get());
