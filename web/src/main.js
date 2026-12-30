import { site, pairs, waiting, shelf, months, quarters, monthName, monthIndex } from './data.js';
import { createWall } from './wall.js';
import { createOpening } from './opening.js';
import { createKicker, HIT } from './kicker.js';
import { logoSvg } from './logos.js';
import { createSpray } from './spray.js';
import { createCans } from './cans.js';
import { createHand } from './hand.js';
import { stir } from './stir.js';
import { createRunner } from './runner.js';
import { createFlip, runUp } from './flip.js';
import { boot, letter, paintLetter } from './lettering.js';
import { looks } from './shoe.js';

const $ = (s, el = document) => el.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null));
  return n;
};
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const total = pairs.length;
document.documentElement.classList.add('js');

/* counter: a flip clock that follows the boxes as they land ---------------- */
const clock = createFlip($('#count'), '#'.repeat(String(total).length));
const roll = (n) => clock.show(n, pairs[n - 1]?.main ?? '#141a24'); // the cards wear the colour of the box that just landed

/* the story: one step per quarter. A step sets the target and the boxes fall in by themselves. */
const say = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
// What stands out in a quarter: grails first, then collaborations, then the rest.
const best = (list) => [...list].sort((a, b) => (a.grail ?? 99) - (b.grail ?? 99) || Boolean(b.collab) - Boolean(a.collab)).slice(0, 3);
const steps = [{ intro: true, count: total, weight: 0.5 }, { count: 1, year: quarters[0].year, tones: [pairs[0]], head: `The first pair, ${monthName(quarters[0].first)}`, body: pairs[0].full, weight: 1.2, close: 1 }];
{
  let count = quarters[0].list.length;
  quarters.slice(1).forEach((q, i) => {
    const gap = monthIndex(q.first) - monthIndex(quarters[i].last);
    if (gap > 12) steps.push({ count, year: quarters[i].year, tones: quarters[i].list, head: `Then nothing for ${gap} months`, body: `The next pair came in ${monthName(q.first)}.`, weight: 0.9, close: 1 });
    count += q.list.length;
    const n = q.list.length;
    steps.push({ count, year: q.year, tones: best(q.list), head: `${n} new ${n === 1 ? 'pair' : 'pairs'} from ${q.name}`, body: `${n > 3 ? 'Highlights: ' : ''}${say(best(q.list).map((p) => p.short))}`, weight: n > 15 ? 1.3 : 1, close: 1 });
  });
  steps.push({ count: total, head: 'And counting.', body: waiting.length ? `${waiting.length} more ${waiting.length === 1 ? 'is' : 'are'} on the way.` : '', weight: 0.7 });
  const sum = steps.reduce((x, s) => x + s.weight, 0);
  let at = 0;
  for (const s of steps) { at += s.weight / sum; s.to = at; }
}

const chapter = $('#wall'), pin = $('.pin'), intro = $('#intro'), caption = $('#caption'), title = $('#title');
// lowest point of the header text, measured while the full name is showing
let wordsEnd = 0;
function measureWords() {
  if (stepNow?.year) return;
  // measure with the longest caption in place, so the wall never touches it
  const w = $('.words'), b = $('b', caption), t = $('span', caption), was = [b.textContent, t.textContent];
  const long = steps.filter((x) => x.head).reduce((m, x) => (x.head.length + x.body.length > m.head.length + m.body.length ? x : m), { head: '', body: '' });
  b.textContent = long.head; t.textContent = long.body;
  wordsEnd = w.offsetTop + w.offsetHeight;
  [b.textContent, t.textContent] = was;
}
const NAME = 'Rony’s Kickfolio';
let wall = null, stepNow = null, runner = null, paused = still;
const motion = () => runner?.run(!paused && !stepNow?.year && scrollY < innerHeight * 7 && !document.hidden);
function update() {
  const r = chapter.getBoundingClientRect();
  const span = r.height - innerHeight;
  const p = still || span <= 0 ? 0 : Math.min(1, Math.max(0, -r.top / span));
  pin.style.setProperty('--drift', `${(p * -160).toFixed(1)}px`);
  const s = steps.find((x) => p <= x.to) ?? steps.at(-1);
  if (s === stepNow) return;
  stepNow = s;
  wall?.set(s.count, s.close ?? 0);
  if (!wall) roll(s.count);
  pin.classList.toggle('is-told', !s.intro); spray?.show(Boolean(s.intro));
  intro.classList.toggle('is-off', !s.intro); intro.inert = !s.intro;
  caption.classList.toggle('is-off', Boolean(s.intro));
  if (!s.intro) { $('b', caption).textContent = s.head; $('span', caption).textContent = s.body; }
  const word = s.year ?? NAME;
  if (title.dataset.word !== word) {
    title.dataset.word = word;
    let i = 0;
    title.replaceChildren(...word.split(' ').map((part) => el('div', { className: 'word' }, ...[...part].map((ch) => letter(ch, i++)))));
    if (s.tones) title.querySelectorAll('.letter').forEach((l, k) => paintLetter(l, s.tones[k % s.tones.length].main));
    runner?.run(false);
  }
  // the room takes a little of the newest box's colour
  pin.style.setProperty('--glow', s.intro || !s.close ? 'var(--studio)' : pairs[s.count - 1].main);
  motion();
}
roll(still ? total : 0);
const styles = looks(pairs);
Promise.all([document.fonts.load('800 40px "Archivo Variable"'), document.fonts.load('600 40px "Fredoka"'), document.fonts.load('700 40px "Fredoka"')]).finally(() => {
  openSpray();
  measureWords();
  try { wall = createWall($('#stage'), pairs, { still, top: () => wordsEnd, onCount: roll, onKick: (p, hit, e) => strike(p, hit, false, e) }); }
  catch (e) { console.warn('3D wall unavailable', e); chapter.classList.add('no-3d'); }
  runner = createRunner(title, styles);
  stepNow = null; update();
});
// push a pointer or a finger through the name and the letters get kicked about. A tap kicks harder.
if (!still) stir(pin, ({ x, y, finger, down }) => {
  if (spray?.painting()) return;
  const l = document.elementsFromPoint(x, y).map((n) => n.closest?.('.letter')).find(Boolean);
  if (l && !l.dataset.near) { l.dataset.near = '1'; boot(l, finger && down ? 0.95 : 0.55); setTimeout(() => delete l.dataset.near, 900); }
});
addEventListener('resize', () => { measureWords(); wall?.resize(); runner?.resize(); if (stepNow?.intro) spray?.resize(); });
document.addEventListener('visibilitychange', motion);
new IntersectionObserver(([e]) => { if (e.isIntersecting) motion(); else runner?.run(false); }).observe(pin);

