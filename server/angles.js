// Runs once per database: gives every stock photo set a side view with the toe pointing left.
// The pictures and the list were made with scripts/make-angles.mjs. Photos that are not in this database are skipped.
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEDIA, one, run, setSetting, setting } from './db.js';
import { firstPhoto } from './photos.js';

export function applyAngles(from = join(import.meta.dirname, '../db/angles')) {
  if (setting('angles') || !existsSync(join(from, 'plan.json'))) return 0;
  const copy = (name) => copyFileSync(join(from, name), join(MEDIA, name));
  let done = 0;
  for (const { file, side = null, add, credit = null } of JSON.parse(readFileSync(join(from, 'plan.json'), 'utf8'))) {
    if (add) { // a new photo, for the same shoe as "add"
      const shoe = one('SELECT shoe_id AS id FROM images WHERE file = ?', add)?.id;
      if (!shoe) continue;
      for (const end of ['', '-s', '-c']) copy(`${file}${end}.webp`);
      run("INSERT INTO images (shoe_id, file, kind, credit, cut) VALUES (?, ?, 'stock', ?, 1)", shoe, file, credit);
    }
    const id = one('SELECT id FROM images WHERE file = ?', file)?.id;
    if (!id) continue;
    if (side) { copy(`${side}-c.webp`); run('UPDATE images SET side = ?, cut = 1 WHERE id = ?', side, id); }
    firstPhoto(id); done++;
  }
  setSetting('angles', 1);
  return done;
}
