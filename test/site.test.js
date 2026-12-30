import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import sharp from 'sharp';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'kf-test-'));
process.env.ADMIN_PASSWORD = 'correct horse battery';
process.env.GOOGLE_CLIENT_ID = 'cid'; process.env.GOOGLE_CLIENT_SECRET = 'sec';
const { build } = await import('../server/index.js');
const { all, one, run } = await import('../server/db.js');
const site = build('public'), admin = build('admin');
const O = 'http://kick.test';
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f; };
const post = (app, path, body, headers = {}) => app.request(O + path, { method: 'POST', body, headers: { origin: O, host: 'kick.test', ...headers } });
const json = (app, path, o, h) => post(app, path, JSON.stringify(o), { 'content-type': 'application/json', ...h });
const cookie = (r) => r.headers.get('set-cookie')?.split(';')[0];
let key;
before(async () => { key = cookie(await post(admin, '/admin/login', form({ password: 'correct horse battery' }))); });
const pair = { brand: 'Nike', model: 'Test Runner', nickname: '</script><b>x', sku: 'AB1234-001', colorway: 'Black/White', size_uk: '10.5', bought_month: '2026-01', price_inr: '₹76,543', status: 'owned' };

test('admin needs a session, and only exists on the admin door', async () => {
  assert.equal((await admin.request(`${O}/admin`)).status, 303);
  assert.equal((await site.request(`${O}/admin`)).status, 404);
  assert.equal((await site.request(`${O}/admin/login`)).status, 404);
  assert.ok(key);
  assert.equal((await admin.request(`${O}/admin`, { headers: { cookie: key } })).status, 200);
  assert.equal(cookie(await post(admin, '/admin/login', form({ password: 'wrong' }))), undefined);
});
test('adding a pair shows it on the site without its price', async () => {
  const r = await post(admin, '/admin/new', form(pair), { cookie: key });
  assert.match(r.headers.get('location'), /^\/admin\/shoe\/\d+\?done=/);
  const page = await (await site.request(`${O}/`)).text();
  assert.match(page, /Test Runner/);
  assert.doesNotMatch(page, /76543|76,543|price_inr|fees/);
  assert.doesNotMatch(page, /<\/script><b>x/);
});
test('the total is private, and an admin cookie does not open the public door', async () => {
  assert.equal((await site.request(`${O}/api/cost`)).status, 401);
  assert.equal((await site.request(`${O}/api/cost`, { headers: { cookie: key.replace('kf_admin', 'kf_public') } })).status, 401);
  const r = await admin.request(`${O}/api/cost`, { headers: { cookie: key } });
  assert.deepEqual(await r.json(), { total: 76543 });
});
test('no trick in the browser opens the total', async () => {
  // Changing the page only changes the page: the number is not in it, and the server decides on its own.
  const tries = [['?prices=true&role=admin&door=admin'], ['', { cookie: 'kf_public=admin; prices=true; role=admin' }], ['', { cookie: "kf_public=' OR 1=1 --" }],
    ['', { cookie: 'kf_public=undefined; kf_admin=1' }], ['', { cookie: key }], ['', { authorization: 'Bearer admin', 'x-role': 'admin', 'x-forwarded-proto': 'https', 'x-forwarded-for': '127.0.0.1', 'cf-connecting-ip': '127.0.0.1' }]];
  for (const [query, headers] of tries) { const r = await site.request(`${O}/api/cost${query}`, { headers }); assert.equal(r.status, 401); assert.doesNotMatch(await r.text(), /\d/); }
  for (const path of ['/api/cost/', '/api/cost.json', '/API/COST', '//api/cost', '/admin/../api/cost?x', '/api/pairs', '/api']) assert.doesNotMatch(await (await site.request(O + path)).text(), /76543|76,543/);
  assert.equal((await json(site, '/api/cost', { prices: true })).status, 404);
  assert.equal((await site.request(`${O}/api/cost`)).headers.get('cache-control'), 'no-store');
  // Everything the public site hands out, scripts and styles included, checked for private column names.
  const page = await (await site.request(`${O}/`)).text(), files = [...page.matchAll(/(?:src|href)="(\/[a-z]+\.(?:js|css)[^"]*)"/g)].map((m) => m[1]);
  for (const text of [page, ...await Promise.all(files.map(async (f) => (await site.request(O + f)).text()))]) assert.doesNotMatch(text, /price_inr|extra_fees|fees_pending|76543/);
});
test('an approved person sees the total until they are removed', async () => {
  const { createHash } = await import('node:crypto');
  run('INSERT INTO sessions VALUES (?, ?, ?, ?)', createHash('sha256').update('tok').digest('hex'), 'a@b.co', 'viewer', Date.now() + 1e6);
  const ask = () => site.request(`${O}/api/cost`, { headers: { cookie: 'kf_public=tok' } });
  assert.equal((await ask()).status, 401);
  await post(admin, '/admin/people', form({ email: 'A@b.co' }), { cookie: key });
  assert.equal((await ask()).status, 200);
  await post(admin, '/admin/people', form({ remove: 'a@b.co' }), { cookie: key });
  assert.equal((await ask()).status, 401);
});
// The whole Google round trip, with Google's answer faked.
async function google(email, name, to = 'cost', change = {}) {
  const go = await site.request(`${O}/auth/google?to=${encodeURIComponent(to)}`), q = new URL(go.headers.get('location')).searchParams, real = globalThis.fetch;
  const claims = { aud: 'cid', iss: 'https://accounts.google.com', nonce: q.get('nonce'), exp: Date.now() / 1000 + 60, email_verified: true, email, name, ...change };
  globalThis.fetch = async () => Response.json({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x` });
  try { const r = await site.request(`${O}/auth/callback?code=1&state=${q.get('state')}`, { headers: { cookie: cookie(go) } }); return { to: r.headers.get('location'), cookie: (r.headers.getSetCookie().find((x) => x.startsWith('kf_public=')) ?? '').split(';')[0] }; }
  finally { globalThis.fetch = real; }
}
test('anyone can sign in and ask, but only approval opens the total', async () => {
  assert.equal((await google('bad@x.co', 'B', 'cost', { nonce: 'other' })).cookie, '');
  assert.equal((await google('bad@x.co', 'B', 'cost', { email_verified: false })).cookie, '');
  assert.match((await google('e@x.co', 'E', '//evil.example')).to, /^\/\?signin=ok#cost$/);
  const me = await google('Sam@x.co', 'Sam');
  const total = () => site.request(`${O}/api/cost`, { headers: { cookie: me.cookie } });
  assert.equal((await total()).status, 401);
  assert.equal((await json(site, '/api/access', { note: 'hi' })).status, 401);
  assert.deepEqual(await (await json(site, '/api/access', { note: '<b>cousin' }, { cookie: me.cookie })).json(), { asked: 'pending' });
  assert.equal((await total()).status, 401);
  const list = await (await admin.request(`${O}/admin/people`, { headers: { cookie: key } })).text();
  assert.match(list, /sam@x\.co/); assert.match(list, /&lt;b&gt;cousin/);
  await post(admin, '/admin/people', form({ email: 'sam@x.co' }), { cookie: key });
  assert.equal((await total()).status, 200);
});
test('offers: only for pairs on sale, only signed in, only the admin reads them', async () => {
  const p = one('SELECT * FROM pairs'), save = (more) => post(admin, `/admin/shoe/${p.shoe_id}/pair/${p.id}`, form({ size_uk: p.size_uk, bought_month: p.bought_month, price_inr: p.price_inr, status: 'owned', ...more }), { cookie: key });
  const me = await google('buyer@x.co', 'Buyer', `sale-${p.id}`), h = { cookie: me.cookie };
  assert.equal(me.to, `/?signin=ok#sale-${p.id}`);
  assert.equal((await json(site, '/api/offer', { pair: p.id, name: 'B', offer: '5000' }, h)).status, 404);
  await save({ for_sale: 'on', ask_inr: '9,000', sale_note: 'Unworn' });
  assert.equal((await json(site, '/api/offer', { pair: p.id, name: 'B', offer: '5000' })).status, 401);
  for (const offer of ['-5', '1.5', 'lots', '']) assert.equal((await json(site, '/api/offer', { pair: p.id, name: 'B', offer }, h)).status, 400);
  assert.deepEqual(await (await json(site, '/api/offer', { pair: p.id, name: 'Buyer', offer: '₹6,500', note: 'Will collect', photos: 'on' }, h)).json(), { sent: { offer: 6500, name: 'Buyer', note: 'Will collect', photos: true } });
  const again = await json(site, '/api/offer', { pair: p.id, name: 'B', offer: '1' }, h);
  assert.equal(again.status, 409); assert.equal((await again.json()).sent.offer, 6500);
  assert.deepEqual(all('SELECT offer_inr AS n, note FROM offers').map((o) => ({ ...o })), [{ n: 6500, note: 'Will collect' }]);
  const page = await (await site.request(`${O}/`)).text();
  assert.match(page, /"ask":9000/); assert.doesNotMatch(page, /buyer@x|6500|Will collect|76543/);
  assert.match(await (await admin.request(`${O}/admin/offers`, { headers: { cookie: key } })).text(), /buyer@x\.co[\s\S]*Wants original photos[\s\S]*Will collect/);
  assert.equal((await site.request(`${O}/admin/offers`)).status, 404);
  await post(admin, `/admin/offers/${one('SELECT id FROM offers').id}`, form({ to: 'delete' }), { cookie: key });
  assert.equal((await json(site, '/api/offer', { pair: p.id, name: 'B', offer: '7000' }, h)).status, 200);
  await save({ gone: 'on', for_sale: 'on' });
  assert.doesNotMatch(await (await site.request(`${O}/`)).text(), /Test Runner/);
  assert.equal((await json(site, '/api/offer', { pair: p.id, name: 'B', offer: '5000' }, h)).status, 404);
  await save({});
});
test('scripts and styles carry a fingerprint, so an update shows at once', async () => {
  const page = await (await site.request(`${O}/`)).text(), links = [...page.matchAll(/(?:src|href)="(\/[a-z]+\.(?:js|css)[^"]*)"/g)].map((m) => m[1]);
  assert.equal(links.length, 3);
  for (const l of links) { assert.match(l, /\?v=[0-9a-f]{10}$/); assert.equal((await site.request(O + l)).status, 200); }
});
test('crawlers are asked to stay out, and private files are not served', async () => {
  const r = await site.request(`${O}/robots.txt`);
  assert.equal(r.status, 200); assert.match(await r.text(), /User-agent: \*\nDisallow: \/\n/);
  assert.match((await site.request(`${O}/`)).headers.get('x-robots-tag'), /noindex/);
  for (const p of ['/.env', '/package.json', '/kickfolio.db', '/media/..%2fkickfolio.db', '/server/auth.js', '/db/schema.sql', '/admin', '/admin/people']) assert.equal((await site.request(O + p)).status, 404, p);
});
test('requests from other sites are refused', async () => {
  assert.equal((await json(site, '/api/note', { note: 'hi' }, { origin: 'http://evil.test' })).status, 403);
  const r = await post(admin, '/admin/settings', form({ what: 'stock' }), { cookie: key, origin: 'http://evil.test' });
  assert.equal(r.status, 403);
});
test('notes wait for approval and are limited', async () => {
  assert.equal((await json(site, '/api/note', { name: 'Sam', note: 'Lovely wall' })).status, 200);
  assert.doesNotMatch(await (await site.request(`${O}/`)).text(), /Lovely wall/);
  await post(admin, `/admin/notes/${one('SELECT max(id) AS id FROM comments').id}`, form({ to: 'approved' }), { cookie: key });
  assert.match(await (await site.request(`${O}/`)).text(), /Lovely wall/);
  let last; for (let i = 0; i < 5; i++) last = await json(site, '/api/note', { note: 'spam' });
  assert.equal(last.status, 429);
  assert.equal((await json(site, '/api/note', { note: 'x'.repeat(1001) })).status, 400);
});
test('written content fills gaps once and never overwrites', async () => {
  const { applyContent } = await import('../server/content.js'), { mkdtempSync, writeFileSync } = await import('node:fs'), dir = mkdtempSync(join(tmpdir(), 'kf-c-'));
  writeFileSync(join(dir, 'content.json'), JSON.stringify({ shoes: [{ sku: 'AB1234-001', story: 'New story', build: 'Suede', colorway: 'Pink' }], stories: [{ slug: 'x', title: 'Mine', body: 'Hello', shoes: '', source: null }] }));
  run("UPDATE shoes SET launch_story = 'Typed by hand', build = NULL WHERE sku = 'AB1234-001'");
  applyContent(dir);
  const get = () => ({ ...one("SELECT launch_story AS s, build AS b, colorway AS c FROM shoes WHERE sku = 'AB1234-001'") });
  assert.deepEqual(get(), { s: 'Typed by hand', b: 'Suede', c: 'Black/White' });
  run("UPDATE shoes SET build = NULL WHERE sku = 'AB1234-001'"); run("DELETE FROM stories WHERE slug = 'x'"); applyContent(dir);
  assert.equal(get().b, null); assert.equal(one("SELECT 1 AS x FROM stories WHERE slug = 'x'"), undefined);
  // an entry with an id finds its shoe by slug, and works even after the first entry for that shoe
  const slug = one("SELECT slug FROM shoes WHERE sku = 'AB1234-001'").slug;
  writeFileSync(join(dir, 'content.json'), JSON.stringify({ shoes: [{ id: 'later', slug, build: 'Mesh', story: 'Later' }] })); applyContent(dir);
  assert.deepEqual(get(), { s: 'Typed by hand', b: 'Mesh', c: 'Black/White' });
  // a story edited in the file is updated, until someone edits it in the admin
  const write = (body) => { writeFileSync(join(dir, 'content.json'), JSON.stringify({ stories: [{ slug: 'y', title: 'Y', body, shoes: '', source: null }] })); applyContent(dir); return one("SELECT body FROM stories WHERE slug = 'y'").body; };
  assert.equal(write('One'), 'One'); assert.equal(write('Two'), 'Two');
  run("UPDATE stories SET body = 'By hand' WHERE slug = 'y'"); assert.equal(write('Three'), 'By hand');
});
test('one like per visitor', async () => {
  const shoe = one('SELECT id FROM shoes').id, r = await json(site, '/api/like', { shoe, on: true });
  assert.equal((await r.json()).likes, 1);
  const again = await json(site, '/api/like', { shoe, on: true }, { cookie: cookie(r) });
  assert.equal((await again.json()).likes, 1);
  assert.equal((await json(site, '/api/like', { shoe: 999, on: true })).status, 404);
});
test('uploaded photos are resized, served and stripped of location', async () => {
  const id = one('SELECT id FROM shoes').id;
  const jpg = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: 'red' } }).withExif({ IFD3: { GPSLatitude: '12/1 58/1 0/1' } }).jpeg().toBuffer();
  assert.ok((await sharp(jpg).metadata()).exif);
  const f = new FormData(); f.append('photos', new File([jpg], 'IMG_1.jpg', { type: 'image/jpeg' })); f.append('photos', new File(['nope'], 'x.jpg', { type: 'image/jpeg' }));
  assert.match((await post(admin, `/admin/shoe/${id}/photos`, f, { cookie: key })).headers.get('location'), /oops=1%20of%202/);
  const { file } = one('SELECT file FROM images'), r = await site.request(`${O}/media/${file}.webp`);
  assert.equal(r.status, 200);
  const m = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
  assert.equal(m.width, 1600); assert.equal(m.exif, undefined);
  assert.equal((await site.request(`${O}/media/../kickfolio.db`)).status, 404);
  assert.equal((await site.request(`${O}/media/%2e%2e%2fkickfolio.db`)).status, 404);
});
test('nothing an iPhone writes into a photo survives, in any of the copies', async () => {
  const id = one('SELECT id FROM shoes').id, { MEDIA } = await import('../server/db.js'), { readdirSync, readFileSync } = await import('node:fs');
  const body = Buffer.from('<svg width="900" height="600"><rect width="900" height="600" fill="#f2f2f2"/><ellipse cx="450" cy="300" rx="260" ry="118" fill="#a22"/></svg>');
  const jpg = await sharp(body).withExif({ IFD0: { Make: 'Apple', Model: 'iPhone 16 Pro Max', DateTime: '2025:01:02 03:04:05' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '12/1 58/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '77/1 35/1 0/1' } })
    .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:p="http://ns.adobe.com/photoshop/1.0/" p:City="SecretTown"/></rdf:RDF></x:xmpmeta>').jpeg().toBuffer();
  assert.match(jpg.toString('latin1'), /iPhone 16/); assert.match(jpg.toString('latin1'), /SecretTown/);
  const before = new Set(readdirSync(MEDIA)), f = new FormData(); f.append('photos', new File([jpg], 'IMG_SecretTown.jpg', { type: 'image/jpeg' }));
  await post(admin, `/admin/shoe/${id}/photos`, f, { cookie: key });
  const { id: photo } = one('SELECT max(id) AS id FROM images');
  await post(admin, `/admin/photo/${photo}/turn`, new FormData(), { cookie: key });
  const made = readdirSync(MEDIA).filter((x) => !before.has(x));
  assert.equal(made.length, 4); // large, small, no background, turned
  for (const name of made) {
    const data = readFileSync(join(MEDIA, name)), m = await sharp(data).metadata();
    for (const k of ['exif', 'xmp', 'iptc', 'tifftagPhotoshop', 'comments']) assert.equal(m[k], undefined, `${name} ${k}`);
    assert.doesNotMatch(data.toString('latin1'), /iPhone|Apple|SecretTown|2025:01|GPS/);
    assert.doesNotMatch(name, /IMG|Secret/);
  }
  assert.match(await (await site.request(`${O}/`)).text(), new RegExp(one('SELECT side FROM images WHERE id = ?', photo).side));
  await post(admin, `/admin/photo/${photo}/delete`, new FormData(), { cookie: key });
  assert.equal(readdirSync(MEDIA).filter((x) => !before.has(x)).length, 0);
});
test('iPhone HEIC photos are accepted, keep their colours and lose their details', async () => {
  const id = one('SELECT id FROM shoes').id, { MEDIA } = await import('../server/db.js'), { readdirSync, readFileSync } = await import('node:fs');
  const heic = readFileSync(join(import.meta.dirname, 'iphone.heic')), before = new Set(readdirSync(MEDIA)), f = new FormData();
  assert.match(heic.toString('latin1'), /iPhone 16/);
  f.append('photos', new File([heic], 'IMG_0001.HEIC', { type: 'image/heic' })); f.append('photos', new File([heic.subarray(0, 900)], 'broken.HEIC', { type: '' }));
  assert.match((await post(admin, `/admin/shoe/${id}/photos`, f, { cookie: key })).headers.get('location'), /oops=1%20of%202/); // the broken one is refused, the good one stays
  const { id: photo, file } = one('SELECT id, file FROM images ORDER BY id DESC LIMIT 1');
  const { data, info } = await sharp(join(MEDIA, `${file}.webp`)).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [600, 900]); // taken sideways, shown upright
  const at = (450 * info.width + 300) * info.channels; [208, 32, 32].forEach((v, k) => assert.ok(Math.abs(data[at + k] - v) < 9, `colour ${[...data.subarray(at, at + 3)]}`));
  for (const name of readdirSync(MEDIA).filter((x) => !before.has(x))) assert.doesNotMatch(readFileSync(join(MEDIA, name)).toString('latin1'), /iPhone|Apple|GPS|2025:01/);
  await post(admin, `/admin/photo/${photo}/delete`, new FormData(), { cookie: key });
});
test('a shoe on a plain background gets a copy without it, a close-up does not', async () => {
  const id = one('SELECT id FROM shoes').id;
  const shot = (left, width) => sharp({ create: { width: 900, height: 600, channels: 3, background: '#f2f2f2' } }).composite([{ input: Buffer.from(`<svg width="${width}" height="240"><ellipse cx="${width / 2}" cy="120" rx="${left ? width / 2 : width}" ry="118" fill="#a22"/></svg>`), left, top: 180 }]).png().toBuffer();
  const f = new FormData(); f.append('stock', 'on');
  f.append('photos', new File([await shot(200, 500)], 'side.png', { type: 'image/png' })); f.append('photos', new File([await shot(0, 900)], 'close.png', { type: 'image/png' }));
  await post(admin, `/admin/shoe/${id}/photos`, f, { cookie: key });
  const [close, side] = all('SELECT * FROM images ORDER BY id DESC LIMIT 2');
  assert.deepEqual([side.cut, close.cut, side.kind], [1, 0, 'stock']);
  const r = await site.request(`${O}/media/${side.file}-c.webp`), m = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
  assert.equal(m.hasAlpha, true); assert.ok(m.width < 520 && m.height < 260);
  await post(admin, `/admin/photo/${side.id}/box`, new FormData(), { cookie: key });
  assert.equal(one('SELECT in_box FROM images WHERE id = ?', side.id).in_box, 1);
  assert.match(await (await admin.request(`${O}/admin`, { headers: { cookie: key } })).text(), /id="find"/);
});
test('a 3D model is checked, served, and can be removed', async () => {
  const id = one('SELECT id FROM shoes').id;
  const glb = (json) => { const j = Buffer.from(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4)), h = Buffer.alloc(20); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(20 + j.length, 8); h.writeUInt32LE(j.length, 12); h.write('JSON', 16); return Buffer.concat([h, j]); };
  const up = async (data) => { const f = new FormData(); f.append('model', new File([data], 'shoe.glb')); return (await post(admin, `/admin/shoe/${id}/model`, f, { cookie: key })).headers.get('location'); };
  assert.match(await up(Buffer.from('<script>alert(1)</script> not a model')), /oops=/);
  assert.match(await up(glb({ asset: { version: '2.0' }, images: [{ uri: 'https://evil.example/x.png' }] })), /oops=/);
  assert.match(await up(glb({ asset: { version: '2.0' }, extensionsRequired: ['KHR_draco_mesh_compression'] })), /oops=/);
  assert.match(await up(glb({ asset: { version: '2.0' } })), /done=/);
  const name = one('SELECT model3d FROM shoes WHERE id = ?', id).model3d;
  assert.equal((await site.request(`${O}/media/${name}.glb`)).status, 200);
  await post(admin, `/admin/shoe/${id}/model/delete`, new FormData(), { cookie: key });
  assert.equal((await site.request(`${O}/media/${name}.glb`)).status, 404);
});
test('arrived moves a pair to the wall and counts its fee', async () => {
  await post(admin, '/admin/new', form({ ...pair, sku: 'CD1234-001', nickname: 'Late', status: 'on_the_way', fees_pending: 'on' }), { cookie: key });
  const { id } = one("SELECT id FROM pairs WHERE status = 'on_the_way'");
  await post(admin, `/admin/arrived/${id}`, form({ fee: '2,500' }), { cookie: key });
  assert.deepEqual({ ...one('SELECT status, extra_fees_inr AS fee, fees_pending AS p FROM pairs WHERE id = ?', id) }, { status: 'owned', fee: 2500, p: 0 });
  assert.match((await post(admin, `/admin/arrived/${id}`, form({ fee: 'lots' }), { cookie: key })).headers.get('location'), /oops=/);
});
test('password guessing is slowed down', async () => {
  let r; for (let i = 0; i < 8; i++) r = await post(admin, '/admin/login', form({ password: `guess${i}` }));
  assert.match(decodeURIComponent(r.headers.get('location')), /Too many tries/);
});
test('gallery photos open only for people who are signed in, picture by picture', async () => {
  const { DATA, MEDIA } = await import('../server/db.js'), { readdirSync, readFileSync } = await import('node:fs'), { createHash } = await import('node:crypto');
  assert.match(await (await site.request(`${O}/`)).text(), /"gallery":false/); // nothing to show yet
  const heic = readFileSync(join(import.meta.dirname, 'iphone.heic')), shoes = readdirSync(MEDIA).length, f = new FormData();
  f.append('photos', new File([heic], 'IMG_1.HEIC')); f.append('photos', new File([await sharp({ create: { width: 3000, height: 1500, channels: 3, background: 'teal' } }).jpeg().toBuffer()], 'b.jpg')); f.append('photos', new File(['nope'], 'c.jpg'));
  assert.match((await post(admin, '/admin/gallery', f, { cookie: key })).headers.get('location'), /oops=1%20of%203/);
  const [a, b] = all('SELECT * FROM gallery ORDER BY id'); assert.deepEqual([a.width, a.height, b.width, b.height], [600, 900, 1600, 800]);
  await post(admin, `/admin/gallery/${b.id}`, form({ what: 'caption', caption: 'Secret beach' }), { cookie: key }); await post(admin, `/admin/gallery/${b.id}`, form({ what: 'first' }), { cookie: key });
  // signed out: no list, no picture, no caption, no file name, whatever the address or the header
  const shut = [{}, { cookie: key }, { cookie: key.replace('kf_admin', 'kf_public') }, { cookie: 'kf_public=x' }, { cookie: 'kf_public=tok-old' }, { 'if-none-match': `"${a.file.slice(0, 12)}"` }, { authorization: 'Bearer admin' }];
  run('INSERT INTO sessions VALUES (?, ?, ?, ?)', createHash('sha256').update('tok-old').digest('hex'), 'old@b.co', 'viewer', Date.now() - 1000);
  for (const headers of shut) for (const path of ['/api/gallery', `/gallery/${a.id}/small`, `/gallery/${a.id}/large`]) { const r = await site.request(O + path, { headers }); assert.equal(r.status, 401); assert.equal(r.headers.get('cache-control'), 'no-store'); assert.doesNotMatch(await r.text(), /Secret|WEBP/); }
  for (const path of [`/media/${a.file}.webp`, `/gallery/${a.file}.webp`, `/media/../gallery/${a.file}.webp`, `/media/%2e%2e%2fgallery%2f${a.file}.webp`, `/gallery/${a.id}`, `/gallery/${a.id}/small/`, '/gallery/']) assert.ok((await site.request(O + path)).status >= 400, path);
  const page = await (await site.request(`${O}/`)).text(); assert.match(page, /"gallery":true/); assert.doesNotMatch(page, new RegExp(`Secret|${a.file}|${b.file}`));
  assert.equal(readdirSync(MEDIA).length, shoes);
  // the only trace for signed-out visitors is a dozen smeared dots
  const dots = JSON.parse(page.match(/id="data">(.*?)<\/script>/s)[1]).smudges; assert.equal(dots.length, 2);
  for (const d of dots) { assert.deepEqual(Object.keys(d), ['r', 'src']); const m = await sharp(Buffer.from(d.src.split(',')[1], 'base64')).metadata(); assert.ok(m.width <= 12 && m.height <= 12); assert.equal(m.exif, undefined); }
  // signed in with Google, with no approval needed
  const me = await google('fan@b.co', 'Fan', 'gallery'), mine = { headers: { cookie: me.cookie } }; assert.equal(me.to, '/?signin=ok#gallery');
  assert.deepEqual((await (await site.request(`${O}/api/gallery`, mine)).json()).photos.map((p) => [p.id, p.caption]), [[b.id, 'Secret beach'], [a.id, null]]);
  const r = await site.request(`${O}/gallery/${a.id}/large`, mine), bytes = Buffer.from(await r.arrayBuffer());
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/webp'); assert.match(r.headers.get('cache-control'), /private, no-cache/);
  assert.equal((await sharp(bytes).metadata()).exif, undefined); assert.doesNotMatch(bytes.toString('latin1'), /iPhone|GPS/);
  assert.equal((await site.request(`${O}/gallery/${a.id}/large`, { headers: { cookie: me.cookie, 'if-none-match': r.headers.get('etag') } })).status, 304);
  assert.equal((await site.request(`${O}/api/cost`, mine)).status, 401); // the gallery does not open the prices
  // likes and comments: signed in only, one like each, nothing shows before approval, and no email address ever leaves
  const say = (o, h, w = 'comment', app = site) => json(app, `/api/gallery/${w}`, { photo: a.id, ...o }, h), see = async (h) => (await (await site.request(`${O}/api/gallery`, { headers: h })).json()).photos.find((p) => p.id === a.id);
  const fan = { cookie: me.cookie }, two = { cookie: (await google('two@b.co', 'Two', 'gallery')).cookie };
  for (const w of ['like', 'comment']) { for (const h of [{}, { cookie: key }, { cookie: 'kf_public=x' }]) assert.equal((await say({ on: true, name: 'x', text: 'x' }, h, w)).status, 401); assert.equal((await say({ on: true, name: 'x', text: 'x' }, { cookie: key }, w, admin)).status, 401); }
  await say({ on: true }, fan, 'like'); assert.equal((await (await say({ on: true }, fan, 'like')).json()).likes, 1); assert.equal((await (await say({ on: true }, two, 'like')).json()).likes, 2);
  assert.equal((await (await say({ on: false }, two, 'like')).json()).likes, 1); assert.deepEqual([(await see(fan)).liked, (await see(two)).liked], [true, false]);
  assert.equal((await say({ photo: 9999, on: true }, fan, 'like')).status, 404); assert.equal((await say({ name: 'Fan', text: ' ' }, fan)).status, 400); assert.equal((await say({ name: 'Fan', text: 'x'.repeat(501) }, fan)).status, 400); assert.equal((await json(site, '/api/gallery/like', null, fan)).status, 404);
  await say({ name: 'Fan', text: '<b>Nice</b> wall', status: 'approved', reply: 'fake', email: 'z@z.z' }, fan);
  assert.equal((await see(fan)).comments[0].waiting, 1); assert.equal((await see(fan)).comments[0].reply, null); assert.deepEqual((await see(two)).comments, []);
  const note = one('SELECT * FROM gallery_comments'); assert.equal(note.email, 'fan@b.co');
  const desk = await (await admin.request(`${O}/admin/notes`, { headers: { cookie: key } })).text(); assert.match(desk, /&lt;b&gt;Nice/); assert.doesNotMatch(desk, /<b>Nice/);
  assert.equal((await post(site, `/admin/comment/${note.id}`, form({ to: 'approved' }), fan)).status, 404);
  await post(admin, `/admin/comment/${note.id}`, form({ to: 'approved', reply: 'Thank you' }), { cookie: key });
  const seen = await see(two); assert.deepEqual([seen.comments[0].body, seen.comments[0].reply], ['<b>Nice</b> wall', 'Thank you']); assert.doesNotMatch(JSON.stringify(seen), /@b\.co/);
  await post(admin, `/admin/comment/${note.id}`, form({ to: 'rejected', reply: 'Thank you' }), { cookie: key }); assert.deepEqual((await see(two)).comments, []); assert.deepEqual((await see(fan)).comments, []);
  await post(site, '/auth/out', '', { cookie: me.cookie }); assert.equal((await site.request(`${O}/gallery/${a.id}/large`, mine)).status, 401);
  for (const p of [a, b]) await post(admin, `/admin/gallery/${p.id}`, form({ what: 'delete' }), { cookie: key });
  assert.equal(readdirSync(join(DATA, 'gallery')).length, 0); assert.equal(one('SELECT (SELECT count(*) FROM gallery_likes) + (SELECT count(*) FROM gallery_comments) AS n').n, 0);
});
test('the privacy page is public and linked from the site', async () => {
  const r = await site.request(`${O}/privacy`); assert.equal(r.status, 200); assert.match(await r.text(), /<h1>Privacy<\/h1>/);
  const home = await (await site.request(`${O}/`)).text(); assert.match(home, /href="\/privacy"/); assert.match(home, /not connected to, sponsored by or approved by/);
});
test('the counter does not share a style name with the hidden shoelace', async () => {
  const { readFileSync } = await import('node:fs'), read = (f) => readFileSync(join(import.meta.dirname, '../web', f), 'utf8');
  const look = read('src/flip.js').match(/look = '([\w-]+)'/)[1], laces = [...read('src/lace.js').matchAll(/'(lace[\w -]*)'/g)].flatMap((m) => m[1].split(' '));
  assert.ok(laces.includes('lace')); assert.ok(!laces.includes(look));
});
test('Telegram hears about visitors, without email addresses, and never logs the token', async (t) => {
  const { flush } = await import('../server/notify.js'), real = globalThis.fetch, sent = [], logs = []; let answer = 200;
  const p = one('SELECT p.*, s.id AS shoe FROM pairs p JOIN shoes s ON s.id = p.shoe_id'), me = await google('tele@x.co', 'Tele'), h = { cookie: me.cookie, 'cf-connecting-ip': '9.9.9.9' };
  run('DELETE FROM offers'); run('UPDATE pairs SET for_sale = 1, gone = 0, ask_inr = 9000 WHERE id = ?', p.id);
  run("INSERT INTO gallery (file, caption, width, height) VALUES ('t', 'Rain', 1, 1)"); const photo = one("SELECT id FROM gallery WHERE file = 't'").id;
  t.mock.method(console, 'error', (...a) => logs.push(a.join(' ')));
  globalThis.fetch = async (url, o) => { sent.push({ url: String(url), ...JSON.parse(o.body) }); if (answer === 0) throw new Error(`failed ${url}`); return new Response('{}', { status: answer }); };
  try {
    await json(site, '/api/like', { shoe: p.shoe, on: true }); await flush(); assert.equal(sent.length, 0); // switched off without the two settings
    process.env.TELEGRAM_BOT_TOKEN = '1:SECRET'; process.env.TELEGRAM_CHAT_ID = '42';
    const liked = await json(site, '/api/like', { shoe: p.shoe, on: true }); await json(site, '/api/like', { shoe: p.shoe, on: true }, { cookie: cookie(liked) });
    await json(site, '/api/like', { shoe: p.shoe, on: true }, h);
    assert.equal((await json(site, '/api/offer', { pair: p.id, name: 'Tele', offer: '7000', note: '<b>hello' }, h)).status, 200);
    assert.equal((await json(site, '/api/offer', { pair: p.id, name: 'Tele', offer: '1' }, h)).status, 409);
    assert.equal((await json(site, '/api/access', { note: 'please' }, h)).status, 200); await json(site, '/api/access', { note: 'please' }, h);
    assert.equal((await json(site, '/api/gallery/like', { photo, on: true }, h)).status, 200);
    assert.equal((await json(site, '/api/gallery/comment', { photo, name: 'Tele', text: 'Nice' }, h)).status, 200);
    await json(admin, '/api/like', { shoe: p.shoe, on: true }); // Rony, through the admin door
    await flush(); assert.equal(sent.length, 1);
    const [m] = sent; assert.equal(m.chat_id, '42'); assert.equal(m.parse_mode, 'HTML');
    for (const x of [/^👋 Hello Rony, this is Kickfolio\.\n\n/, /Tele made an offer on a pair/, /• <b>Offer:<\/b> ₹7,000\n• <b>Your price:<\/b> ₹9,000/, /<b>Message:<\/b> &lt;b&gt;hello/, /Tele asks to see what/, /Tele commented on one[\s\S]*<b>Photo:<\/b> Rain\n/, /<b>3 new likes<\/b>\n• <b>Test Runner.*<\/b>\n   from Tele and a visitor who is not signed in\n• <b>Gallery photo “Rain”<\/b>\n   from Tele$/]) assert.match(m.text, x);
    assert.equal(m.text.match(/New offer/g).length, 1); assert.equal(m.text.match(/asks to see/g).length, 1); assert.equal(m.text.replace(/<\/?b>/g, '').match(/[<>]/), null);
    assert.doesNotMatch(m.text, /@x\.co/); assert.doesNotMatch(m.text, new RegExp(Number(p.price_inr).toLocaleString('en-IN')));
    answer = 0; await json(site, '/api/like', { shoe: p.shoe, on: true }); await flush(); answer = 200; await flush(); // kept while Telegram is away
    assert.equal(sent.length, 3); assert.equal(sent[2].text, sent[1].text);
    const { tell, tellLike } = await import('../server/notify.js'), visitor = { get: () => 'public' }; // a flood still fits, with nothing cut in half
    for (let i = 0; i < 30; i++) { tell(visitor, 'New offer', '&'.repeat(300), [['Name', '<'.repeat(80)], ['Message', '>'.repeat(900)]], 'Look'); for (let k = 0; k < 7; k++) tellLike(visitor, `${i}${'&'.repeat(90)}`, `${k}${'<'.repeat(90)}`); }
    await flush(); const big = sent.at(-1).text, shown = big.replace(/<\/?b>/g, '').replace(/&(amp|lt|gt);/g, '.');
    assert.ok(shown.length < 4096, String(shown.length)); assert.doesNotMatch(shown, /[<>&]/); assert.match(big, /And \d+ more\. Open the admin/); assert.match(big, /• and \d+ more$/); assert.equal(big.match(/<b>/g).length, big.match(/<\/b>/g).length);
    answer = 401; const r = await post(admin, '/admin/settings', form({ what: 'telegram' }), { cookie: key }); assert.match(decodeURIComponent(r.headers.get('location')), /oops=Telegram refused the token/);
    answer = 200; assert.match((await post(admin, '/admin/settings', form({ what: 'telegram' }), { cookie: key })).headers.get('location'), /done=Sent/);
    assert.ok(logs.length); assert.doesNotMatch(logs.join(), /SECRET/);
    assert.doesNotMatch(await (await admin.request(`${O}/admin/settings`, { headers: { cookie: key } })).text(), /SECRET/);
  } finally { globalThis.fetch = real; delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_CHAT_ID; run('DELETE FROM gallery WHERE id = ?', photo); }
});
test('the app log has a line per action and nothing private', async (t) => {
  const lines = []; t.mock.method(console, 'log', (...a) => lines.push(a.join(' ')));
  await site.request(`${O}/?q=secret`); assert.equal(lines.length, 0);
  await json(site, '/api/like?q=secret', { shoe: one('SELECT id FROM shoes').id, on: true });
  await json(site, '/api/note', { name: 'Zelda', note: 'private words' }, { 'cf-connecting-ip': '8.8.8.8' });
  await google('log@x.co', 'Zelda'); await site.request(`${O}/x%0Afake`, { method: 'POST', headers: { origin: O, host: 'kick.test' } });
  const all = lines.join('\n'); assert.equal(lines.length, 4); assert.equal(all.split('\n').length, 4);
  assert.match(lines[0], /^\S+Z public POST \/api\/like 200 \d+ms$/); assert.match(all, /public GET \/auth\/callback 302/);
  assert.doesNotMatch(all, /secret|Zelda|private|@|code=/);
});
test('an unexpected error is logged with its time, page and cause, and the visitor sees no details', async (t) => {
  const { db } = await import('../server/db.js'), logs = []; t.mock.method(console, 'error', (...a) => logs.push(a.map((x) => x?.stack ?? String(x)).join(' ')));
  db.exec('ALTER TABLE stories RENAME TO stories_gone');
  try {
    const r = await site.request(`${O}/?q=secret`); assert.equal(r.status, 500); assert.doesNotMatch(await r.text(), /stories|SQL|\.js/);
    assert.equal(logs.length, 1); assert.match(logs[0], /^\S+Z ERROR public GET \/ Error: no such table: [\s\S]*server\/db\.js/); assert.doesNotMatch(logs[0], /secret/);
  } finally { db.exec('ALTER TABLE stories_gone RENAME TO stories'); }
  assert.equal((await site.request(`${O}/`)).status, 200);
});
test('no two parts of the page share a name', async () => {
  const { readFileSync } = await import('node:fs'), page = readFileSync(join(import.meta.dirname, '../web/index.html'), 'utf8'), ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), []);
  const css = readFileSync(join(import.meta.dirname, '../web/public/site.css'), 'utf8').split('@media')[0], own = [...css.matchAll(/^\.([\w-]+) \{[^\n]*position: absolute/gm)].map((m) => m[1]);
  assert.deepEqual(own.filter((x, i) => own.indexOf(x) !== i), []); // a second, unrelated rule for the same class
});
test('everything that moves listens to fingers too', async () => {
  const { readFileSync, readdirSync } = await import('node:fs'), dir = join(import.meta.dirname, '../web/src');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js') && x !== 'stir.js')) assert.doesNotMatch(readFileSync(join(dir, f), 'utf8'), /pointerType !== 'mouse'\) return|pointer: fine/, f);
  assert.match(readFileSync(join(dir, 'stir.js'), 'utf8'), /touchmove[\s\S]*passive: true/); // passive, so the page still scrolls
});
test('news photos are hidden once, everywhere, and can be shown again', async () => {
  const { hideNewsPhotos, MEDIA } = await import('../server/db.js'), { writeFileSync } = await import('node:fs'), shoe = one('SELECT id FROM shoes').id, name = `${shoe}-abcdefabcdef`, side = `${shoe}-abcdefabcde0`;
  run("UPDATE images SET kind = 'stock' WHERE shoe_id = ?", shoe); // stock photos show in the grid only when there are none of mine
  for (const n of [name, `${name}-s`, `${side}-c`]) writeFileSync(join(MEDIA, `${n}.webp`), 'x');
  run("INSERT INTO images (shoe_id, file, kind, credit, cut, side) VALUES (?, ?, 'stock', 'https://sneakernews.com/a/', 1, ?)", shoe, name, side);
  const { id } = one('SELECT id FROM images WHERE file = ?', name), urls = [name, `${name}-s`, `${side}-c`].map((n) => `${O}/media/${n}.webp`), state = async (app) => Promise.all(urls.map(async (u) => (await app.request(u)).status)), page = async () => (await site.request(`${O}/`)).text();
  assert.deepEqual(await state(site), [200, 200, 200]); assert.ok((await page()).includes(name));
  hideNewsPhotos(); assert.deepEqual(await state(site), [404, 404, 404]); assert.deepEqual(await state(admin), [200, 200, 200]);
  const html = await page(); assert.ok(!html.includes(name) && !html.includes(side));
  await post(admin, `/admin/photo/${id}/hide`, form({}), { cookie: key }); assert.deepEqual(await state(site), [200, 200, 200]);
  hideNewsPhotos(); assert.deepEqual(await state(site), [200, 200, 200]); // a restart does not undo Rony's choice
  await post(admin, `/admin/photo/${id}/delete`, form({}), { cookie: key });
});
test('the wall is made of files that are served, and painting leaves up-and-down swipes to the page', async () => {
  const { readFileSync } = await import('node:fs'), css = readFileSync(join(import.meta.dirname, '../web/public/site.css'), 'utf8'), nginx = readFileSync(join(import.meta.dirname, '../docker/nginx.conf'), 'utf8');
  for (const [, u] of css.matchAll(/url\("(\/[^"]+)"\)/g)) { assert.equal((await site.request(O + u)).status, 200, u); assert.match(nginx.match(/~\* \\\.\(([^)]+)\)\$/)[1], new RegExp(`\\b${u.split('.').pop()}\\b`)); }
  assert.match(css, /\.pin \{ touch-action: pan-y/);
});

test('story photos are picked in the admin, only from the shoes named on it', async () => {
  const pic = one('SELECT i.file, s.sku FROM images i JOIN shoes s ON s.id = i.shoe_id WHERE s.sku IS NOT NULL AND i.hidden = 0');
  run("INSERT INTO stories (slug, title, body, shoes, published) VALUES ('pick', 'Pick', 'x', ?, 1)", pic.sku);
  const id = one("SELECT id FROM stories WHERE slug = 'pick'").id, photos = () => one('SELECT photos FROM stories WHERE id = ?', id).photos;
  assert.match(await (await admin.request(O + '/admin/stories', { headers: { cookie: key, host: 'kick.test' } })).text(), /name="photo" value=/);
  const save = (more) => post(admin, '/admin/stories', form({ id, title: 'Pick', body: 'x', shoes: pic.sku, published: 'on', ...more }), { cookie: key });
  await save({ picker: 1, photo: pic.file }); assert.equal(photos(), pic.file);
  await save({}); assert.equal(photos(), pic.file); // a form without the picker leaves them alone
  await save({ picker: 1, photo: '../secret' }); assert.equal(photos(), null);
});

test('every photo of a shoe reaches the site, not just the first few', async () => {
  const { publicData } = await import('../server/db.js');
  const shoe = publicData().pairs[0].shoe;
  for (let i = 0; i < 12; i++) run("INSERT INTO images (shoe_id, file, position, kind) VALUES (?, ?, ?, 'own')", shoe, `many-${i}`, 100 + i);
  const sent = publicData().pairs.find((p) => p.shoe === shoe).images;
  assert.equal(sent.filter((f) => f.startsWith('many-')).length, 12);
  run("DELETE FROM images WHERE file LIKE 'many-%'");
});

test('a story with no shoe can have its own uploaded picture', async () => {
  run("INSERT INTO stories (slug, title, body, shoes, published) VALUES ('noshoe', 'No shoe', 'x', '', 1)");
  const id = one("SELECT id FROM stories WHERE slug = 'noshoe'").id, row = () => one('SELECT own, photos FROM stories WHERE id = ?', id);
  const f = new FormData(); f.append('photos', new File([await sharp({ create: { width: 40, height: 30, channels: 3, background: '#888' } }).jpeg().toBuffer()], 'a.jpg'));
  await post(admin, `/admin/stories/${id}/photos`, f, { cookie: key });
  const name = row().own; assert.equal(row().photos, name);
  assert.equal((await site.request(`${O}/media/${name}.webp`, { headers: { host: 'kick.test' } })).status, 200);
  await post(admin, `/admin/stories/${id}/photos/delete`, form({ file: name }), { cookie: key });
  assert.equal(row().own, null); assert.equal(row().photos, null);
  assert.equal((await site.request(`${O}/media/${name}.webp`, { headers: { host: 'kick.test' } })).status, 404);
});

test('any photo can be chosen for the box and the sale line, cut-out or not', async () => {
  const { publicData } = await import('../server/db.js');
  const shoe = publicData().pairs[0].shoe, of = () => publicData().pairs.find((p) => p.shoe === shoe);
  run("INSERT INTO images (shoe_id, file, position, kind) VALUES (?, 'whole', 200, 'own')", shoe);
  await post(admin, `/admin/photo/${one("SELECT id FROM images WHERE file = 'whole'").id}/box`, new FormData(), { cookie: key });
  assert.equal(of().cut, null); assert.equal(of().face, 'whole');
  run("DELETE FROM images WHERE file = 'whole'");
});

test('one photo of mine takes the stock ones out of the grid, but not out of the box', async () => {
  const { publicData } = await import('../server/db.js');
  const shoe = publicData().pairs[0].shoe, of = () => publicData().pairs.find((p) => p.shoe === shoe);
  run('DELETE FROM images WHERE shoe_id = ?', shoe);
  run("INSERT INTO images (shoe_id, file, position, kind, cut) VALUES (?, 'shop', 0, 'stock', 1)", shoe);
  assert.deepEqual(of().images, ['shop']);
  run("INSERT INTO images (shoe_id, file, position, kind) VALUES (?, 'own-one', 1, 'own')", shoe);
  assert.deepEqual(of().images, ['own-one']); assert.equal(of().cut, 'shop');
  run('DELETE FROM images WHERE shoe_id = ?', shoe);
});