/* the spray paint wall ---------------------------------------------------------- */
let spray = null, cans = null, spraySeen = true;
const breeze = () => spray?.run(!paused && !document.hidden && spraySeen);
function openSpray() {
  try {
    const hand = createHand(pin, { still });
    cans = createCans($('#cans'), pairs, { still, onPick: hand.take, onUse: () => spray?.leave() });
    spray = createSpray($('#spray'), { still, hand,
      signBox: () => { const a = pin.getBoundingClientRect(), b = $('#hint').getBoundingClientRect(); return { x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height, up: b.top > $('#cans').getBoundingClientRect().bottom }; }, colour: cans.colour, zone: () => $('.words').offsetTop + title.offsetTop + title.offsetHeight * 1.08,
      free: (x, y) => !(wall?.at(x, y) >= 0) && !document.elementsFromPoint(x, y).some((n) => n.closest?.('.letter')) });
    new IntersectionObserver(([e]) => { spraySeen = e.isIntersecting; breeze(); }).observe(pin);
    document.addEventListener('visibilitychange', breeze); breeze();
  } catch (e) { console.warn('Spray paint unavailable', e); spray = null; pin.classList.add('no-spray'); }
}
$('#pause').addEventListener('click', () => {
  paused = !paused; $('#pause').textContent = paused ? 'Play motion' : 'Pause motion';
  breeze(); motion();
});
$('#pause').hidden = still;
addEventListener('scroll', update, { passive: true });
addEventListener('resize', update);

/* the kick: swing, contact, then the box opens -------------------------------- */
const kicker = createKicker('#stage.is-hit, .box, .stack button', styles);
let busy = false;
function strike(p, hit, fromKeyboard, at) {
  if (still || fromKeyboard) { open(p); return; }
  if (busy) return;
  busy = true; kicker.kick(at);
  setTimeout(hit, HIT);
  setTimeout(() => { busy = false; open(p); }, HIT + 330);
}
const knock = (node) => () => node.animate(
  [{ transform: 'none' }, { transform: 'translate(-14px, -8px) rotate(-5deg)' }, { transform: 'translate(5px, 2px) rotate(2deg)' }, { transform: 'none' }], { duration: 330, easing: 'ease-out' });
const kickable = (node, p) => node.addEventListener('click', (e) => strike(p, knock(node), e.detail === 0, e));

/* one box end, shared by the listing and the smaller lists ------------------ */
const bars = (p) => el('span', { className: 'bars', ariaHidden: 'true' }, ...p.all.slice(0, 6).map((c) => { const b = el('i'); b.style.background = c; return b; }));
function paint(node, p) { node.style.setProperty('--main', p.main); node.style.setProperty('--lid', p.lid); node.style.setProperty('--mark', p.mark); return node; }
const saleTag = (p) => (p.sale ? el('span', { className: 'saletag', textContent: 'For sale' }) : null);
function boxEnd(p) {
  const b = el('button', { className: 'box', type: 'button' },
    el('span', { className: 'sticker' },
      el('strong', { textContent: p.title }),
      el('span', { textContent: p.nickname ? p.model : p.brand }),
      el('span', { className: 'sticker-foot' }, el('span', { textContent: p.sku ?? '' }), el('b', { textContent: p.sizeText })), bars(p)),
    logoSvg(p.brand), saleTag(p));
  kickable(b, p);
  return paint(b, p);
}
function photoTile(p) {
  const b = el('button', { className: 'tile', type: 'button' },
    p.images[0] ? el('img', { src: `/media/${p.cut ? `${p.cut}-c` : `${p.images[0]}-s`}.webp`, alt: '', loading: 'lazy' }) : el('span', { className: 'no-photo', textContent: 'No photo yet' }),
    el('strong', { textContent: p.title }), el('span', { textContent: p.nickname ? p.model : p.brand }), saleTag(p));
  b.addEventListener('click', () => open(p));
  return b;
}

