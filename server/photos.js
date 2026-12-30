import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { DATA, MEDIA, one, run, tx } from './db.js';
import { fromHeic, isHeic } from './heic.js';

sharp.cache(false);
// Only the pixels are kept. The upload itself is never saved, and re-encoding drops all metadata:
// GPS position, date, phone model, serial numbers, captions and the hidden preview picture.
export const openPhoto = async (input) => sharp(isHeic(input) ? await fromHeic(input) : input, { limitInputPixels: 80_000_000 }).rotate();
// A picture that belongs to a story and not to any shoe. The 0 at the front is a shoe number that never exists.
export async function savePicture(input) {
  const name = `0-${randomBytes(6).toString('hex')}`, img = await openPhoto(input);
  await img.clone().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toFile(join(MEDIA, `${name}.webp`));
  await img.clone().resize(560, 560, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(join(MEDIA, `${name}-s.webp`));
  return name;
}
export const dropPicture = (name) => Promise.all(['', '-s'].map((x) => rm(join(MEDIA, `${name}${x}.webp`), { force: true })));
export async function addPhoto(shoeId, input, { kind, credit = null, alt = null }) {
  const name = `${shoeId}-${randomBytes(6).toString('hex')}`;
  const img = await openPhoto(input);
  await img.clone().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toFile(join(MEDIA, `${name}.webp`));
  await img.clone().resize(560, 560, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(join(MEDIA, `${name}-s.webp`));
  const at = one('SELECT coalesce(max(position), -1) + 1 AS n FROM images WHERE shoe_id = ?', shoeId).n;
  run('INSERT INTO images (shoe_id, file, alt, position, kind, credit) VALUES (?, ?, ?, ?, ?, ?)', shoeId, name, alt, at, kind, credit);
  await cutOut(name).catch((e) => console.error('cut-out:', e.message));
}

// A second copy with no background: the shoe that rises out of the box.
// Photos that are already transparent are used as they are. On a Mac, Vision finds the shoe.
// Anywhere else, a plain background is removed from the edges inwards. Busy photos are left alone.
const TOOL = join(DATA, 'tools/cutout');
export async function cutOut(name) {
  const file = join(MEDIA, `${name}.webp`), src = sharp(file), { isOpaque } = await src.stats();
  let from = file;
  const temp = join(tmpdir(), `${name}.png`);
  if (isOpaque && process.platform === 'darwin' && existsSync(TOOL)) { await promisify(execFile)(TOOL, [file, temp]); from = temp; }
  const { data, info: { width: w, height: h } } = await sharp(from).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  await rm(temp, { force: true });
  if (from === file && isOpaque && !clearBackground(data, w, h)) return false;
  // soft floor shadows go, crisp edges stay
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    data[i] = Math.max(0, Math.min(255, (data[i] - 150) * 2.6));
    if (data[i] < 128) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 - x0 < w * 0.2 || y1 - y0 < h * 0.1) return false;
  // a close-up is sliced off in a straight line at the sides or top, so it cannot stand on its own
  const solid = (x, y) => data[(y * w + x) * 4 + 3] > 127, bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  let l = 0, r = 0, t = 0;
  for (let y = y0; y <= y1; y++) { l += solid(x0 + 2, y); r += solid(x1 - 2, y); }
  for (let x = x0; x <= x1; x++) t += solid(x, y0 + 2);
  if (l > bh * 0.3 || r > bh * 0.3 || t > bw * 0.3) return false;
  await sharp(data, { raw: { width: w, height: h, channels: 4 } }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
    .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 86, alphaQuality: 95 }).toFile(join(MEDIA, `${name}-c.webp`));
  run('UPDATE images SET cut = 1 WHERE file = ?', name);
  return true;
}
function clearBackground(d, w, h) {
  const rim = []; for (let x = 0; x < w; x += 3) rim.push(x, (h - 1) * w + x); for (let y = 0; y < h; y += 3) rim.push(y * w, y * w + w - 1);
  const mid = [0, 1, 2].map((k) => rim.map((p) => d[p * 4 + k]).sort((a, b) => a - b)[rim.length >> 1]);
  const near = (p, by) => Math.max(...mid.map((m, k) => Math.abs(d[p * 4 + k] - m))) <= by;
  if (rim.filter((p) => !near(p, 10)).length > rim.length * 0.03) return false;
  const todo = rim.filter((p) => near(p, 10)), seen = new Uint8Array(w * h); for (const p of todo) seen[p] = 1;
  while (todo.length) {
    const p = todo.pop(), x = p % w; d[p * 4 + 3] = 0;
    for (const n of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (n >= 0 && n < w * h && !seen[n] && near(n, 7)) { seen[n] = 1; todo.push(n); }
  }
  return true;
}
// A 3D model of the shoe. Only plain .glb files: no outside links, no compression the site cannot read.
export async function setModel(shoeId, data) {
  const bad = (m) => { throw new Error(m); };
  if (data.length < 20 || data.toString('latin1', 0, 4) !== 'glTF' || data.readUInt32LE(4) !== 2 || data.toString('latin1', 16, 20) !== 'JSON') bad('That is not a .glb file.');
  let j; try { j = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12))); } catch { bad('That .glb file is damaged.'); }
  if ((j.extensionsRequired ?? []).some((x) => /draco|meshopt|basisu/i.test(x))) bad('That model is compressed. Export it again without Draco, Meshopt or KTX2 compression.');
  if ([...(j.buffers ?? []), ...(j.images ?? [])].some((x) => x.uri && !x.uri.startsWith('data:'))) bad('That model needs other files beside it. Export it as one .glb file.');
  await dropModel(shoeId);
  const name = `${shoeId}-${randomBytes(6).toString('hex')}`;
  await writeFile(join(MEDIA, `${name}.glb`), data);
  run('UPDATE shoes SET model3d = ? WHERE id = ?', name, shoeId);
}
export async function dropModel(shoeId) {
  const old = one('SELECT model3d FROM shoes WHERE id = ?', shoeId)?.model3d;
  run('UPDATE shoes SET model3d = NULL WHERE id = ?', shoeId);
  if (old) await rm(join(MEDIA, `${old}.glb`), { force: true });
}
// Points the background-free copy the other way, or back again. The photo itself stays as it is.
export async function turnPhoto(id) {
  const i = one('SELECT shoe_id, file, side FROM images WHERE id = ? AND cut = 1', id);
  if (!i) return;
  const side = `${i.shoe_id}-${randomBytes(6).toString('hex')}`; // a new name, because browsers keep photos for a year
  await sharp(join(MEDIA, `${i.side ?? i.file}-c.webp`)).flop().webp({ quality: 90, alphaQuality: 95 }).toFile(join(MEDIA, `${side}-c.webp`));
  run('UPDATE images SET side = ? WHERE id = ?', side, id);
  if (i.side) await rm(join(MEDIA, `${i.side}-c.webp`), { force: true });
}
export function boxPhoto(id) {
  const i = one('SELECT shoe_id FROM images WHERE id = ?', id);
  if (i) tx(() => { run('UPDATE images SET in_box = 0 WHERE shoe_id = ?', i.shoe_id); run('UPDATE images SET in_box = 1 WHERE id = ?', id); });
  return Boolean(i);
}
export async function removePhoto(id) {
  const i = one('SELECT file, side FROM images WHERE id = ?', id);
  if (!i) return;
  if (i.side) await rm(join(MEDIA, `${i.side}-c.webp`), { force: true });
  run('DELETE FROM images WHERE id = ?', id);
  for (const end of ['.webp', '-s.webp', '-c.webp']) await rm(join(MEDIA, i.file + end), { force: true });
}
export function firstPhoto(id) {
  const i = one('SELECT shoe_id FROM images WHERE id = ?', id);
  if (i) tx(() => { run('UPDATE images SET position = position + 1 WHERE shoe_id = ?', i.shoe_id); run('UPDATE images SET position = 0 WHERE id = ?', id); });
}
