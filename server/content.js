// Adds the written content from db/content.json at every start. Shoe details are applied once and only fill empty fields.
// Stories follow the file. Nothing typed in the admin is ever overwritten.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MEDIA, all, one, run, setSetting, setting, tx } from './db.js';

export function applyContent(from = join(import.meta.dirname, '../db')) {
  if (!existsSync(join(from, 'content.json'))) return;
  const { shoes = [], fixes = [], stories = [] } = JSON.parse(readFileSync(join(from, 'content.json'), 'utf8'));
  const once = (key, work) => { if (!setting(key)) tx(() => { work(); setSetting(key, 1); }); };
  for (const s of shoes) {
    const id = (s.slug ? one('SELECT id FROM shoes WHERE slug = ?', s.slug) : one('SELECT id FROM shoes WHERE sku = ?', s.sku))?.id;
    if (id) once(`content:${s.id ?? s.sku}`, () => { // an id lets one shoe get details now and a story later
      const fill = { launch_story: s.story, build: s.build, released_on: s.released, designers: s.designers, release_type: s.type, colorway: s.colorway, source_urls: s.sources?.join('\n') };
      for (const [column, value] of Object.entries(fill)) if (value) run(`UPDATE shoes SET ${column} = ? WHERE id = ? AND coalesce(${column}, '') = ''`, value, id);
      if (s.rename) run('UPDATE OR IGNORE collaborators SET name = ? WHERE shoe_id = ? AND name = ?', s.rename[1], id, s.rename[0]);
    });
  }
  // Corrections: old value to new value, only where the old value is still there.
  for (const f of fixes) for (const { id } of all('SELECT id FROM shoes WHERE sku = ? OR slug = ?', f.sku ?? null, f.slug ?? null)) once(`content:fix:${f.id}`, () => {
    for (const [column, [from, to]] of Object.entries(f.set)) run(`UPDATE shoes SET ${column} = ? WHERE id = ? AND ${column} IS ?`, to, id, from);
  });
  // A story can be edited in the file later: it is updated as long as nobody has changed it in the admin since.
  const print = (s) => createHash('sha256').update([s.title, s.body, s.shoes ?? '', s.source_url ?? ''].join('\0')).digest('hex');
  for (const s of stories) {
    const key = `content:story:${s.slug}`, next = { ...s, source_url: s.source }, was = setting(key), old = one('SELECT id, title, body, shoes, source_url FROM stories WHERE slug = ?', s.slug);
    if (was === print(next) || (was && !old)) continue; // nothing new, or deleted in the admin
    const ours = old && (print(old) === was || print(old) === print(next) || createHash('sha256').update(old.body).digest('hex') === s.replaces);
    if (old && !ours) { console.log(`Story "${s.slug}" was edited in the admin, so the version in content.json was not used.`); continue; }
    tx(() => {
      if (old) run('UPDATE stories SET title = ?, body = ?, shoes = ?, source_url = ? WHERE id = ?', s.title, s.body, s.shoes, s.source, old.id);
      else run('INSERT INTO stories (slug, title, body, shoes, source_url, photos, position, published) VALUES (?,?,?,?,?,?,?,1)', s.slug, s.title, s.body, s.shoes, s.source, s.photos ?? null, s.position ?? 9);
      setSetting(key, print(next));
    });
  }
  const launch = join(from, 'launch');
  if (existsSync(launch)) for (const f of readdirSync(launch)) if (f.endsWith('.webp') && !existsSync(join(MEDIA, f))) copyFileSync(join(launch, f), join(MEDIA, f));
}
