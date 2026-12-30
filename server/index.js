// One program, two doors. The public door serves the site. The admin door adds /admin
// and should only ever be reachable from home or over Tailscale.
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { secureHeaders } from 'hono/secure-headers';
import { MEDIA, db, hideNewsPhotos, isHidden } from './db.js';
import { googleRoutes, prepareAdmin } from './auth.js';
import { applyAngles } from './angles.js';
import { applyContent } from './content.js';
import { siteRoutes } from './site.js';
import { fillSmudges, galleryRoutes } from './gallery.js';
import { flush } from './notify.js';
import { adminRoutes } from './admin.js';

const web = join(import.meta.dirname, '../web/public');

export function build(door) {
  const app = new Hono();
  app.use(async (c, next) => { c.set('door', door); await next(); });
  // One line per action. Page views are in the proxy's log. Only the path: no names, emails, amounts or sign-in codes.
  app.use(async (c, next) => {
    const from = Date.now(); await next();
    if (!['GET', 'HEAD'].includes(c.req.method) || c.req.path === '/auth/callback') console.log(`${new Date().toISOString()} ${door} ${c.req.method} ${JSON.stringify(c.req.path.slice(0, 120)).slice(1, -1)} ${c.res.status} ${Date.now() - from}ms`);
  });
  app.use(secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'"], scriptSrc: ["'self'"],
      connectSrc: ["'self'", 'blob:'], objectSrc: ["'none'"], baseUri: ["'none'"], frameAncestors: ["'none'"], formAction: ["'self'"],
    },
    referrerPolicy: 'strict-origin-when-cross-origin', crossOriginResourcePolicy: 'same-origin',
    strictTransportSecurity: (process.env.PUBLIC_URL ?? '').startsWith('https://') && door === 'public' ? 'max-age=31536000' : false,
  }));
  // Asks search engines not to list pages or photos. A request, not a lock.
  app.use(async (c, next) => { await next(); c.header('X-Robots-Tag', 'noindex, nofollow, noarchive, noimageindex'); });
  // Every change must come from our own pages.
  app.use(async (c, next) => {
    if (c.req.method === 'GET' || c.req.method === 'HEAD') return next();
    const from = c.req.header('origin');
    let host = null; try { host = new URL(from).host; } catch {}
    if (host !== c.req.header('host')) return c.text('Request refused: it did not come from this site.', 403);
    return next();
  });
  app.use(bodyLimit({ maxSize: door === 'admin' ? 120 * 1024 * 1024 : 16 * 1024, onError: (c) => c.text('That is too large.', 413) }));
  app.use(compress());
  app.get('/healthz', (c) => c.text('ok'));
  // a hidden photo is gone for visitors, by its direct address too
  if (door === 'public') app.use('/media/*', async (c, next) => (isHidden(c.req.path.slice(7).replace(/(-[sc])?\.webp$/, '')) ? c.notFound() : next()));
  app.get('/media/:file{[0-9]+-[0-9a-f]{12}((-[sc])?\\.webp|\\.glb)}', async (c, next) => { await next(); if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable'); },
    serveStatic({ root: MEDIA, rewriteRequestPath: (p) => p.replace('/media/', '/') }));
  siteRoutes(app);
  galleryRoutes(app);
  if (door === 'public') googleRoutes(app);
  if (door === 'admin') adminRoutes(app);
  app.use('/*', serveStatic({ root: web }));
  app.notFound((c) => c.text('Nothing here.', 404));
  app.onError((e, c) => { console.error(`${new Date().toISOString()} ERROR ${door} ${c.req.method} ${JSON.stringify(c.req.path.slice(0, 120)).slice(1, -1)}`, e); return c.text('Something broke. The server log has the details.', 500); });
  return app;
}

if (process.argv[1] === import.meta.filename) {
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 3000), adminPort = Number(process.env.ADMIN_PORT ?? 3001);
  const first = prepareAdmin();
  applyAngles();
  hideNewsPhotos();
  applyContent();
  await fillSmudges();
  const servers = [serve({ fetch: build('public').fetch, port, hostname: host }), serve({ fetch: build('admin').fetch, port: adminPort, hostname: host })];
  console.log(`Site   http://localhost:${port}\nAdmin  http://localhost:${adminPort}/admin`);
  if (first) console.log(`\nYour admin password is: ${first}\nIt is shown only this once. Change it under Settings.\n`);
  const stop = () => { for (const s of servers) s.close(); const end = () => { db.close(); process.exit(0); }; Promise.all([Promise.race([flush(), new Promise((r) => setTimeout(r, 4000))]), new Promise((r) => setTimeout(r, 300))]).then(end, end); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