/* listing ------------------------------------------------------------------ */
const grid = $('#grid'), more = $('#more'), result = $('#result'), search = $('#search'), sort = $('#sort');
const FIRST = 24;
let brand = 'All', all = false, asPhotos = false;
const nodes = new Map(pairs.map((p) => [p.id, { box: boxEnd(p), photo: photoTile(p) }]));
for (const b of document.querySelectorAll('#view button')) b.addEventListener('click', () => {
  asPhotos = b.value === 'photos';
  for (const o of b.parentElement.children) o.ariaPressed = String(o === b);
  change();
});
const brands = [...Map.groupBy(pairs, (p) => p.brand)].sort((a, b) => b[1].length - a[1].length);
for (const [name, count] of [['All', total], ...brands.map(([b, l]) => [b, l.length])]) {
  const b = el('button', { type: 'button', className: 'chip', ariaPressed: String(name === brand) }, name, ' ', el('span', { textContent: count }));
  b.addEventListener('click', () => {
    brand = name;
    for (const c of b.parentElement.children) c.ariaPressed = String(c === b);
    change();
  });
  $('#brands').append(b);
}
const ORDERS = {
  newest: (a, b) => b.index - a.index,
  oldest: (a, b) => a.index - b.index,
  name: (a, b) => a.full.localeCompare(b.full, 'en', { numeric: true }),
};
function list() {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = pairs.filter((p) => (brand === 'All' || p.brand === brand) && words.every((w) =>
    /^uk\d/.test(w) ? w === `uk${p.size}` :
    // a short number means the model ("jordan 4"), not a digit inside a style code
    /^\d{1,2}$/.test(w) ? p.full.split(' ').includes(w)
      : [p.brand, p.full, p.sku, p.colorway, p.collab, p.sale ? 'for sale' : ''].join(' ').toLowerCase().includes(w))).sort(ORDERS[sort.value]);
  const show = all ? found : found.slice(0, FIRST);
  grid.classList.toggle('as-photos', asPhotos);
  grid.replaceChildren(...show.map((p) => nodes.get(p.id)[asPhotos ? 'photo' : 'box']));
  more.hidden = show.length === found.length;
  more.textContent = `Show all ${found.length}`;
  result.textContent = found.length ? `${found.length} ${found.length === 1 ? 'pair' : 'pairs'}` : 'No pair matches. Try a brand, a colour or a style code.';
}
function change() {
  if (document.startViewTransition && !still) document.startViewTransition(list); else list();
}
search.addEventListener('input', list);
sort.addEventListener('change', change);
more.addEventListener('click', () => { all = true; const n = grid.children.length; list(); grid.children[n]?.focus(); });
list();

