import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { all, one, run, setting, setSetting } from './db.js';

const DAY = 86400_000;
const sha = (s) => createHash('sha256').update(s).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const TRUST = process.env.TRUST_PROXY === '1';
const cookieName = (door) => `kf_${door}`;

export const secure = (c) => (TRUST && c.req.header('x-forwarded-proto') === 'https') || (process.env.PUBLIC_URL ?? '').startsWith('https://') && c.get('door') === 'public';
// The admin door has no proxy in front, so there a visitor could write any address into these headers.
export const ip = (c) => (TRUST && c.get('door') === 'public' && (c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim())) || c.env?.incoming?.socket?.remoteAddress || 'unknown';

// Simple per-address limiter: enough for one small site on one container.
const hits = new Map();
export function limited(key, max, ms) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  const h = hits.get(key);
  if (!h || h.until < now) { hits.set(key, { n: 1, until: now + ms }); return false; }
  return ++h.n > max;
}

/* admin password ------------------------------------------------------------- */
const hash = (password, salt) => scryptSync(password, salt, 32).toString('hex');
export function prepareAdmin() {
  if (process.env.ADMIN_PASSWORD || setting('admin_hash')) return null;
  const password = randomBytes(9).toString('base64url');
  setAdminPassword(password);
  return password;
}
export function setAdminPassword(password) {
  const salt = randomBytes(16).toString('hex');
  setSetting('admin_hash', `${salt}:${hash(password, salt)}`);
}
export function checkAdmin(password) {
  const fixed = process.env.ADMIN_PASSWORD;
  if (fixed) return timingSafeEqual(Buffer.from(sha(password)), Buffer.from(sha(fixed)));
  const [salt, want] = setting('admin_hash', ':').split(':');
  return Boolean(want) && timingSafeEqual(Buffer.from(hash(password, salt)), Buffer.from(want));
}

/* sessions --------------------------------------------------------------------- */
export function signIn(c, who, role, days) {
  const t = token();
  run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  run('INSERT INTO sessions VALUES (?, ?, ?, ?)', sha(t), who, role, Date.now() + days * DAY);
  setCookie(c, cookieName(c.get('door')), t, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: days * 86400, secure: Boolean(secure(c)) });
}
export function session(c) {
  const t = getCookie(c, cookieName(c.get('door')));
  if (!t) return null;
  const s = one('SELECT who, role FROM sessions WHERE token_hash = ? AND expires_at > ?', sha(t), Date.now());
  if (!s) return null;
  if (c.get('door') === 'admin') return s.role === 'admin' ? { ...s, prices: true } : null;
  if (s.role !== 'viewer') return null; // each door only takes its own kind of sign-in
  // Anyone may sign in. Prices are looked up each time, so taking someone off the list works at once.
  return { ...s, prices: Boolean(one('SELECT 1 AS ok FROM members WHERE email = ?', s.who)) };
}
export function signOut(c) {
  const t = getCookie(c, cookieName(c.get('door')));
  if (t) run('DELETE FROM sessions WHERE token_hash = ?', sha(t));
  deleteCookie(c, cookieName(c.get('door')), { path: '/' });
}
export const dropAdminSessions = () => run("DELETE FROM sessions WHERE role = 'admin'");

/* Google ----------------------------------------------------------------------- */
const ID = process.env.GOOGLE_CLIENT_ID, SECRET = process.env.GOOGLE_CLIENT_SECRET;
const BASE = (process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export const googleReady = Boolean(ID && SECRET);
// where to land afterwards: only places on our own page
const spot = (v) => (/^(cost|gallery|sale(-\d{1,9})?)$/.test(v ?? '') ? v : 'cost');
export function googleRoutes(app) {
  app.get('/auth/google', (c) => {
    const to = spot(c.req.query('to'));
    if (!googleReady) return c.redirect(`/?signin=soon#${to}`);
    const state = token(), verifier = token(), nonce = token();
    setCookie(c, 'kf_oauth', [state, verifier, nonce, to].join('.'), { httpOnly: true, sameSite: 'Lax', path: '/auth', maxAge: 600, secure: Boolean(secure(c)) });
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    u.search = new URLSearchParams({
      client_id: ID, redirect_uri: `${BASE}/auth/callback`, response_type: 'code', scope: 'openid email profile', state, nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account',
    });
    return c.redirect(u.href);
  });
  app.get('/auth/callback', async (c) => {
    const [state, verifier, nonce, place] = (getCookie(c, 'kf_oauth') ?? '').split('.'), to = spot(place);
    deleteCookie(c, 'kf_oauth', { path: '/auth' });
    if (!googleReady || !state || c.req.query('state') !== state || !c.req.query('code')) return c.redirect(`/?signin=failed#${to}`);
    try {
      const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({ client_id: ID, client_secret: SECRET, code: c.req.query('code'), code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: `${BASE}/auth/callback` }),
      });
      if (!r.ok) throw new Error(`token ${r.status}`);
      // Straight from Google over TLS, so the claims need checking but not the signature (OpenID Connect 3.1.3.7).
      const claims = JSON.parse(Buffer.from((await r.json()).id_token.split('.')[1], 'base64url'));
      const good = claims.aud === ID && ['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss)
        && claims.nonce === nonce && claims.exp * 1000 > Date.now() && claims.email_verified === true;
      if (!good) throw new Error('claims');
      const email = claims.email.toLowerCase();
      run("INSERT INTO accounts (email, name) VALUES (?, ?) ON CONFLICT (email) DO UPDATE SET name = excluded.name, last_seen = datetime('now')", email, String(claims.name ?? '').slice(0, 80) || null);
      signIn(c, email, 'viewer', 30);
      return c.redirect(`/?signin=ok#${to}`);
    } catch (e) { console.error('Google sign-in failed:', e.message); return c.redirect(`/?signin=failed#${to}`); }
  });
}
export const members = () => all('SELECT email FROM members ORDER BY email');
