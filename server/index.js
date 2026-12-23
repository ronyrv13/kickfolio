// One program, two doors. The public door serves the site. The admin door adds /admin
// and should only ever be reachable from home or over Tailscale.
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { secureHeaders } from 'hono/secure-headers';
import { MEDIA, db } from './db.js';
import { googleRoutes, prepareAdmin } from './auth.js';
import { applyAngles } from './angles.js';
import { applyContent } from './content.js';
import { siteRoutes } from './site.js';
import { fillSmudges, galleryRoutes } from './gallery.js';
import { adminRoutes } from './admin.js';

const web = join(import.meta.dirname, '../web/public');

export function build(door) {
  const app = new Hono();
  app.use(async (c, next) => { c.set('door', door); await next(); });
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
  app.get('/media/:file{[0-9]+-[0-9a-f]{12}((-[sc])?\\.webp|\\.glb)}', async (c, next) => { await next(); if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable'); },
    serveStatic({ root: MEDIA, rewriteRequestPath: (p) => p.replace('/media/', '/') }));
  siteRoutes(app);
  galleryRoutes(app);
  if (door === 'public') googleRoutes(app);
  if (door === 'admin') adminRoutes(app);
  app.use('/*', serveStatic({ root: web }));
  app.notFound((c) => c.text('Nothing here.', 404));
  app.onError((e, c) => { console.error(e); return c.text('Something broke. The server log has the details.', 500); });
  return app;
}

if (process.argv[1] === import.meta.filename) {
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 3000), adminPort = Number(process.env.ADMIN_PORT ?? 3001);
  const first = prepareAdmin();
  applyAngles();
  applyContent();
  await fillSmudges();
  const servers = [serve({ fetch: build('public').fetch, port, hostname: host }), serve({ fetch: build('admin').fetch, port: adminPort, hostname: host })];
  console.log(`Site   http://localhost:${port}\nAdmin  http://localhost:${adminPort}/admin`);
  if (first) console.log(`\nYour admin password is: ${first}\nIt is shown only this once. Change it under Settings.\n`);
  const stop = () => { for (const s of servers) s.close(); setTimeout(() => { db.close(); process.exit(0); }, 300); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
