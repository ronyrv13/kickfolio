// Rony's own photos, for signed-in visitors only. The files sit in their own folder, which no public address points to,
// and the server checks the sign-in again for every single picture.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { limited, session } from './auth.js';
import { DATA, all, one, run } from './db.js';
import { tell, tellLike } from './notify.js';
import { openPhoto } from './photos.js';

export const GALLERY = join(DATA, 'gallery');
mkdirSync(GALLERY, { recursive: true });
export const gallery = () => all(`SELECT id, caption, width, height, (SELECT count(*) FROM gallery_likes l WHERE l.photo_id = g.id) AS likes,
  (SELECT count(*) FROM gallery_comments c WHERE c.photo_id = g.id AND status = 'approved') AS comments FROM gallery g ORDER BY position, id`);
// What one visitor may see under a photo: approved comments, and their own while it waits. Never an email address.
const talk = (photo, who) => ({
  likes: one('SELECT count(*) AS n FROM gallery_likes WHERE photo_id = ?', photo).n,
  liked: Boolean(one('SELECT 1 AS ok FROM gallery_likes WHERE photo_id = ? AND email = ?', photo, who)),
  comments: all("SELECT name, body, CASE WHEN status = 'approved' THEN reply END AS reply, created_at AS at, status = 'pending' AS waiting FROM gallery_comments WHERE photo_id = ? AND (status = 'approved' OR (status = 'pending' AND email = ?)) ORDER BY id", photo, who),
});
const photoName = (id) => { const t = one('SELECT caption FROM gallery WHERE id = ?', id)?.caption; return t ? `Gallery photo “${t}”` : 'A gallery photo'; };
export const hasGallery = () => Boolean(one('SELECT 1 AS ok FROM gallery LIMIT 1'));

// What signed-out visitors get: the photo shrunk to a dozen dots and smeared here on the server, so there is no detail left to bring back.
const smudge = async (img) => `data:image/webp;base64,${(await sharp(await img.resize(12, 12, { fit: 'inside' }).png().toBuffer()).blur(1).webp({ quality: 60 }).toBuffer()).toString('base64')}`;
export const smudges = () => all('SELECT width, height, smudge FROM gallery WHERE smudge IS NOT NULL ORDER BY position, id LIMIT 8').map((p) => ({ r: +(p.width / p.height).toFixed(3), src: p.smudge }));
export async function fillSmudges() { // photos added before this existed
  for (const p of all('SELECT id, file FROM gallery WHERE smudge IS NULL')) try { run('UPDATE gallery SET smudge = ? WHERE id = ?', await smudge(sharp(join(GALLERY, `${p.file}-s.webp`))), p.id); } catch (e) { console.error('smudge:', e.message); }
}
// Like the shoe photos: only the pixels are kept, so location, date and phone details are gone.
export async function addToGallery(input) {
  const file = randomBytes(16).toString('hex'), img = await openPhoto(input);
  const { width, height } = await img.clone().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toFile(join(GALLERY, `${file}.webp`));
  await img.clone().resize(720, 720, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(join(GALLERY, `${file}-s.webp`));
  run('INSERT INTO gallery (file, width, height, smudge, position) VALUES (?, ?, ?, ?, (SELECT coalesce(max(position), -1) + 1 FROM gallery))', file, width, height, await smudge(sharp(join(GALLERY, `${file}-s.webp`))));
}
export async function dropFromGallery(id) {
  const p = one('SELECT file FROM gallery WHERE id = ?', id); if (!p) return;
  run('DELETE FROM gallery WHERE id = ?', id);
  for (const end of ['.webp', '-s.webp']) await rm(join(GALLERY, p.file + end), { force: true });
}
export function galleryRoutes(app) {
  const locked = (c) => { c.header('Cache-Control', 'no-store'); return c.json({ error: 'Sign in to see this.' }, 401); };
  app.get('/api/gallery', (c) => {
    if (!session(c)) return locked(c);
    c.header('Cache-Control', 'no-store');
    const { who } = session(c);
    return c.json({ photos: gallery().map((p) => ({ ...p, ...talk(p.id, who) })) });
  });
  // Liking and commenting need a Google sign-in on the public site: one like per person, and Rony reads every comment first.
  const write = (path, work) => app.post(path, async (c) => {
    const s = session(c); if (!s || c.get('door') !== 'public') return locked(c);
    c.header('Cache-Control', 'no-store');
    const b = (await c.req.json().catch(() => null)) ?? {};
    if (!Number.isInteger(b.photo) || !one('SELECT 1 AS ok FROM gallery WHERE id = ?', b.photo)) return c.json({ error: 'That photo is gone.' }, 404);
    return work(c, b, s.who) ?? c.json(talk(b.photo, s.who));
  });
  write('/api/gallery/like', (c, b, who) => {
    if (limited(`glike ${who}`, 60, 60_000)) return c.json({ error: 'Slow down a little.' }, 429);
    if (b.on) { if (run('INSERT OR IGNORE INTO gallery_likes VALUES (?, ?)', b.photo, who).changes) tellLike(c, photoName(b.photo), one('SELECT name FROM accounts WHERE email = ?', who)?.name || 'Someone signed in with Google'); } else run('DELETE FROM gallery_likes WHERE photo_id = ? AND email = ?', b.photo, who);
  });
  write('/api/gallery/comment', (c, b, who) => {
    const name = String(b.name ?? '').trim().slice(0, 60), body = String(b.text ?? '').trim();
    if (!name) return c.json({ error: 'Add your name.' }, 400);
    if (!body || body.length > 500) return c.json({ error: 'Write something first, up to 500 characters.' }, 400);
    if (limited(`gcomment ${who}`, 10, 3600_000)) return c.json({ error: 'That is a lot of comments. Try again in an hour.' }, 429);
    run('INSERT INTO gallery_comments (photo_id, email, name, body) VALUES (?, ?, ?, ?)', b.photo, who, name, body);
    tell(c, '💬 New comment', `${name} commented on one of your gallery photos.`, [['Name', name], ['Photo', one('SELECT caption FROM gallery WHERE id = ?', b.photo).caption || `Number ${one('SELECT count(*) AS n FROM gallery WHERE (position, id) <= (SELECT position, id FROM gallery WHERE id = ?)', b.photo).n} in the gallery`], ['Comment', body]], 'Approve or reply in the admin, under Notes.');
  });
  // No ".webp" in the address, so Cloudflare does not keep a copy. The browser may, but has to ask here before using it.
  app.get('/gallery/:id{[0-9]+}/:size{small|large}', async (c) => {
    if (!session(c)) return locked(c);
    const p = one('SELECT file FROM gallery WHERE id = ?', Number(c.req.param('id'))); if (!p) return c.notFound();
    const small = c.req.param('size') === 'small', tag = `"${p.file.slice(0, 12)}${small ? 's' : ''}"`;
    c.header('Cache-Control', 'private, no-cache'); c.header('ETag', tag);
    if (c.req.header('if-none-match') === tag) return c.body(null, 304);
    c.header('Content-Type', 'image/webp');
    return c.body(await readFile(join(GALLERY, `${p.file}${small ? '-s' : ''}.webp`)));
  });
}