/* one shoe ------------------------------------------------------------------ */
const sheet = $('#shoe');
let current = null, opening = null;
const likes = new Set(JSON.parse(localStorage.getItem('kickfolio-likes') ?? '[]'));
const TYPE = { collab: 'Collaboration', gr: 'General release', limited: 'Limited' };
const sources = (p) => { const l = (p.sources ?? '').split('\n').filter(Boolean); return l.length ? ['Facts from ', ...l.flatMap((u, i) => [i ? ', ' : '', el('a', { href: u, rel: 'noreferrer noopener', textContent: new URL(u).hostname.replace('www.', '') })])] : []; };
function open(p) {
  current = p;
  paint(sheet, p);
  $('#shoe-name').textContent = p.title;
  $('#shoe-model').textContent = p.nickname ? `${p.brand === 'Jordan' ? '' : p.brand + ' '}${p.model}` : p.brand;
  const facts = [
    ['Made with', p.collab], ['Release', TYPE[p.type]], ['Released', p.released && new Date(p.released).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })], ['Designed by', p.designers], ['Colorway', p.colorway], ['Style code', p.sku], ['Size', p.sizeText],
    ['Bought', monthName(p.month)], ['From', p.source],
    ['Status', p.status === 'on_the_way' ? 'On the way' : null],
  ].filter(([, v]) => v);
  $('#shoe-facts').replaceChildren(...facts.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
  offerBox(p);
  $('#shoe-story').hidden = !p.story && !p.build;
  $('#why-head').hidden = !p.story; $('#build-head').hidden = $('#shoe-build').hidden = !p.build; $('#shoe-build').textContent = p.build ?? '';
  if (p.story || p.build) {
    $('#shoe-why').replaceChildren(...(p.story ?? '').split(/\n\s*\n/).filter(Boolean).map((t) => el('p', { textContent: t })));
    $('#shoe-sources').replaceChildren(...sources(p));
  }
  $('#shoe-photos').replaceChildren(...p.images.map((f, i) => {
    const b = el('button', { type: 'button', ariaLabel: `Enlarge photo ${i + 1} of ${p.images.length}` }, el('img', { src: `/media/${f}.webp`, alt: `${p.full}, photo ${i + 1}`, loading: 'lazy' }));
    b.addEventListener('click', () => { shots = p.images.map((x, k) => ({ src: `/media/${x}.webp`, alt: `${p.full}, photo ${k + 1}` })); view(i); });
    return b;
  }));
  like();
  if (!sheet.open) { sheet.showModal(); sheet.focus({ preventScroll: true }); }
  sheet.scrollTop = 0;
  try { (opening ??= createOpening($('#opening'), still)).play(p); } catch (e) { console.warn('3D box unavailable', e); }
}
const counts = new Map(shelf.map((p) => [p.shoe, p.likes]));
const likers = new Map(); // every like button on the page, by shoe
const HEART = '<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21C5 15.2 1.5 11.6 1.5 7.3 1.5 4 4 1.5 7.1 1.5c2 0 3.8 1 4.9 2.7 1.1-1.7 2.9-2.7 4.9-2.7 3.1 0 5.6 2.5 5.6 5.8 0 4.3-3.5 7.9-10.5 13.7Z"/></svg>';
function drawLike(id) {
  const on = likes.has(id), n = counts.get(id) ?? 0;
  for (const b of likers.get(id) ?? []) {
    b.ariaPressed = String(on); b.ariaLabel = `${on ? 'Take back your like' : 'Like this pair'}, ${n} ${n === 1 ? 'like' : 'likes'}`;
    const old = $('.like-n', b);
    if (old.textContent !== String(n)) {
      if (old.textContent && !still) old.animate([{ transform: `translateY(${on ? 90 : -90}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
      old.textContent = n;
    }
  }
}
function burst(b, p) {
  if (still) return;
  $('svg', b).animate([{ transform: 'scale(1)' }, { transform: 'scale(.6)', offset: 0.2 }, { transform: 'scale(1.55) rotate(-12deg)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 520, easing: 'ease-out' });
  const tones = p.all.length > 1 ? p.all : [p.main, p.lid];
  for (let i = 0; i < 16; i++) {
    const bit = el('i', { className: 'bit' }), way = (i / 16) * Math.PI * 2 + Math.random() * 0.4, far = 46 + Math.random() * 46;
    bit.style.background = tones[i % tones.length]; b.append(bit);
    bit.animate([{ transform: 'translate(-50%, -50%) scale(.4)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(way) * far}px), calc(-50% + ${Math.sin(way) * far - 14}px)) rotate(${way * 90}deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(calc(-50% + ${Math.cos(way) * far * 1.15}px), calc(-50% + ${Math.sin(way) * far + 34}px)) rotate(${way * 200}deg) scale(.6)`, opacity: 0 }], { duration: 760 + Math.random() * 240, easing: 'cubic-bezier(.1,.7,.4,1)' }).finished.finally(() => bit.remove());
  }
}
async function press(b, p) {
  const id = p.shoe, on = !likes.has(id), was = counts.get(id) ?? 0;
  const set = (yes, n) => { if (yes) likes.add(id); else likes.delete(id); counts.set(id, n); localStorage.setItem('kickfolio-likes', JSON.stringify([...likes])); drawLike(id); };
  set(on, Math.max(0, was + (on ? 1 : -1)));
  if (on) burst(b, p);
  try { set(on, (await send('/api/like', { shoe: id, on })).likes); }
  catch (e) { set(!on, was); b.title = e.message; }
}
function likeButton(p) {
  const b = el('button', { type: 'button', className: 'like' }); b.innerHTML = `${HEART}<span class="like-n"></span>`;
  b.addEventListener('click', () => press(b, p));
  likers.set(p.shoe, [...(likers.get(p.shoe) ?? []), b]); drawLike(p.shoe);
  return b;
}
let mainLike = null;
function like() {
  if (mainLike) for (const [k, l] of likers) likers.set(k, l.filter((x) => x !== mainLike));
  mainLike = likeButton(current); $('#like').replaceChildren(mainLike);
}
async function send(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error ?? 'That did not work. Try again.'), { sent: j.sent });
  return j;
}
/* one photo, large */
const viewer = $('#viewer');
let seen = 0, shots = []; // the photos being looked through: a shoe's, or the gallery's
function view(i) {
  const l = shots; seen = (i + l.length) % l.length;
  Object.assign($('#viewer-img'), { src: l[seen].src, alt: l[seen].alt });
  $('#viewer-count').textContent = `${l[seen].caption ? `${l[seen].caption}, ` : ''}${seen + 1} of ${l.length}`;
  $('#viewer-prev').hidden = $('#viewer-next').hidden = l.length < 2;
  const side = $('#viewer-talk'), talk = l[seen].talk; side.hidden = !talk; viewer.classList.toggle('is-own', Boolean(talk)); side.replaceChildren(...(talk?.() ?? []));
  if (!viewer.open) viewer.showModal();
}
$('#viewer-prev').addEventListener('click', () => view(seen - 1));
$('#viewer-next').addEventListener('click', () => view(seen + 1));
viewer.addEventListener('keydown', (e) => { if (e.target.matches('input, textarea')) return; if (e.key === 'ArrowLeft') view(seen - 1); if (e.key === 'ArrowRight') view(seen + 1); });
viewer.addEventListener('click', (e) => { if (!e.target.closest('button, img, .talk')) viewer.close(); });

