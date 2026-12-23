// Two ends of a shoelace thread through the name, over one letter and under the next, meet in the gap and tie a bow.
// It is drawn twice: once behind the letters, and once in front with a hole for every letter it passes under.
import { paintLetter } from './lettering.js';

const NS = 'http://www.w3.org/2000/svg';
const make = (tag, attrs = {}, ...kids) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
const span = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const smooth = (k) => k * k * (3 - 2 * k);
const spring = (k) => 1 - Math.exp(-6 * k) * Math.cos(k * 14);
// a soft line through all points
const curve = (p) => p.slice(1).reduce((d, b, i) => {
  const a = p[i], z = p[i - 1] ?? a, c = p[i + 2] ?? b;
  return `${d}C${a.x + (b.x - z.x) / 6} ${a.y + (b.y - z.y) / 6} ${b.x - (c.x - a.x) / 6} ${b.y - (c.y - a.y) / 6} ${b.x} ${b.y}`;
}, `M${p[0].x} ${p[0].y}`);
const THREAD = 1.7, TIE = 0.75, HOLD = 1.9, LOOSE = 0.35, GONE = 0.8;

export function createLace(title, sizes) {
  const layers = ['lace lace-under', 'lace'].map((c) => make('svg', { class: c, 'aria-hidden': 'true' }));
  title.before(layers[0]); title.after(layers[1]);
  let ends = [], bow = null, letters = [], tied = false, untied = false, em = 0, knot = null;
  const show = (yes) => { for (const l of layers) l.style.visibility = yes ? 'visible' : 'hidden'; };

  function build(look) {
    const { stops, em: size } = sizes(); em = size; ends = []; letters = []; tied = untied = false;
    for (const l of layers) l.replaceChildren();
    if (stops.length < 3) return;
    const box = stops.map((s) => ({ el: s.el, x: s.x, y: title.offsetTop + s.el.offsetTop, w: s.el.offsetWidth }));
    const second = box.findIndex((b, i) => i && b.el.parentElement !== box[i - 1].el.parentElement), cut = second > 0 ? second : Math.ceil(box.length / 2);
    const words = [box.slice(0, cut), box.slice(cut)], oneLine = Math.abs(words[0][0].y - words[1][0].y) < em * 0.5;
    const right = (b) => b.x + b.w / 2, left = (b) => b.x - b.w / 2;
    knot = oneLine ? { x: (right(words[0].at(-1)) + left(words[1][0])) / 2, y: words[0][0].y + em * 0.52 }
      : { x: (Math.min(...box.map(left)) + Math.max(...box.map(right))) / 2, y: (words[0][0].y + words[1][0].y + em) / 2 };
    const hi = 0.26, lo = 0.74, holes = [];
    const weave = (list, way) => {
      const run = way > 0 ? list : [...list].reverse(), points = [{ x: way > 0 ? -em : innerWidth + em, y: run[0].y + em * 0.5 }];
      run.forEach((b, i) => { points.push({ x: way > 0 ? left(b) : right(b), y: b.y + em * (i % 2 ? hi : lo) }); if (i % 2) holes.push(b); });
      const last = run.at(-1), end = way > 0 ? right(last) : left(last);
      if (!oneLine) points.push({ x: end + way * em * 0.12, y: last.y + em * (way > 0 ? 0.8 : 0.2) });
      points.push(knot);
      return { d: curve(points), list: run };
    };
    const paths = [weave(words[0], 1), weave(words[1], -1)], wide = em * 0.085;
    const strands = (d) => [['#141a24', wide * 1.55, 1], [look.lid, wide, 1], [look.main, wide * 0.42, 0.95, `${wide * 0.55} ${wide * 0.5}`]].map(([stroke, w, o, dash]) =>
      make('path', { d, stroke, 'stroke-width': w, 'stroke-opacity': o, fill: 'none', 'stroke-linejoin': 'round', ...(dash ? { 'stroke-dasharray': dash } : {}) }));
    const area = { x: -2 * em, y: -em, width: innerWidth + 4 * em, height: title.offsetTop + title.offsetHeight + 3 * em };
    layers.forEach((layer, n) => {
      const defs = make('defs'), group = make('g'); layer.append(defs, group);
      if (n) {
        defs.append(make('mask', { id: 'lace-holes', maskUnits: 'userSpaceOnUse', ...area }, make('rect', { ...area, fill: '#fff' }),
          ...holes.map((b) => make('rect', { x: left(b), y: b.y - em * 0.1, width: b.w, height: em * 1.2, fill: '#000' }))));
        group.setAttribute('mask', 'url(#lace-holes)');
      }
      paths.forEach(({ d, list }, i) => {
        const reveal = make('path', { d, stroke: '#fff', 'stroke-width': wide * 2.4, fill: 'none', pathLength: 1, 'stroke-dasharray': '1 2', 'stroke-dashoffset': 1 });
        defs.append(make('mask', { id: `lace-${n}-${i}`, maskUnits: 'userSpaceOnUse', ...area }, reveal));
        const tip = make('g', {}, make('rect', { x: -wide * 0.3, y: -wide * 0.62, width: wide * 3, height: wide * 1.24, rx: wide * 0.3, fill: '#d9dde1', stroke: '#141a24', 'stroke-width': wide * 0.28 }));
        const lace = make('g', { mask: `url(#lace-${n}-${i})` }, ...strands(d));
        group.append(lace, tip); (ends[i] ??= { list, reveal: [], tips: [], line: lace.firstChild }).reveal.push(reveal); ends[i].tips.push(tip);
      });
    });
    for (const e of ends) { e.long = e.line.getTotalLength(); e.passed = 0; }
    // the bow, in parts of the letter height
    const s = (v) => v * em, loop = (m) => `M0 0C${s(m * .22)} ${s(-.42)} ${s(m * .72)} ${s(-.46)} ${s(m * .7)} ${s(-.12)}C${s(m * .68)} ${s(.14)} ${s(m * .26)} ${s(.12)} 0 0`;
    const tail = (m) => `M0 0C${s(m * .1)} ${s(.16)} ${s(m * .36)} ${s(.2)} ${s(m * .3)} ${s(.5)}`;
    const part = (d) => make('g', {}, ...strands(d));
    bow = { all: make('g'), loops: [-1, 1].map((m) => part(loop(m))), tails: [-1, 1].map((m) => part(tail(m))),
      knot: make('rect', { x: -wide * 1.1, y: -wide, width: wide * 2.2, height: wide * 2, rx: wide * 0.7, fill: look.lid, stroke: '#141a24', 'stroke-width': wide * 0.3 }) };
    bow.all.append(...bow.tails, ...bow.loops, bow.knot); layers[1].append(bow.all);
    letters = box;
  }
  function thread(e, k, look) {
    for (const r of e.reveal) r.setAttribute('stroke-dashoffset', 1 - k);
    const at = e.line.getPointAtLength(e.long * k), was = e.line.getPointAtLength(Math.max(0, e.long * k - 3));
    for (const t of e.tips) { t.setAttribute('transform', `translate(${at.x} ${at.y}) rotate(${(Math.atan2(at.y - was.y, at.x - was.x) * 180) / Math.PI})`); t.setAttribute('visibility', k > 0.995 ? 'hidden' : 'inherit'); }
    // each letter takes the colour as the tip goes past
    const way = e.list.length > 1 && e.list[1].x < e.list[0].x ? -1 : 1;
    while (look && e.passed < e.list.length && ((at.x - e.list[e.passed].x) * way > 0 || k === 1)) paintLetter(e.list[e.passed++].el, look.main);
  }
  const grow = (node, x, y = x) => node.setAttribute('transform', `scale(${Math.max(0.0001, x)} ${Math.max(0.0001, y)})`);

  return {
    start(look) { build(look); show(false); },
    frame(t, look) {
      if (!letters.length) return true;
      show(true);
      const tie = t - THREAD, out = tie - TIE - HOLD, open = span(out, 0, LOOSE), leave = span(out, LOOSE * 0.6, LOOSE * 0.6 + GONE);
      for (const e of ends) thread(e, out < 0 ? smooth(span(t, 0, THREAD)) : 1 - leave * leave, out < 0 ? look : null);
      if (tie > TIE * 0.55 && !tied) { // pulled tight: the whole name is squeezed towards the knot, then springs back
        tied = true;
        for (const b of letters) { const d = Math.max(-1, Math.min(1, (knot.x - b.x) / (em * 3))); b.el.animate([{ transform: 'none' }, { transform: `translateX(${d * 9}%) rotate(${d * 5}deg) scale(.93, 1.04)`, offset: 0.3 }, { transform: `translateX(${d * -3}%) scale(1.02, .99)`, offset: 0.62 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' }); }
      }
      const held = Math.max(0, tie - TIE), k = span(tie, 0, TIE);
      bow.all.setAttribute('visibility', tie > 0 && open < 1 ? 'inherit' : 'hidden');
      bow.all.setAttribute('transform', `translate(${knot.x} ${knot.y + em * 0.02 * Math.sin(held * 3)}) rotate(${5 * Math.sin(held * 4.2) * Math.exp(-held * 1.1)})`);
      grow(bow.knot, spring(span(k, 0, 0.6)) * (1 - open));
      bow.loops.forEach((l, i) => grow(l, spring(span(k, 0.15 + i * 0.12, 1)) * (1 - open)));
      bow.tails.forEach((l) => grow(l, 1, smooth(span(k, 0.05, 0.6)) * (1 - open) + open * 1.3 * (1 - open)));
      return leave >= 1;
    },
    stop() { show(false); },
  };
}
