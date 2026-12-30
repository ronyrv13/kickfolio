import { asset } from './assets.js';
import { html, raw } from 'hono/html';
import { all, cost, one, run, setSetting, setting, tx } from './db.js';
import { checkAdmin, dropAdminSessions, ip, limited, members, session, setAdminPassword, signIn, signOut } from './auth.js';
import { addToGallery, dropFromGallery, gallery } from './gallery.js';
import { telegramReady, tryTelegram } from './notify.js';
import { addPhoto, boxPhoto, dropModel, firstPhoto, removePhoto, savePicture, dropPicture, setModel, turnPhoto } from './photos.js';
import { codeOk, download, lookup } from './lookup.js';

const inr = (n) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;
const text = (v, max = 4000) => { const s = String(v ?? '').trim().slice(0, max); return s || null; };
const colour = (v) => (/^#[0-9a-f]{6}$/i.test(v ?? '') ? v : null);
const money = (v) => { const s = String(v ?? '').replace(/[₹,\s]/g, ''); if (!s) return null; const n = Number(s); if (!Number.isInteger(n) || n < 0 || n > 1e8) throw new Oops('Use whole rupees for money, like 17600.'); return n; };
class Oops extends Error {}
const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f’']/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const [CSS, MONEY, JS] = ['/admin.css', '/money.js', '/admin.js'].map(asset);
const waiting = () => ({
  '/admin/offers': one("SELECT count(*) AS n FROM offers WHERE status = 'new'").n, '/admin/notes': one("SELECT (SELECT count(*) FROM comments WHERE status = 'pending') + (SELECT count(*) FROM gallery_comments WHERE status = 'pending') AS n").n,
  '/admin/people': one("SELECT count(*) AS n FROM access_requests WHERE status = 'pending'").n });
const shell = (c, title, body, tab, news = tab === null ? {} : waiting()) => c.html(html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}, Kickfolio admin</title><link rel="stylesheet" href="${CSS}"></head><body>
<header><a class="mark" href="/admin">Kickfolio admin</a>${tab === null ? '' : html`<nav>${[['/admin', 'Pairs'], ['/admin/new', 'Add a pair'], ['/admin/offers', 'Offers'], ['/admin/notes', 'Notes'], ['/admin/stories', 'Stories'], ['/admin/gallery', 'Gallery'], ['/admin/people', 'Who sees prices'], ['/admin/settings', 'Settings']].map(([h, t]) => html`<a href="${h}" ${tab === t ? raw('aria-current="page"') : ''}>${t}${news[h] ? html` <b class="news">${news[h]}</b>` : ''}</a>`)}<a href="/">View site</a></nav>`}</header>
<main>${c.req.query('done') ? html`<p class="done" role="status">${c.req.query('done')}</p>` : ''}${c.req.query('oops') ? html`<p class="oops" role="alert">${c.req.query('oops')}</p>` : ''}<h1>${title}</h1>${body}</main><script src="${MONEY}"></script><script src="${JS}"></script></body></html>`);
const back = (c, to, key, message) => c.redirect(`${to}?${key}=${encodeURIComponent(message)}`, 303);

const rupees = (n) => (n === null || n === undefined ? '' : inr(n));
const field = (label, name, value, extra = '', hint = '') => html`<label>${label}<input name="${name}" value="${value ?? ''}" ${raw(extra)}>${hint ? html`<small>${hint}</small>` : ''}</label>`;
const area = (label, name, value, hint = '', rows = 4) => html`<label class="wide">${label}<textarea name="${name}" rows="${rows}">${value ?? ''}</textarea>${hint ? html`<small>${hint}</small>` : ''}</label>`;

function shoeFields(s = {}, collab = '') {
  return html`${field('Brand', 'brand', s.brand, 'required list="brands" maxlength="40"')}${field('Model', 'model', s.model, 'required maxlength="80"', 'For example Air Jordan 4 Retro')}
  ${field('Nickname', 'nickname', s.nickname, 'maxlength="80"', 'For example Black Cat')}${field('Style code', 'sku', s.sku, 'maxlength="40"')}
  ${field('Colorway', 'colorway', s.colorway, 'maxlength="160"', 'Split colours with /. The box is painted from these.')}${field('Made with', 'collab', collab, 'maxlength="160"', 'Collaborators, separated by commas')}
  <label>Release type<select name="release_type">${[['', 'Not sure'], ['gr', 'General release'], ['limited', 'Limited'], ['collab', 'Collaboration']].map(([v, t]) => html`<option value="${v}" ${(s.release_type ?? '') === v ? 'selected' : ''}>${t}</option>`)}</select></label>
  ${field('Released on', 'released_on', s.released_on, 'type="date"')}${field('Designers', 'designers', s.designers, 'maxlength="160"')}
  ${field('Holy grail rank', 'grail_rank', s.grail_rank, 'type="number" min="1" max="10"', '1 to 10. Empty means not a grail.')}
  <fieldset class="wide"><legend>Box colours</legend><label class="check"><input type="checkbox" name="own_box" ${s.box_main ? 'checked' : ''}> Choose them myself</label>
  <label>Box<input type="color" name="box_main" value="${s.box_main ?? '#f2611c'}"></label><label>Lid<input type="color" name="box_lid" value="${s.box_lid ?? '#f2611c'}"></label></fieldset>
  ${area('Why it exists', 'launch_story', s.launch_story, 'The launch story, in your own words.')}${area('What it is made of', 'build', s.build, 'Upper, cushioning, sole and special details.', 3)}${area('Where the facts came from', 'source_urls', s.source_urls, 'One web address per line.', 2)}`;
}
const pairFields = (p = {}) => html`${field('Size (UK)', 'size_uk', p.size_uk, 'required type="number" step="0.5" min="3" max="16"')}${field('Month bought', 'bought_month', p.bought_month, 'required type="month"')}
  ${field('Bought from', 'bought_from', p.bought_from, 'maxlength="80" list="shops"')}${field('Price paid', 'price_inr', rupees(p.price_inr), 'required class="money" inputmode="numeric" autocomplete="off"', 'Private.')}
  ${field('Forwarder fee', 'extra_fees_inr', rupees(p.extra_fees_inr), 'class="money" inputmode="numeric" autocomplete="off"', 'Private.')}
  <label class="check"><input type="checkbox" name="via_forwarder" ${p.via_forwarder ? 'checked' : ''}> Came through a freight forwarder</label>
  <label class="check"><input type="checkbox" name="fees_pending" ${p.fees_pending ? 'checked' : ''}> Fee still to come</label>
  <label>Where is it?<select name="status"><option value="owned" ${p.status !== 'on_the_way' ? 'selected' : ''}>With me</option><option value="on_the_way" ${p.status === 'on_the_way' ? 'selected' : ''}>On the way</option></select></label>
  <fieldset class="wide"><legend>Selling</legend><label class="check"><input type="checkbox" name="for_sale" ${p.for_sale ? 'checked' : ''}> This pair is for sale</label>
  <label>Asking price<input name="ask_inr" class="money" value="${rupees(p.ask_inr)}" inputmode="numeric" autocomplete="off"><small>Everyone sees it. Empty means "make an offer".</small></label>
  <label>Condition<input name="sale_note" value="${p.sale_note ?? ''}" maxlength="160" placeholder="Unworn, with box"><small>Everyone sees it.</small></label>
  <label class="check"><input type="checkbox" name="gone" ${p.gone ? 'checked' : ''}> Sold. Take it off the wall</label></fieldset>`;
const lists = () => html`<datalist id="brands">${all('SELECT DISTINCT brand FROM shoes ORDER BY brand').map((b) => html`<option value="${b.brand}">`)}</datalist><datalist id="shops">${all('SELECT DISTINCT bought_from AS s FROM pairs WHERE bought_from IS NOT NULL ORDER BY 1').map((b) => html`<option value="${b.s}">`)}</datalist>`;

function saveShoe(f, id) {
  const brand = text(f.brand, 40), model = text(f.model, 80);
  if (!brand || !model) throw new Oops('Brand and model are needed.');
  const sku = text(f.sku, 40), rank = f.grail_rank ? Number(f.grail_rank) : null;
  if (rank !== null && !(Number.isInteger(rank) && rank >= 1 && rank <= 10)) throw new Oops('Grail rank goes from 1 to 10.');
  if (sku && one('SELECT id FROM shoes WHERE sku = ? AND id IS NOT ?', sku, id ?? null)) throw new Oops(`You already have ${sku}. Open that shoe and add another size there.`);
  const sources = (text(f.source_urls) ?? '').split(/\s+/).filter((u) => /^https:\/\//.test(u)).join('\n') || null;
  const own = Boolean(f.own_box);
  const v = [brand, model, text(f.nickname, 80), sku, text(f.colorway, 160), ['gr', 'limited', 'collab'].includes(f.release_type) ? f.release_type : null, /^\d{4}-\d\d-\d\d$/.test(f.released_on ?? '') ? f.released_on : null,
    text(f.designers, 160), text(f.launch_story), sources, rank, own ? colour(f.box_main) : null, own ? colour(f.box_lid) : null, text(f.build)];
  if (rank) run('UPDATE shoes SET grail_rank = NULL WHERE grail_rank = ? AND id IS NOT ?', rank, id ?? null);
  if (id) run('UPDATE shoes SET brand=?, model=?, nickname=?, sku=?, colorway=?, release_type=?, released_on=?, designers=?, launch_story=?, source_urls=?, grail_rank=?, box_main=?, box_lid=?, build=? WHERE id=?', ...v, id);
  else {
    const base = slugify([brand === 'Jordan' ? '' : brand, model, text(f.nickname, 80)].filter(Boolean).join(' ')) || 'pair';
    let slug = base; for (let i = 2; one('SELECT 1 AS x FROM shoes WHERE slug = ?', slug); i++) slug = `${base}-${i}`;
    id = Number(run('INSERT INTO shoes (brand, model, nickname, sku, colorway, release_type, released_on, designers, launch_story, source_urls, grail_rank, box_main, box_lid, build, slug) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ...v, slug).lastInsertRowid);
  }
  run('DELETE FROM collaborators WHERE shoe_id = ?', id);
  for (const n of new Set((text(f.collab, 160) ?? '').split(',').map((x) => x.trim()).filter(Boolean))) run('INSERT INTO collaborators VALUES (?, ?)', id, n);
  return id;
}
function savePair(f, shoe, id) {
  const size = Number(f.size_uk);
  if (!(size >= 3 && size <= 16)) throw new Oops('Check the size.');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(f.bought_month ?? '')) throw new Oops('Pick the month you bought it.');
  const price = money(f.price_inr); if (price === null) throw new Oops('Add the price you paid.');
  const v = [size, f.bought_month, text(f.bought_from, 80), f.via_forwarder ? 1 : 0, price, money(f.extra_fees_inr), f.fees_pending ? 1 : 0, f.status === 'on_the_way' ? 'on_the_way' : 'owned',
    f.for_sale && !f.gone ? 1 : 0, money(f.ask_inr) || null, text(f.sale_note, 160), f.gone ? 1 : 0];
  if (id) run('UPDATE pairs SET size_uk=?, bought_month=?, bought_from=?, via_forwarder=?, price_inr=?, extra_fees_inr=?, fees_pending=?, status=?, for_sale=?, ask_inr=?, sale_note=?, gone=? WHERE id=? AND shoe_id=?', ...v, id, shoe);
  else run('INSERT INTO pairs (size_uk, bought_month, bought_from, via_forwarder, price_inr, extra_fees_inr, fees_pending, status, for_sale, ask_inr, sale_note, gone, shoe_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', ...v, shoe);
}

export function adminRoutes(app) {
  app.get('/admin/login', (c) => shell(c, 'Sign in', html`<form method="post" class="narrow"><label>Password<input type="password" name="password" required autofocus autocomplete="current-password"></label><button>Sign in</button></form>`, null));
  app.post('/admin/login', async (c) => {
    if (limited(`login ${ip(c)}`, 6, 900_000)) return back(c, '/admin/login', 'oops', 'Too many tries. Wait 15 minutes.');
    const { password } = await c.req.parseBody();
    if (!checkAdmin(String(password ?? ''))) return back(c, '/admin/login', 'oops', 'That password is not right.');
    signIn(c, 'admin', 'admin', 14);
    return c.redirect('/admin', 303);
  });
  app.use('/admin/*', guard); app.use('/admin', guard);
  async function guard(c, next) {
    if (c.req.path === '/admin/login') return next();
    if (!session(c)) return c.redirect('/admin/login', 303);
    c.header('Cache-Control', 'no-store');
    try { await next(); } catch (e) { if (e instanceof Oops) return; throw e; }
  }
  // Form mistakes go back to the page they came from with a plain message.
  const post = (path, work) => app.post(path, async (c) => {
    try { return await work(c, await c.req.parseBody({ all: true })); }
    catch (e) { if (!(e instanceof Oops)) throw e; let to = '/admin'; try { to = new URL(c.req.header('referer')).pathname; } catch {} return back(c, to, 'oops', e.message); }
  });

  app.get('/admin', (c) => {
    const rows = all(`SELECT p.*, s.brand, s.model, s.nickname, s.sku, s.grail_rank, (SELECT group_concat(name, ' ') FROM collaborators c WHERE c.shoe_id = s.id) AS collab, (SELECT count(*) FROM images i WHERE i.shoe_id = s.id) AS photos, (SELECT file FROM images i WHERE i.shoe_id = s.id ORDER BY kind = 'own' DESC, position, id LIMIT 1) AS file
      FROM pairs p JOIN shoes s ON s.id = p.shoe_id ORDER BY p.bought_month DESC, p.id DESC`);
    const t = cost(), wait = rows.filter((r) => r.status === 'on_the_way' && !r.gone), sold = rows.filter((r) => r.gone).length, notes = one("SELECT count(*) AS n FROM comments WHERE status = 'pending'").n;
    return shell(c, 'Pairs', html`<p class="sum"><b>${rows.length - wait.length - sold}</b> with you,${sold ? html` <b>${sold}</b> sold,` : ''} <b>${wait.length}</b> on the way, <b>${inr(t.total)}</b> spent${t.pending ? ` with ${t.pending} fees still to come` : ''}. ${notes ? html`<a href="/admin/notes">${notes} notes to read</a>` : ''}</p>
    <div class="search" role="search"><label for="find">Find a pair</label><input id="find" type="search" placeholder="Nathan Bell, Jordan 4, DM1610, Superkicks" autocomplete="off" autofocus><label class="check"><input type="checkbox" id="few"> Needs photos</label><p id="found" role="status"></p></div>
    ${wait.length ? html`<section id="wait"><h2>On the way</h2><ul class="wait">${wait.map((r) => html`<li><a href="/admin/shoe/${r.shoe_id}">${r.model} ${r.nickname ?? ''}</a><form method="post" action="/admin/arrived/${r.id}"><label>Forwarder fee<input name="fee" class="money" inputmode="numeric" autocomplete="off" value="${rupees(r.extra_fees_inr)}" placeholder="Leave empty if not known yet"></label><button>Arrived</button></form></li>`)}</ul></section>` : ''}
    <h2>All pairs</h2>
    <ul class="pairs">${rows.map((r) => html`<li data-photos="${r.photos}" data-find="${[r.brand, r.model, r.nickname, r.sku, r.collab, r.bought_from, r.bought_month, r.grail_rank ? 'grail' : '', r.gone ? 'sold' : r.for_sale ? 'for sale' : ''].filter(Boolean).join(' ')}"><a href="/admin/shoe/${r.shoe_id}">
      ${r.file ? html`<img src="/media/${r.file}-s.webp" alt="" loading="lazy">` : html`<span class="none">No photo</span>`}
      <span><strong>${r.model} ${r.nickname ?? ''}</strong>${r.gone ? html`<b class="flag">Sold</b>` : r.for_sale ? html`<b class="flag">For sale</b>` : ''}<small>${r.sku ?? 'No style code'}</small><small>UK ${r.size_uk}, ${r.bought_month}${r.bought_from ? `, ${r.bought_from}` : ''}</small><small>${inr(r.price_inr + (r.extra_fees_inr ?? 0))}${r.grail_rank ? `, grail ${r.grail_rank}` : ''}, <span class="${r.photos < 2 ? 'low' : ''}">${r.photos} photos</span></small></span></a></li>`)}</ul>`, 'Pairs');
  });
  post('/admin/arrived/:id', (c, f) => {
    const fee = money(f.fee);
    run("UPDATE pairs SET status = 'owned', extra_fees_inr = ?, fees_pending = ? WHERE id = ?", fee, fee === null ? 1 : 0, Number(c.req.param('id')));
    return back(c, '/admin', 'done', fee === null ? 'It is on the wall. Add the fee when you know it.' : 'It is on the wall and the fee is counted.');
  });

  app.get('/admin/new', async (c) => {
    const code = (c.req.query('code') ?? '').trim();
    const hit = code && codeOk(code) ? await lookup(code) : null;
    return shell(c, 'Add a pair', html`<form method="get" class="inline"><label>Style code<input name="code" value="${code}" required placeholder="FV5029-010"></label><button>Look it up</button></form>
    ${code ? (hit ? html`<p class="found">Found: <a href="${hit.page}" rel="noreferrer">${hit.title}</a>, with ${hit.images.length} photos. Check it is the right shoe, then fill in the names below.</p>` : html`<p class="found">No shop had that code. You can still add it by hand.</p>`) : ''}
    <form method="post" class="grid">${lists()}<h2>The shoe</h2>${shoeFields({ sku: code, brand: /jordan/i.test(hit?.title ?? '') ? 'Jordan' : ['Nike', 'adidas', 'Asics', 'New Balance', 'Saucony'].find((b) => new RegExp(b, 'i').test(hit?.title ?? '')) })}<h2>Your pair</h2>${pairFields()}
    ${hit?.images.length ? html`<label class="check wide"><input type="checkbox" name="stock" checked> Use the ${hit.images.length} stock photos found</label>` : ''}<button>Add this pair</button></form>`, 'Add a pair');
  });
  post('/admin/new', async (c, f) => {
    const id = tx(() => { const s = saveShoe(f); savePair(f, s); return s; });
    let got = 0;
    if (f.stock && f.sku && codeOk(String(f.sku))) {
      const hit = await lookup(String(f.sku));
      for (const u of hit?.images ?? []) try { await addPhoto(id, await download(u), { kind: 'stock', credit: hit.page }); got++; } catch (e) { console.error('stock photo:', e.message); }
    }
    return back(c, `/admin/shoe/${id}`, 'done', `Added${got ? ` with ${got} photos` : ''}. It is on the site now.`);
  });

  app.get('/admin/shoe/:id{[0-9]+}', (c) => {
    const s = one('SELECT * FROM shoes WHERE id = ?', Number(c.req.param('id'))); if (!s) return c.notFound();
    const collab = all('SELECT name FROM collaborators WHERE shoe_id = ?', s.id).map((x) => x.name).join(', ');
    const photos = all("SELECT * FROM images WHERE shoe_id = ? ORDER BY kind = 'own' DESC, position, id", s.id);
    const rises = (photos.find((p) => !p.hidden && p.in_box) ?? photos.find((p) => !p.hidden && p.cut))?.id;
    return shell(c, [s.model, s.nickname].filter(Boolean).join(' '), html`<p><a href="/admin">All pairs</a></p>${lists()}<h2>Photos</h2><div class="photos">${photos.map((p) => html`<figure><a class="zoom" href="/media/${p.side ? `${p.side}-c` : p.file}.webp" aria-label="View full screen"><img src="/media/${p.side ? `${p.side}-c` : `${p.file}-s`}.webp" alt=""></a><figcaption>${p.kind === 'own' ? 'Yours' : 'Stock'}${p.hidden ? html`, <b>hidden</b>` : ''}${p.id === rises ? ', <b>used in the box</b>' : ''}</figcaption>${!p.hidden && p.id !== rises ? html`<form method="post" action="/admin/photo/${p.id}/box"><button class="quiet">Use in box and sale line</button></form>` : ''}${p.cut ? html`<form method="post" action="/admin/photo/${p.id}/turn"><button class="quiet">Turn it round</button></form>` : ''}<form method="post" action="/admin/photo/${p.id}/kind"><button class="quiet">${p.kind === 'own' ? 'Mark as stock' : 'Mark as mine'}</button></form><form method="post" action="/admin/photo/${p.id}/hide"><button class="quiet">${p.hidden ? 'Show on the site' : 'Hide from the site'}</button></form><form method="post" action="/admin/photo/${p.id}/first"><button class="quiet">Show first</button></form><form method="post" action="/admin/photo/${p.id}/delete"><button class="quiet">Delete</button></form></figure>`)}</div>
    <form method="post" action="/admin/shoe/${s.id}/photos" enctype="multipart/form-data" class="inline" data-each="photos"><label>Add photos<input type="file" name="photos" multiple required accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"></label><label class="check"><input type="checkbox" name="stock"> These are stock photos</label><button>Upload</button></form>
    <p><small>Location, date and phone details are removed before a photo is saved. For the main photo, shoot from the side with the toe pointing left, like the others.</small></p>
    <h2>3D model</h2><p>${s.model3d ? 'This shoe has one. It turns all the way round when the box opens.' : 'Optional. A .glb file, up to 25 MB. Without one, the photo gets depth and turns part way.'}</p>
    <form method="post" action="/admin/shoe/${s.id}/model" enctype="multipart/form-data" class="inline"><label>Model file<input type="file" name="model" required accept=".glb,model/gltf-binary"></label><button>${s.model3d ? 'Replace it' : 'Upload'}</button></form>
    ${s.model3d ? html`<form method="post" action="/admin/shoe/${s.id}/model/delete"><button class="quiet">Remove the model</button></form>` : ''}
    ${all('SELECT * FROM pairs WHERE shoe_id = ? ORDER BY id', s.id).map((p) => html`<form method="post" action="/admin/shoe/${s.id}/pair/${p.id}" class="grid"><h2>Pair in UK ${p.size_uk}</h2>${pairFields(p)}<button>Save this pair</button></form>`)}
    <details><summary>I own another size</summary><form method="post" action="/admin/shoe/${s.id}/pair" class="grid">${pairFields()}<button>Add this size</button></form></details>
    <form method="post" class="grid"><h2>The shoe</h2>${shoeFields(s, collab)}<button>Save the shoe</button></form>`, 'Pairs');
  });
  const shoeId = (c) => { const id = Number(c.req.param('id')); if (!one('SELECT 1 AS x FROM shoes WHERE id = ?', id)) throw new Oops('That shoe is gone.'); return id; };
  post('/admin/shoe/:id', (c, f) => { const id = shoeId(c); tx(() => saveShoe(f, id)); return back(c, `/admin/shoe/${id}`, 'done', 'Saved.'); });
  post('/admin/shoe/:id/pair', (c, f) => { const id = shoeId(c); savePair(f, id); return back(c, `/admin/shoe/${id}`, 'done', 'Size added.'); });
  post('/admin/shoe/:id/pair/:pair', (c, f) => { const id = shoeId(c); savePair(f, id, Number(c.req.param('pair'))); return back(c, `/admin/shoe/${id}`, 'done', 'Saved.'); });
  post('/admin/shoe/:id/photos', async (c, f) => {
    const id = shoeId(c), files = [f.photos].flat().filter((x) => x instanceof File && x.size);
    if (files.length > 12) throw new Oops('Up to 12 photos at a time, please. Nothing was added.');
    let bad = 0;
    for (const file of files.slice(0, 12)) try { await addPhoto(id, Buffer.from(await file.arrayBuffer()), { kind: f.stock ? 'stock' : 'own' }); } catch (e) { bad++; console.error('upload:', e.message); }
    return bad ? back(c, `/admin/shoe/${id}`, 'oops', `${bad} of ${files.length} could not be read. Use iPhone photos (HEIC), JPEG, PNG or WebP. RAW files and videos do not work.`) : back(c, `/admin/shoe/${id}`, 'done', `${files.length} photos added.`);
  });
  post('/admin/shoe/:id/model', async (c, f) => {
    const id = shoeId(c), file = f.model;
    if (!(file instanceof File) || !file.size) throw new Oops('Pick a .glb file.');
    if (file.size > 25 * 1024 * 1024) throw new Oops('That model is over 25 MB. Export a lighter one, or visitors will wait too long.');
    try { await setModel(id, Buffer.from(await file.arrayBuffer())); } catch (e) { throw new Oops(e.message); }
    return back(c, `/admin/shoe/${id}`, 'done', 'The model is in the box now.');
  });
  post('/admin/shoe/:id/model/delete', async (c) => { const id = shoeId(c); await dropModel(id); return back(c, `/admin/shoe/${id}`, 'done', 'Model removed.'); });
  post('/admin/photo/:id/:what{first|delete|box|kind|turn|hide}', async (c) => {
    const id = Number(c.req.param('id')), i = one('SELECT shoe_id FROM images WHERE id = ?', id); if (!i) throw new Oops('That photo is gone.');
    const what = c.req.param('what');
    if (what === 'delete') await removePhoto(id); else if (what === 'first') firstPhoto(id); else if (what === 'box') boxPhoto(id); else if (what === 'turn') await turnPhoto(id);
    else if (what === 'hide') run('UPDATE images SET hidden = 1 - hidden WHERE id = ?', id);
    else run("UPDATE images SET kind = CASE kind WHEN 'own' THEN 'stock' ELSE 'own' END WHERE id = ?", id);
    return back(c, `/admin/shoe/${i.shoe_id}`, 'done', { delete: 'Photo deleted.', first: 'That photo is first now.', box: 'That one is used in the box and on the sale line now.', kind: 'Changed.', hide: 'Changed. Visitors see it the next time they open the site.', turn: 'It points the other way now. Check that any lettering still reads.' }[what]);
  });

  const photoTalk = () => { const l = all("SELECT * FROM gallery_comments ORDER BY status = 'pending' DESC, id DESC LIMIT 200"); return l.length ? html`<h2>On your photos</h2>${l.map((n) => html`<article class="note with-photo"><img src="/gallery/${n.photo_id}/small" alt="" loading="lazy"><div>
    ${n.status === 'pending' ? html`<b class="flag">Waiting for you</b>` : n.status === 'rejected' ? html`<b class="flag">Hidden</b>` : ''}<p>${n.body}</p><small>${n.name}, ${n.email}, ${n.created_at}</small>
    <form method="post" action="/admin/comment/${n.id}"><label>Your reply<textarea name="reply" rows="2" maxlength="500" placeholder="Optional. Shown under the comment as Rony, Owner.">${n.reply ?? ''}</textarea></label>${n.status === 'approved' ? html`<button name="to" value="approved">Save reply</button>` : html`<button name="to" value="approved">Show it</button>`}${n.status !== 'rejected' ? html`<button class="quiet" name="to" value="rejected">Hide it</button>` : ''}</form></div></article>`)}<h2>Guestbook</h2>` : ''; };
  post('/admin/comment/:id{[0-9]+}', (c, f) => {
    const show = f.to === 'approved'; run('UPDATE gallery_comments SET status = ?, reply = ? WHERE id = ?', show ? 'approved' : 'rejected', text(f.reply, 500), Number(c.req.param('id')));
    return back(c, '/admin/notes', 'done', show ? 'It is under the photo now.' : 'Hidden.');
  });
  app.get('/admin/notes', (c) => shell(c, 'Notes', html`${photoTalk()}${['pending', 'approved', 'rejected'].map((st) => { const l = all('SELECT * FROM comments WHERE status = ? ORDER BY id DESC LIMIT 200', st);
    return html`<h2>${{ pending: 'Waiting for you', approved: 'On the site', rejected: 'Hidden' }[st]}</h2>${l.length ? l.map((n) => html`<article class="note"><p>${n.body}</p><small>${n.display_name ?? 'No name'}, ${n.created_at}</small><form method="post" action="/admin/notes/${n.id}">${st !== 'approved' ? html`<button name="to" value="approved">Show it</button>` : ''}${st !== 'rejected' ? html`<button class="quiet" name="to" value="rejected">Hide it</button>` : ''}</form></article>`) : html`<p>None.</p>`}`; })}`, 'Notes'));
  post('/admin/notes/:id', (c, f) => { run('UPDATE comments SET status = ? WHERE id = ?', f.to === 'approved' ? 'approved' : 'rejected', Number(c.req.param('id'))); return back(c, '/admin/notes', 'done', 'Done.'); });

  // the pictures beside a story: picked from the photos of the shoes named on it
  const STORY_PHOTOS = 3;
  const photosFor = (codes) => (codes ?? '').split(',').map((x) => x.trim()).filter(Boolean).flatMap((sku) => all('SELECT i.file FROM images i JOIN shoes s ON s.id = i.shoe_id WHERE s.sku = ? AND i.hidden = 0 ORDER BY i.kind = \'own\' DESC, i.position, i.id', sku)).map((i) => i.file);
  const csv = (v) => (v ?? '').split(',').filter(Boolean);
  const choices = (s, codes = s.shoes) => [...csv(s.own), ...photosFor(codes)];
  const story = (id) => one('SELECT * FROM stories WHERE id = ?', Number(id)) ?? (() => { throw new Oops('That story is gone.'); })();
  // its own pictures, for a story about no particular shoe
  const storyUploads = (s) => html`<form method="post" action="/admin/stories/${s.id}/photos" enctype="multipart/form-data" class="inline" data-each="photos"><label>Add a picture that is not a shoe photo<input type="file" name="photos" multiple required accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"></label><button>Upload to this story</button></form>
    ${csv(s.own).map((f, i) => html`<form method="post" action="/admin/stories/${s.id}/photos/delete" class="inline"><input type="hidden" name="file" value="${f}"><button class="quiet">Delete uploaded picture ${i + 1}</button></form>`)}`;
  const storyPhotos = (s) => {
    const chosen = csv(s.photos), list = choices(s);
    return list.length ? html`<fieldset class="pick"><legend>Photos beside the story (up to ${STORY_PHOTOS})</legend><input type="hidden" name="picker" value="1">${list.map((f) => html`<label><img src="/media/${f}-s.webp" alt="" loading="lazy"><input type="checkbox" name="photo" value="${f}" ${chosen.includes(f) ? 'checked' : ''}> Show</label>`)}<small>Shoe photos come from the style codes above (save the story after changing them). Upload any other picture below.</small></fieldset>` : '';
  };
  app.get('/admin/stories', (c) => shell(c, 'Stories', html`${[...all('SELECT * FROM stories ORDER BY position, id'), {}].map((s) => html`<form method="post" class="grid"><h2>${s.id ? s.title : 'New story'}</h2><input type="hidden" name="id" value="${s.id ?? ''}">${field('Title', 'title', s.title, 'required maxlength="120"')}${field('Shoes beside it', 'shoes', s.shoes, 'maxlength="200"', 'Style codes, separated by commas')}${field('Link to a source', 'source_url', s.source_url, 'type="url"')}
    ${area('Story', 'body', s.body, 'Leave an empty line between paragraphs.', 8)}${s.id ? storyPhotos(s) : ''}<label class="check"><input type="checkbox" name="published" ${s.published ? 'checked' : ''}> Show on the site</label><button>Save story</button></form>${s.id ? storyUploads(s) : ''}`)}
    <form method="post" action="/admin/about" class="grid"><h2>About you</h2>${area('Your story', 'about', setting('about', ''), 'Shown in the About section.', 8)}<button>Save</button></form>`, 'Stories'));
  post('/admin/stories', (c, f) => {
    const title = text(f.title, 120); if (!title) throw new Oops('A story needs a title.');
    const url = /^https:\/\//.test(f.source_url ?? '') ? text(f.source_url, 400) : null, v = [title, text(f.body, 20000) ?? '', text(f.shoes, 200) ?? '', url, f.published ? 1 : 0];
    let photos = null;
    if (f.id && f.picker) {
      const ticked = [].concat(f.photo ?? []), s = story(f.id), allowed = choices(s, f.shoes), before = csv(s.photos);
      // the ones already there keep their order, new ones follow
      photos = [...before.filter((x) => ticked.includes(x)), ...ticked.filter((x) => !before.includes(x))].filter((x) => allowed.includes(x));
      if (photos.length > STORY_PHOTOS) throw new Oops(`Choose up to ${STORY_PHOTOS} photos. Nothing was saved.`);
    }
    if (photos) run('UPDATE stories SET photos=? WHERE id=?', photos.join(',') || null, Number(f.id));
    if (f.id) run('UPDATE stories SET title=?, body=?, shoes=?, source_url=?, published=? WHERE id=?', ...v, Number(f.id));
    else run('INSERT INTO stories (title, body, shoes, source_url, published, slug, position) VALUES (?,?,?,?,?,?,(SELECT coalesce(max(position),0)+1 FROM stories))', ...v, `${slugify(title)}-${Date.now().toString(36)}`);
    return back(c, '/admin/stories', 'done', f.id ? 'Story saved.' : 'Story saved. You can now add pictures to it.');
  });
  post('/admin/stories/:id/photos', async (c, f) => {
    const { id } = story(c.req.param('id'));
    let bad = 0;
    for (const file of [f.photos].flat().filter((x) => x instanceof File && x.size).slice(0, 12)) try {
      const name = await savePicture(Buffer.from(await file.arrayBuffer())), s = story(id), shown = csv(s.photos);
      // shown straight away while there is room
      run('UPDATE stories SET own=?, photos=? WHERE id=?', [...csv(s.own), name].join(','), (shown.length < STORY_PHOTOS ? [...shown, name] : shown).join(',') || null, id);
    } catch (e) { bad++; console.error('upload:', e.message); }
    return bad ? back(c, '/admin/stories', 'oops', 'That picture could not be read.') : back(c, '/admin/stories', 'done', 'Picture added.');
  });
  post('/admin/stories/:id/photos/delete', async (c, f) => {
    const s = story(c.req.param('id'));
    if (!csv(s.own).includes(f.file)) throw new Oops('That picture is not on this story.');
    const without = (v) => csv(v).filter((x) => x !== f.file).join(',') || null;
    run('UPDATE stories SET own=?, photos=? WHERE id=?', without(s.own), without(s.photos), s.id);
    await dropPicture(f.file);
    return back(c, '/admin/stories', 'done', 'Picture deleted.');
  });
  post('/admin/about', (c, f) => { setSetting('about', text(f.about, 20000) ?? ''); return back(c, '/admin/stories', 'done', 'Saved.'); });

  const PHOTOS = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
  app.get('/admin/gallery', (c) => {
    const l = gallery();
    return shell(c, 'Gallery', html`<p>Your own photos of anything you like. Only people who sign in with Google can see them.</p>
    <form method="post" enctype="multipart/form-data" class="inline" data-each="photos"><label>Add photos<input type="file" name="photos" multiple required accept="${PHOTOS}"></label><button>Upload</button></form>
    <p><small>iPhone photos (HEIC), JPEG, PNG and WebP. Location, date and phone details are removed before a photo is saved.</small></p>
    ${l.length ? html`<h2>${l.length} ${l.length === 1 ? 'photo' : 'photos'}</h2><div class="photos">${l.map((p) => html`<figure><a class="zoom" href="/gallery/${p.id}/large" aria-label="View full screen"><img src="/gallery/${p.id}/small" alt="${p.caption ?? ''}" loading="lazy"></a><small>${p.likes} ${p.likes === 1 ? 'like' : 'likes'}, ${p.comments} ${p.comments === 1 ? 'comment' : 'comments'}</small>
      <form method="post" action="/admin/gallery/${p.id}"><label>Caption<input name="caption" value="${p.caption ?? ''}" maxlength="140" placeholder="Optional"></label><button name="what" value="caption">Save caption</button><button class="quiet" name="what" value="first">Show first</button><button class="quiet" name="what" value="delete">Delete</button></form></figure>`)}</div>` : html`<p>Nothing here yet. The gallery appears on the site after your first photo.</p>`}`, 'Gallery');
  });
  post('/admin/gallery', async (c, f) => {
    const files = [f.photos].flat().filter((x) => x instanceof File && x.size); if (!files.length) throw new Oops('Choose a photo first.');
    if (files.length > 12) throw new Oops('Up to 12 photos at a time, please. Nothing was added.');
    let bad = 0;
    for (const file of files) try { await addToGallery(Buffer.from(await file.arrayBuffer())); } catch (e) { bad++; console.error('gallery upload:', e.message); }
    return bad ? back(c, '/admin/gallery', 'oops', `${bad} of ${files.length} could not be read. Use iPhone photos (HEIC), JPEG, PNG or WebP. RAW files and videos do not work.`) : back(c, '/admin/gallery', 'done', `${files.length} ${files.length === 1 ? 'photo' : 'photos'} added.`);
  });
  post('/admin/gallery/:id{[0-9]+}', async (c, f) => {
    const id = Number(c.req.param('id'));
    if (f.what === 'delete') await dropFromGallery(id);
    else if (f.what === 'first') run('UPDATE gallery SET position = (SELECT min(position) - 1 FROM gallery) WHERE id = ?', id);
    else run('UPDATE gallery SET caption = ? WHERE id = ?', text(f.caption, 140), id);
    return back(c, '/admin/gallery', 'done', { delete: 'Photo deleted.', first: 'That photo is first now.' }[f.what] ?? 'Caption saved.');
  });

  app.get('/admin/people', (c) => {
    const asks = all('SELECT r.*, a.name FROM access_requests r LEFT JOIN accounts a ON a.email = r.email ORDER BY r.status DESC, r.created_at DESC LIMIT 200');
    return shell(c, 'Who sees prices', html`<h2>Asking to see the total</h2>${asks.length ? html`<ul class="wait">${asks.map((r) => html`<li><span><b>${r.name ?? 'No name'}</b><small>${r.email}, ${r.created_at.slice(0, 10)}${r.status === 'declined' ? ', declined' : ''}</small>${r.note ? html`<p>${r.note}</p>` : ''}</span><form method="post"><input type="hidden" name="email" value="${r.email}"><button>Approve</button>${r.status === 'pending' ? html`<button class="quiet" name="decline" value="1">Decline</button>` : ''}</form></li>`)}</ul>` : html`<p>Nobody right now.</p>`}
    <h2>Can see it</h2><p>These people can sign in with Google on the public site and see the total. Nobody else can.</p><ul class="wait">${members().map((m) => html`<li>${m.email}<form method="post"><input type="hidden" name="remove" value="${m.email}"><button class="quiet">Remove</button></form></li>`)}</ul><form method="post" class="inline"><label>Their Google email<input type="email" name="email" required></label><button>Approve</button></form>`, 'Who sees prices');
  });
  post('/admin/people', (c, f) => {
    if (f.remove) { run('DELETE FROM members WHERE email = ?', String(f.remove)); return back(c, '/admin/people', 'done', 'Removed.'); }
    const email = String(f.email ?? '').trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Oops('That does not look like an email address.');
    if (f.decline) { run("UPDATE access_requests SET status = 'declined' WHERE email = ?", email); return back(c, '/admin/people', 'done', 'Declined. They are not told why.'); }
    tx(() => { run("INSERT OR IGNORE INTO members VALUES (?, 'viewer')", email); run('DELETE FROM access_requests WHERE email = ?', email); });
    return back(c, '/admin/people', 'done', 'Approved. They see it the next time they open the site.');
  });

  app.get('/admin/offers', (c) => {
    const l = all('SELECT o.*, s.id AS shoe, s.model, s.nickname, p.size_uk, p.ask_inr, p.for_sale, p.gone FROM offers o JOIN pairs p ON p.id = o.pair_id JOIN shoes s ON s.id = p.shoe_id ORDER BY o.status DESC, o.created_at DESC LIMIT 300');
    return shell(c, 'Offers', l.length ? html`<p>Each person can send one offer per pair. Delete it to let them send another.</p>${l.map((o) => html`<article class="note"><h2><a href="/admin/shoe/${o.shoe}">${[o.model, o.nickname].filter(Boolean).join(' ')}</a>, UK ${o.size_uk}</h2>
      <p class="sum"><b>${inr(o.offer_inr)}</b>${o.ask_inr ? ` against your ${inr(o.ask_inr)}` : ''}${o.gone ? ', already sold' : o.for_sale ? '' : ', no longer for sale'}</p>
      <p>${o.name}, <a href="mailto:${encodeURIComponent(o.email)}?subject=${encodeURIComponent(`Your offer for the ${o.model} ${o.nickname ?? ''}`.trim())}">${o.email}</a></p>${o.wants_photos ? html`<p><b class="flag">Wants original photos</b></p>` : ''}${o.note ? html`<p>${o.note}</p>` : ''}<small>${o.created_at}${o.status === 'answered' ? ', answered' : ''}</small>
      <form method="post" action="/admin/offers/${o.id}">${o.status === 'new' ? html`<button name="to" value="answered">I have answered</button>` : ''}<button class="quiet" name="to" value="delete">Delete</button></form></article>`)}` : html`<p>No offers yet. Open a shoe, tick "This pair is for sale" and save. Visitors can then sign in and send you an offer.</p>`, 'Offers');
  });
  post('/admin/offers/:id', (c, f) => {
    const id = Number(c.req.param('id'));
    if (f.to === 'delete') run('DELETE FROM offers WHERE id = ?', id); else run("UPDATE offers SET status = 'answered' WHERE id = ?", id);
    return back(c, '/admin/offers', 'done', f.to === 'delete' ? 'Deleted. That person can send a new offer for this pair.' : 'Marked as answered.');
  });

  app.get('/admin/settings', (c) => shell(c, 'Settings', html`<form method="post" class="narrow"><h2>Stock photos</h2><label class="check"><input type="checkbox" name="stock" ${setting('show_stock', '1') === '1' ? 'checked' : ''}> Show stock photos on the site</label><small>They belong to the shops and brands. Turn this off before the site goes public if you have not replaced them.</small><button name="what" value="stock">Save</button></form>
    <form method="post" class="narrow"><h2>Telegram</h2><p>${telegramReady() ? 'You get a message for offers, notes, comments and requests, and a summary of new likes.' : 'Not set up. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to .env, then restart.'}</p>${telegramReady() ? html`<button name="what" value="telegram">Send a test message</button>` : ''}</form>
    ${process.env.ADMIN_PASSWORD ? html`<p>Your password is set by the container settings.</p>` : html`<form method="post" class="narrow"><h2>Password</h2><label>New password<input type="password" name="password" minlength="10" required autocomplete="new-password"></label><button name="what" value="password">Change it</button></form>`}<form method="post" action="/admin/out"><button class="quiet">Sign out</button></form>`, 'Settings'));
  post('/admin/settings', async (c, f) => {
    if (f.what === 'telegram') { const why = await tryTelegram(); return back(c, '/admin/settings', why ? 'oops' : 'done', why ?? 'Sent. Look at Telegram.'); }
    if (f.what === 'password') { const p = String(f.password ?? ''); if (p.length < 10) throw new Oops('Use at least 10 characters.'); setAdminPassword(p); dropAdminSessions(); return back(c, '/admin/login', 'done', 'Password changed. Sign in again.'); }
    setSetting('show_stock', f.stock ? 1 : 0); return back(c, '/admin/settings', 'done', 'Saved.');
  });
  post('/admin/out', (c) => { signOut(c); return c.redirect('/admin/login', 303); });
}