const step = (d) => open(shelf[(current.index + d + shelf.length) % shelf.length]);
$('#prev').addEventListener('click', () => step(-1));
$('#next').addEventListener('click', () => step(1));
sheet.addEventListener('keydown', (e) => { if (e.target.matches('input, textarea')) return; if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

/* stories: when the pairs were bought, one year at a time, one stack a month ---- */
const byYear = Map.groupBy(pairs, (p) => p.month.slice(0, 4)), years = [...byYear.keys()].sort().reverse();
function showYear(year) {
  const n = byYear.get(year).length, mine = months.filter((m) => m.month.startsWith(year)), top = Math.max(...mine.map((m) => m.list.length)), busy = mine.filter((m) => m.list.length === top);
  const when = (m) => monthName(m.month).split(' ')[0];
  const coming = waiting.filter((p) => p.month.startsWith(year)).length;
  $('#year-said').textContent = `${n} ${n === 1 ? 'pair' : 'pairs'} from ${year}${mine.length === 1 ? `, in ${when(mine[0])}` : busy.length === 1 ? `. The busiest month was ${when(busy[0])}, with ${top}` : ''}.${coming ? ` Another ${coming} ${coming === 1 ? 'is' : 'are'} still on the way.` : ''} Every block is a pair, and you can open it.`;
  for (const b of $('#years').children) b.setAttribute('aria-pressed', b.value === year);
  $('#year').replaceChildren(...Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`;
    const got = months.find((m) => m.month === key)?.list ?? [];
    return el('li', {}, el('span', { className: 'stack' }, ...got.map((p) => {
      const b = el('button', { type: 'button', ariaLabel: `${p.brand} ${p.full}`, title: p.full });
      b.append(logoSvg(p.brand)); kickable(b, p); return paint(b, p);
    })), el('span', { className: 'stack-name' }, monthName(key).slice(0, 3), el('span', { className: 'sr', textContent: ` ${year}, ${got.length} ${got.length === 1 ? 'pair' : 'pairs'}` })));
  }));
}
$('#years').replaceChildren(...years.map((y) => {
  const b = el('button', { type: 'button', className: 'chip', value: y }, `${y} `, el('span', { textContent: byYear.get(y).length }));
  b.addEventListener('click', () => showYear(y)); return b;
}));
if (years.length) showYear(years[0]);
$('#posts').replaceChildren(...site.stories.map((t) => el('article', { className: t.photos.length ? `feature${t.slug === 'shout' ? ' oregon' : ''}` : '' },
  t.photos.length ? el('div', { className: 'feature-photos' }, ...t.photos.map((f) => el('img', { src: `/media/${f}.webp`, alt: '', loading: 'lazy' }))) : null, el('h3', { textContent: t.title }),
  ...t.body.split(/\n\s*\n/).filter(Boolean).map((x) => el('p', { textContent: x })),
  el('div', { className: 'twins' }, ...t.shoes.split(',').map((c) => shelf.filter((p) => p.sku === c.trim())).flat().slice(0, 4).map(boxEnd)),
  t.source ? el('p', {}, el('a', { href: t.source, rel: 'noreferrer noopener', textContent: `Source: ${new URL(t.source).hostname.replace('www.', '')}` })) : null)));

/* holy grails ---------------------------------------------------------------- */
const grails = [...new Map(shelf.filter((p) => p.grail).map((p) => [p.shoe, p])).values()].sort((a, b) => a.grail - b.grail);
$('#grails').hidden = !grails.length;
const rail = $('#rail');
rail.replaceChildren(...grails.map((p) => {
  const show = el('button', { type: 'button', className: 'plinth', ariaLabel: `Open the box: ${p.full}` },
    p.images[0] ? el('img', { src: `/media/${p.cut ? `${p.cut}-c` : p.images[0]}.webp`, alt: '', loading: 'lazy' }) : el('span', { className: 'no-photo', textContent: 'No photo yet' }));
  show.addEventListener('click', () => open(p));
  return paint(el('li', {}, show, el('div', { className: 'grail-text' }, el('b', { className: 'rank', textContent: p.grail }), el('h3', { textContent: p.title }),
    el('p', { className: 'grail-model', textContent: [p.model, p.collab && p.collab !== p.nickname ? `with ${p.collab}` : null].filter(Boolean).join(' ') }), el('p', { textContent: (p.story ?? '').split(/\n\s*\n/)[0] }), likeButton(p))), p);
}));
for (const [id, d] of [['#rail-back', -1], ['#rail-on', 1]]) $(id).addEventListener('click', () => rail.scrollBy({ left: d * rail.clientWidth * 0.8, behavior: still ? 'auto' : 'smooth' }));

// A browser gives a swipe to the row if it is even slightly slanted, and then the page is stuck. So share it out here:
// the down part always moves the page, and the sideways part moves the row when it is the stronger one.
rail.addEventListener('wheel', (e) => {
  if (!e.deltaX || e.ctrlKey || !e.cancelable) return;
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? innerHeight : 1;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) rail.scrollLeft += e.deltaX * unit;
  scrollBy({ top: e.deltaY * unit, behavior: 'instant' });
}, { passive: false });
let hold = null;
rail.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) hold = { x: e.clientX, left: rail.scrollLeft, far: false }; });
addEventListener('pointermove', (e) => { if (!hold) return; const d = e.clientX - hold.x; if (Math.abs(d) > 6) hold.far = true; if (hold.far) rail.scrollLeft = hold.left - d; }, { passive: true });
addEventListener('pointerup', () => { if (hold?.far) rail.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); }, { capture: true, once: true }); setTimeout(() => { hold = null; }); });
rail.addEventListener('dragstart', (e) => e.preventDefault());

/* what it has cost: numbers only ever arrive after the server has checked who is asking */
const costClock = $('#cost-clock'), costNote = $('#cost-note');
new IntersectionObserver(async ([e], io) => {
  if (!e.isIntersecting) return;
  io.disconnect();
  if (!site.prices) { createFlip(costClock, '#######', 'gold').show('PRIVATE'); return; }
  const { total: spent } = await (await fetch('/api/cost')).json();
  const flip = createFlip(costClock, `₹${spent.toLocaleString('en-IN').replace(/\d/g, '#')}`, 'gold');
  runUp(flip, spent);
  $('#cost-said').textContent = `₹${spent.toLocaleString('en-IN')}`;
}, { threshold: 0.4 }).observe(costClock);
const google = (to, text) => el('a', { className: 'button', href: `/auth/google?to=${to}`, textContent: text });
const trouble = { soon: 'Google sign-in is not set up yet.', failed: 'Sign-in did not finish. Try again.' }[new URLSearchParams(location.search).get('signin')];
if (!site.prices) {
  const said = (t) => el('p', { textContent: t });
  const draw = () => {
    if (trouble) return [said(trouble), google('cost', 'Ask to see it')];
    if (!site.me) return [said('Rony decides who sees this. Sign in with Google to ask.'), google('cost', 'Ask to see it')];
    if (site.me.asked === 'declined') return [said('Rony has not opened this one up to you.')];
    if (site.me.asked) return [said(`Rony has your request. Come back later, signed in as ${site.me.email}.`)];
    const note = el('input', { name: 'note', maxLength: 300, placeholder: 'How do we know each other?' }), wrong = el('p', { role: 'status' });
    const form = el('form', { className: 'ask' }, el('label', {}, `Signed in as ${site.me.email}. Say who you are, if you like`, note), el('button', { className: 'button', textContent: 'Send my request' }), wrong);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { site.me.asked = (await send('/api/access', { note: note.value })).asked; costNote.replaceChildren(...draw()); } catch (err) { wrong.textContent = err.message; }
    });
    return [form];
  };
  costNote.replaceChildren(...draw());
}

/* gallery: general photos. The list and every picture come only after the server has checked the sign-in ---- */
for (const n of document.querySelectorAll('[data-gallery]')) n.hidden = !site.gallery;
document.body.classList.toggle('has-gallery', site.gallery);
if (site.gallery) {
  const said = (t) => el('p', { textContent: t }), note = $('#gallery-note'), prints = $('#prints');
  const lock = (t) => { note.replaceChildren(said(t), site.door === 'admin' ? '' : google('gallery', 'Sign in with Google')); prints.replaceChildren(...site.smudges.map((p) => {
    const card = el('a', { className: 'print smudge', href: '/auth/google?to=gallery', tabIndex: -1, ariaHidden: 'true' }, el('span', {}, el('img', { src: p.src, alt: '' })));
    card.style.setProperty('--r', p.r); return card;
  })); };
  // every heart for one photo (card and large view) shows the same number
  const drawHearts = (p) => { p.hearts = p.hearts.filter((b) => b.isConnected || b.fresh); for (const b of p.hearts) { b.fresh = false; b.ariaPressed = String(p.liked); b.ariaLabel = `${p.liked ? 'Take back your like' : 'Like this photo'}, ${p.likes} ${p.likes === 1 ? 'like' : 'likes'}`; $('.like-n', b).textContent = p.likes; } };
  const heart = (p) => {
    const b = el('button', { type: 'button', className: 'like', disabled: site.door === 'admin' }); b.innerHTML = `${HEART}<span class="like-n"></span>`; b.fresh = true;
    (p.hearts ??= []).push(b); drawHearts(p); b.fresh = true;
    b.addEventListener('click', async () => {
      const was = [p.liked, p.likes], on = !p.liked; p.liked = on; p.likes += on ? 1 : -1; drawHearts(p); if (on) burst(b, { all: ['#e0263a', '#f4bd21', '#ffffff'] });
      try { const now = await send('/api/gallery/like', { photo: p.id, on }); p.liked = now.liked; p.likes = now.likes; } catch (err) { [p.liked, p.likes] = was; b.title = err.message; }
      drawHearts(p);
    });
    return b;
  };
  let myName = (site.me?.name ?? '').split(' ')[0];
  const day = (at) => new Date(`${at.replace(' ', 'T')}Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const talk = (p) => {
    const list = el('ul'), fill = () => list.replaceChildren(...(p.comments.length ? p.comments.map((x) => el('li', {}, el('b', { textContent: x.name }), el('small', { textContent: x.waiting ? 'Only you can see this until Rony has read it' : day(x.at) }), el('p', { textContent: x.body }),
      x.reply ? el('div', { className: 'reply' }, el('b', {}, 'Rony ', el('span', { className: 'owner', textContent: 'Owner' })), el('p', { textContent: x.reply })) : null)) : [el('li', { textContent: 'No comments yet.' })]));
    fill();
    const top = [p.caption ? el('h3', { textContent: p.caption }) : null, heart(p), list].filter(Boolean);
    if (site.door === 'admin') return [...top, el('p', { textContent: 'Answer comments in the admin, under Notes.' })];
    const name = el('input', { name: 'name', required: true, maxLength: 60, value: myName, autocomplete: 'given-name' }), words = el('textarea', { name: 'text', rows: 3, maxLength: 500, required: true }), button = el('button', { className: 'button', textContent: 'Send comment' }), told = el('p', { role: 'status' });
    const form = el('form', {}, el('label', {}, 'Name others will see', name), el('label', {}, 'Your comment', words), button, told);
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); button.disabled = true; myName = name.value;
      try { p.comments = (await send('/api/gallery/comment', { photo: p.id, name: name.value, text: words.value })).comments; words.value = ''; fill(); p.count(); told.textContent = 'Sent. Others see it once Rony has read it.'; } catch (err) { told.textContent = err.message; }
      button.disabled = false;
    });
    return [...top, form];
  };
  if (!site.signedIn) lock(trouble ?? 'This is where I share a few pictures from the inside. I smudged them to keep the bots guessing. If you are a real person, sign in and come on in.');
  else new IntersectionObserver(async ([e], io) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    try {
      const r = await fetch('/api/gallery'); if (r.status === 401) { lock('You were signed out. Sign in again to see the photos.'); return; }
      const { photos } = await r.json(), all = photos.map((p, i) => ({ src: `/gallery/${p.id}/large`, alt: p.caption ?? `Photo ${i + 1}`, caption: p.caption, talk: () => talk(p) }));
      prints.replaceChildren(...photos.map((p, i) => {
        const look = () => { shots = all; view(i); }, words = el('button', { type: 'button', className: 'quiet' });
        const card = el('div', { className: 'print' }, el('button', { type: 'button', className: 'print-photo', ariaLabel: `Enlarge: ${all[i].alt}` }, el('img', { src: `/gallery/${p.id}/small`, alt: '', width: p.width, height: p.height, loading: 'lazy' })),
          p.caption ? el('p', { textContent: p.caption }) : null, el('div', { className: 'print-foot' }, heart(p), words));
        card.style.setProperty('--r', (p.width / p.height).toFixed(3));
        p.count = () => { const n = p.comments.filter((x) => !x.waiting).length; words.textContent = n ? `${n} ${n === 1 ? 'comment' : 'comments'}` : 'Comment'; }; p.count();
        $('.print-photo', card).addEventListener('click', look); words.addEventListener('click', look);
        return card;
      }));
    } catch { note.replaceChildren(said('The photos did not load. Refresh the page to try again.')); }
  }, { rootMargin: '600px' }).observe($('#gallery'));
}

