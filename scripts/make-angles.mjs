// One-off, run on the Mac: makes side views that all point left, for the server to pick up at its next start (see server/angles.js).
// Usage: node scripts/make-angles.mjs <folder with kickfolio.db and media> <side photo for the 4DFWD Pulse>
// A mirrored shoe is simply the other foot. Lettering is turned back so it still reads: boxes are x, y, width, height as parts of the photo.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';

const [, , dir, pulse] = process.argv, OUT = 'db/angles', temp = mkdtempSync(join(tmpdir(), 'angles-'));
const db = new DatabaseSync(join(dir, 'kickfolio.db'), { readOnly: true });
const image = (id) => db.prepare('SELECT shoe_id, file FROM images WHERE id = ?').get(id);
const TURN = [277, 272, 131, 111, 72, 88, 52, 17, 64, 56, 115, 103, 376, 44, 32, 48, 5, 24, 60, 119, 92, 127, 40, 100, 1, 107, 280, 76, 9, 68];
const LETTERS = { 28: [.12, .2, .125, .18], 13: [.1, .19, .17, .19], 80: [.1, .57, .12, .155], 84: [.085, .605, .11, .16], 366: [.13, .52, .11, .1], 131: [.05, .765, .215, .065], 96: [.155, .81, .12, .175], 362: [0, .37, .05, .16] };
const SWAP = [348, 355, 161, 153]; // another photo of the same shoe already points left

const tidy = (img) => img.trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 });
async function cut(input) { // the same finish as cutOut() in server/photos.js
  const from = join(temp, 'in.png'), to = join(temp, 'out.png');
  await sharp(input).png().toFile(from); execFileSync('data/tools/cutout', [from, to]);
  const { data, info } = await sharp(to).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = Math.max(0, Math.min(255, (data[i] - 150) * 2.6));
  return sharp(data, { raw: info }).png().toBuffer();
}
async function turned(input, [x, y, w, h] = [], mirror = true) {
  const { width: W, height: H } = await sharp(input).metadata(), base = sharp(await (mirror ? sharp(input).flop() : sharp(input)).ensureAlpha().png().toBuffer());
  if (x === undefined) return base.png().toBuffer();
  const box = { left: Math.round(x * W), top: Math.round(y * H), width: Math.round(w * W), height: Math.round(h * H) };
  const patch = sharp(await (mirror ? sharp(input).extract(box) : sharp(input).extract(box).flop()).ensureAlpha().png().toBuffer());
  // the edge of the patch fades out, so no seam shows
  const soft = Math.round(Math.min(box.width, box.height) * 0.12), raw = await patch.raw().toBuffer({ resolveWithObject: true });
  for (let j = 0; j < box.height; j++) for (let i = 0; i < box.width; i++) raw.data[(j * box.width + i) * 4 + 3] *= Math.min(1, (Math.min(i, j, box.width - 1 - i, box.height - 1 - j) + 1) / (soft + 1));
  return base.composite([{ input: await sharp(raw.data, { raw: raw.info }).png().toBuffer(), left: mirror ? W - box.left - box.width : box.left, top: box.top }]).png().toBuffer();
}
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const plan = [];
async function keep(id, png) {
  const { shoe_id: shoe, file } = image(id), body = await tidy(sharp(png)).resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88, alphaQuality: 95 }).toBuffer();
  const side = `${shoe}-${createHash('sha256').update(body).digest('hex').slice(0, 12)}`;
  writeFileSync(join(OUT, `${side}-c.webp`), body); plan.push({ file, side });
}
const source = (id) => join(dir, 'media', `${image(id).file}-c.webp`), full = (id) => join(dir, 'media', `${image(id).file}.webp`);
for (const id of new Set([...TURN, ...Object.keys(LETTERS).map(Number)])) await keep(id, await turned(source(id), LETTERS[id]));
await keep(337, await turned(source(337), [.695, .595, .15, .125], false)); // the shop had this one mirrored, lettering and all
for (const id of [36, 20]) { // a small shoe on a big empty photo
  const { width: w, height: h } = await sharp(full(id)).metadata();
  await keep(id, await turned(await cut(await sharp(full(id)).extract({ left: Math.round(w * .1), top: Math.round(h * .36), width: Math.round(w * .8), height: Math.round(h * .36) }).toBuffer())));
}
{ // the Doggy Runner stands on its box: keep the shoe, drop the box
  const { data, info } = await sharp(await cut(full(371))).raw().toBuffer({ resolveWithObject: true });
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (y > 0.523 * info.height || x < 0.31 * info.width || x > 0.7 * info.width) data[(y * info.width + x) * 4 + 3] = 0;
  await keep(371, await turned(await sharp(data, { raw: info }).png().toBuffer()));
}
for (const id of SWAP) plan.push({ file: image(id).file });
{ // a new photo
  const photo = await sharp(pulse).webp({ quality: 88 }).toBuffer(), body = await tidy(sharp(await cut(pulse))).webp({ quality: 88, alphaQuality: 95 }).toBuffer();
  const name = `${image(338).shoe_id}-${createHash('sha256').update(photo).digest('hex').slice(0, 12)}`;
  writeFileSync(join(OUT, `${name}.webp`), photo); writeFileSync(join(OUT, `${name}-c.webp`), body);
  writeFileSync(join(OUT, `${name}-s.webp`), await sharp(pulse).resize(560, 560, { fit: 'inside' }).webp({ quality: 80 }).toBuffer());
  plan.push({ file: name, add: image(338).file, credit: db.prepare('SELECT credit FROM images WHERE id = 338').get().credit });
}
writeFileSync(join(OUT, 'plan.json'), `${JSON.stringify(plan, null, 1)}\n`);
rmSync(temp, { recursive: true, force: true }); console.log(plan.length, 'shoes');
