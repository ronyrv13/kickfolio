import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { asset } from './assets.js';
import { getCookie, setCookie } from 'hono/cookie';
import { all, cost, one, publicData, run } from './db.js';
import { hasGallery, smudges } from './gallery.js';
import { tell, tellLike } from './notify.js';
import { googleReady, ip, limited, secure, session, signOut } from './auth.js';

const html = (name) => readFileSync(new URL(`../web/${name}.html`, import.meta.url), 'utf8').replace(/(?<=(?:src|href)=")\/(?:site|money)\.(?:js|css)(?=")/g, asset);
const page = html('index'), privacy = html('privacy');
const sentOffer = (o) => ({ offer: o.offer_inr, name: o.name, note: o.note ?? '', photos: Boolean(o.wants_photos) });
const safeJson = (v) => JSON.stringify(v).replace(/[<\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

const signedName = (email) => email && (one('SELECT name FROM accounts WHERE email = ?', email)?.name || 'Someone signed in with Google');
const rupees = (n) => `₹${n.toLocaleString('en-IN')}`;
const called = (s) => [s.model, s.nickname].filter(Boolean).join(' ');

export function siteRoutes(app) {
  app.get('/', (c) => {
    c.header('Cache-Control', 'no-store');
    const who = session(c), me = who && c.get('door') === 'public' ? {
      email: who.who, name: one('SELECT name FROM accounts WHERE email = ?', who.who)?.name ?? '',
      asked: one('SELECT status FROM access_requests WHERE email = ?', who.who)?.status ?? null,
      offers: Object.fromEntries(all('SELECT * FROM offers WHERE email = ?', who.who).map((o) => [o.pair_id, sentOffer(o)])),
    } : null;
    const data = { ...publicData(), signedIn: Boolean(who), prices: Boolean(who?.prices), me, google: googleReady, gallery: hasGallery(), smudges: smudges(), door: c.get('door') };
    return c.html(page.replace('<!--DATA-->', () => `<script type="application/json" id="data">${safeJson(data)}</script>`));
  });
  app.get('/privacy', (c) => c.html(privacy)); // Google asks for this address before anyone may sign in
  app.get('/api/cost', (c) => {
    c.header('Cache-Control', 'no-store');
    return session(c)?.prices ? c.json(cost()) : c.json({ error: 'Sign in to see this.' }, 401);
  });
  app.post('/api/like', async (c) => {
    if (limited(`like ${ip(c)}`, 60, 60_000)) return c.json({ error: 'Slow down a little.' }, 429);
    const { shoe, on } = await c.req.json().catch(() => ({}));
    if (!Number.isInteger(shoe) || !one('SELECT 1 AS ok FROM shoes WHERE id = ? AND published = 1', shoe)) return c.json({ error: 'No such pair.' }, 404);
    let who = getCookie(c, 'kf_visitor');
    if (!/^[0-9a-f-]{36}$/.test(who ?? '')) {
      who = randomUUID();
      setCookie(c, 'kf_visitor', who, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 34_560_000, secure: Boolean(secure(c)) });
    }
    if (on) { if (run('INSERT OR IGNORE INTO likes (shoe_id, visitor) VALUES (?, ?)', shoe, who).changes) tellLike(c, called(one('SELECT model, nickname FROM shoes WHERE id = ?', shoe)), signedName(session(c)?.who)); }
    else run('DELETE FROM likes WHERE shoe_id = ? AND visitor = ?', shoe, who);
    return c.json({ likes: one('SELECT count(*) AS n FROM likes WHERE shoe_id = ?', shoe).n });
  });
  app.post('/api/note', async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (b.website) return c.json({ ok: true }); // hidden field only bots fill in
    const name = String(b.name ?? '').trim().slice(0, 60), body = String(b.note ?? '').trim();
    if (!body || body.length > 1000) return c.json({ error: 'Write something first, up to 1,000 characters.' }, 400);
    if (limited(`note ${ip(c)}`, 4, 600_000)) return c.json({ error: 'That is a lot of notes. Try again in ten minutes.' }, 429);
    run('INSERT INTO comments (display_name, body) VALUES (?, ?)', name || null, body);
    tell(c, '📝 New guestbook note', `${name || 'Someone who left no name'} wrote in your guestbook.`, [['Name', name], ['Note', body]], 'Approve it in the admin, under Notes.');
    return c.json({ ok: true });
  });
  // Both of these need a Google account, so the email address is real and nobody can write in another person's name.
  const person = (c) => { const s = session(c); return s && c.get('door') === 'public' ? s.who : null; };
  const line = (v, max) => String(v ?? '').trim().slice(0, max);
  app.post('/api/access', async (c) => {
    const who = person(c); if (!who) return c.json({ error: 'Sign in with Google first.' }, 401);
    if (limited(`access ${who}`, 5, 3600_000)) return c.json({ error: 'That is enough for now. Try again later.' }, 429);
    const b = await c.req.json().catch(() => ({}));
    if (run('INSERT OR IGNORE INTO access_requests (email, note) VALUES (?, ?)', who, line(b.note, 300) || null).changes)
      tell(c, '🔑 New request', `${signedName(who)} asks to see what the collection cost.`, [['Name', signedName(who)], ['Message', line(b.note, 300)]], 'Approve or decline it in the admin, under Who sees prices.');
    return c.json({ asked: one('SELECT status FROM access_requests WHERE email = ?', who).status });
  });
  app.post('/api/offer', async (c) => {
    const who = person(c); if (!who) return c.json({ error: 'Sign in with Google first.' }, 401);
    if (limited(`offer ${who}`, 12, 3600_000)) return c.json({ error: 'That is a lot of offers. Try again in an hour.' }, 429);
    const b = await c.req.json().catch(() => ({})), offer = Number(String(b.offer ?? '').replace(/[₹,\s]/g, '')), name = line(b.name, 80);
    if (!Number.isInteger(b.pair) || !one('SELECT 1 AS ok FROM pairs p JOIN shoes s ON s.id = p.shoe_id WHERE p.id = ? AND p.for_sale = 1 AND p.gone = 0 AND s.published = 1', b.pair)) return c.json({ error: 'That pair is not for sale any more.' }, 404);
    if (!name) return c.json({ error: 'Add your name.' }, 400);
    if (!Number.isInteger(offer) || offer < 1 || offer > 1e7) return c.json({ error: 'Write your offer in whole rupees, like 12000.' }, 400);
    // One offer per person and pair. The database decides, so a reload or a second tab cannot send another.
    const sent = run('INSERT INTO offers (pair_id, email, name, offer_inr, note, wants_photos) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (pair_id, email) DO NOTHING', b.pair, who, name, offer, line(b.note, 1000) || null, b.photos ? 1 : 0);
    const kept = sentOffer(one('SELECT * FROM offers WHERE pair_id = ? AND email = ?', b.pair, who));
    if (sent.changes) {
      const p = one('SELECT s.model, s.nickname, p.size_uk, p.ask_inr FROM pairs p JOIN shoes s ON s.id = p.shoe_id WHERE p.id = ?', b.pair);
      tell(c, '💰 New offer', `${name} made an offer on a pair you have up for grabs.`, [['Name', name], ['Shoe', called(p)], ['Size', `UK ${p.size_uk}`], ['Offer', rupees(offer)],
        ['Your price', p.ask_inr && rupees(p.ask_inr)], ['Message', line(b.note, 1000)], ['Original photos', b.photos ? 'Yes, please send them' : '']], 'See their email and answer in the admin, under Offers.');
    }
    return sent.changes ? c.json({ sent: kept }) : c.json({ error: 'You have already sent an offer for this pair.', sent: kept }, 409);
  });
  app.post('/auth/out', (c) => { signOut(c); return c.redirect('/'); });
}