/* for sale: pairs hanging on the wire ------------------------------------------ */
// a finger sets a hanging pair swinging
const swing = (b, dx) => {
  if (b.dataset.swung || Math.abs(dx) < 2) return; b.dataset.swung = '1'; const a = -Math.sign(dx) * Math.min(24, 9 + Math.abs(dx));
  b.animate([0, a, -a * 0.7, a * 0.45, -a * 0.25, a * 0.1, 0].map((d) => ({ transform: `rotate(${d}deg)`, easing: 'ease-in-out' })), { duration: 2600 }); setTimeout(() => delete b.dataset.swung, 700);
};
const rupees = (n) => `₹${n.toLocaleString('en-IN')}`;
const selling = shelf.filter((p) => p.sale);
for (const n of document.querySelectorAll('[data-sale]')) n.hidden = !selling.length;
document.body.classList.toggle('has-sale', selling.length > 0);
// the cut-out shoe where there is one, else the photograph itself
function standing(p) { return el('img', { src: `/media/${p.cut ? `${p.cut}-c` : `${p.face ?? p.images[0]}-s`}.webp`, className: p.cut ? '' : 'snap', alt: '', loading: 'lazy' }); }
if (selling.length) {
  $('#hero-sale').textContent = `${selling.length} for sale`;
  $('#footer-sale').textContent = 'Kickfolio is Rony’s own collection. Only pairs with a yellow tag are for sale.';
  $('#wire').replaceChildren(...selling.map((p, i) => {
    const b = el('button', { type: 'button', ariaLabel: `${p.full}, UK ${p.size}, for sale` });
    b.innerHTML = '<svg class="laces" viewBox="0 0 100 120" aria-hidden="true"><path d="M50 0C44 40 40 78 43 118M50 0c5 42 9 76 6 116"/><path d="M50 2c-9-7-17-2-13 5 3 5 10 0 13-5Zm0 0c9-7 17-2 13 5-3 5-10 0-13-5Z"/></svg>';
    b.append(p.cut || p.images[0] ? standing(p) : el('span', { className: 'no-photo', textContent: p.title }),
      el('span', { className: 'price' }, el('b', { textContent: p.ask ? rupees(p.ask) : 'Make an offer' }), el('span', { textContent: p.sizeText })));
    b.style.setProperty('--i', i % 5);
    b.addEventListener('click', () => open(p));
    if (!still) stir(b, ({ dx, finger, down }) => { if (finger) swing(b, down ? 12 : dx); });
    const li = el('li', {}, b, el('strong', { textContent: p.title }), el('span', { textContent: p.nickname ? p.model : p.brand }), p.saleNote ? el('span', { textContent: p.saleNote }) : null);
    li.insertAdjacentHTML('afterbegin', '<svg class="cable" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d="M0 4Q50 40 100 4" vector-effect="non-scaling-stroke"/></svg>');
    return li;
  }));
  const at = selling.find((p) => location.hash === `#sale-${p.id}`);
  if (at) { $('#sale').scrollIntoView({ behavior: 'instant' }); Promise.allSettled(['850 27px', '600 27px', '450 27px'].map((f) => document.fonts.load(`${f} "Archivo Variable"`))).then(() => open(at)); } // the box label is drawn once, so its font must be there first
}
function offerBox(p) {
  const box = $('#offer'); box.hidden = !p.sale; if (!p.sale) return;
  const head = [el('h3', { textContent: p.ask ? `For sale, ${rupees(p.ask)}` : 'For sale' }), p.saleNote ? el('p', { textContent: p.saleNote }) : null].filter(Boolean);
  if (site.door === 'admin') { box.replaceChildren(...head, el('p', { textContent: 'Visitors make their offer here. You read it under Offers in the admin.' })); return; }
  if (!site.me) { box.replaceChildren(...head, el('p', { textContent: trouble ?? 'Sign in, so Rony can write back to you.' }), google(`sale-${p.id}`, 'Make an offer')); return; }
  const mine = site.me.offers[p.id]; // already sent: the same form, filled in and switched off
  const form = el('form', {}, el('fieldset', { disabled: Boolean(mine) },
    el('label', {}, 'Your name', el('input', { name: 'name', required: true, maxLength: 80, value: mine?.name ?? site.me.name, autocomplete: 'name' })),
    el('label', {}, 'Your offer', el('input', { name: 'offer', className: 'money', required: true, inputMode: 'numeric', autocomplete: 'off', placeholder: '₹12,000', value: mine ? rupees(mine.offer) : '' })),
    el('label', { className: 'tick' }, el('input', { type: 'checkbox', name: 'photos', checked: Boolean(mine?.photos) }), 'Send me original photos of this pair'),
    el('label', {}, 'Anything to add', el('textarea', { name: 'note', rows: 3, maxLength: 1000, value: mine?.note ?? '' })),
    mine ? null : el('p', { className: 'small', textContent: `Rony answers at ${site.me.email}. Only Rony sees this. You can send one offer for this pair.` }),
    el('button', { className: 'button', textContent: mine ? 'Offer sent' : 'Send my offer' })),
  el('p', { role: 'status', textContent: mine ? `Rony has your offer and will write to ${site.me.email}.` : '' }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = $('button', form), said = $('[role=status]', form), body = { pair: p.id, ...Object.fromEntries(new FormData(form)) }; button.disabled = true;
    try { site.me.offers[p.id] = (await send('/api/offer', body)).sent; offerBox(p); } catch (err) {
      if (err.sent) { site.me.offers[p.id] = err.sent; offerBox(p); return; } // already sent from another tab
      said.textContent = err.message; button.disabled = false;
    }
  });
  box.replaceChildren(...head, form);
}
$('#sign-out').hidden = !site.signedIn || site.door === 'admin';

/* on the way ---------------------------------------------------------------- */
$('#coming').hidden = $('.can-go').hidden = !waiting.length;
$('#transit').replaceChildren(...waiting.map((p, i) => {
  const li = el('li', {}, boxEnd(p), el('p', { className: 'waybill' }, el('b', { textContent: p.source ?? 'On its way' }), el('span', { textContent: `Bought ${monthName(p.month)}` })));
  li.style.setProperty('--i', i); return li;
}));
new IntersectionObserver(([e], io) => { if (e.isIntersecting) { $('#coming').classList.add('is-in'); io.disconnect(); } }, { threshold: 0.35 }).observe($('#transit'));

/* sizes: a real pair stands at its mark on the tape --------------------------- */
// my three sizes, fixed: anything else in the collection is not on the tape
$('#sizes').replaceChildren(...[10, 10.5, 11].map((size) => {
  const l = pairs.filter((p) => Number(p.size) === size);
  const p = [...l].filter((x) => x.cut || x.images[0]).sort((a, b) => Boolean(b.cut) - Boolean(a.cut) || (a.grail ?? 99) - (b.grail ?? 99) || Boolean(b.collab) - Boolean(a.collab) || b.index - a.index)[0];
  const by = [...Map.groupBy(l, (x) => x.brand)].sort((a, b) => b[1].length - a[1].length).slice(0, 3).map(([n, x]) => `${x.length} ${n}`);
  const b = el('button', { type: 'button', ariaLabel: `Show the ${l.length} pairs in UK ${size}` },
    p ? standing(p) : null,
    el('span', { className: 'mark-at' }, el('b', { textContent: size })), el('strong', { textContent: `${l.length} ${l.length === 1 ? 'pair' : 'pairs'}` }), el('span', { textContent: say(by) }));
  b.addEventListener('click', () => { search.value = `uk${size}`; all = false; list(); $('#collection').scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); });
  return el('li', {}, b);
}));

/* about and guestbook ---------------------------------------------------------- */
$('#about-text').replaceChildren(...site.about.split(/\n\s*\n/).filter(Boolean).map((t) => el('p', { textContent: t })));
$('#notes').replaceChildren(...site.notes.map((n) => el('li', {}, el('p', { textContent: n.body }), el('span', { textContent: n.name ?? 'A visitor' }))));
$('#guestbook').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target, button = $('button', form);
  button.disabled = true;
  try { await send('/api/note', Object.fromEntries(new FormData(form))); form.reset(); $('#sent').textContent = 'Thank you. It appears here once Rony has read it.'; }
  catch (err) { $('#sent').textContent = err.message; }
  button.disabled = false;
});
