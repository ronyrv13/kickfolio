// The little sneaker: used by the title runner and as the kicking cursor. Wears a real pair's colours and brand.
import art from './shoe.svg';
import { drawInto } from './logos.js';
import { swatches } from './colours.js';

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function hsl(hex) {
  const [r, g, b] = rgb(hex).map((v) => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: d, l: (max + min) / 2 };
}
// A running order where each shoe looks clearly different from the last few.
export function looks(pairs, count = 16) {
  const pool = pairs.map((p) => {
    const all = swatches(p), main = [...all].sort((a, b) => hsl(b).s - hsl(a).s)[0];
    const lid = all.filter((c) => c !== main).sort((a, b) => Math.abs(hsl(b).l - hsl(main).l) - Math.abs(hsl(a).l - hsl(main).l))[0] ?? '#141a24';
    return { main, lid, brand: p.brand, ...hsl(main) };
  }).filter((x) => x.brand !== 'Gully Labs' && x.s > 0.2);
  const out = [];
  while (out.length < count && pool.length) {
    const score = (x) => out.slice(-5).reduce((s, o, i, l) => {
      const gap = Math.min(Math.abs(o.h - x.h), 360 - Math.abs(o.h - x.h));
      return s + (gap < 40 ? -4 : gap / 60) * ((i + 1) / l.length) - (o.brand === x.brand ? 1.2 : 0);
    }, 0);
    pool.sort((a, b) => score(b) - score(a)); out.push(pool.shift());
  }
  return out;
}
export function dressShoe(host, look, mirrored = false) {
  if (!host.firstChild) host.innerHTML = art;
  host.style.setProperty('--shoe-a', look.main); host.style.setProperty('--shoe-b', look.lid);
  // Wordmarks must stay readable when the shoe faces the other way.
  drawInto(host.querySelector('.mark'), look.brand, { x: 60, y: 34, w: 33, h: 21 }, mirrored && look.brand !== 'Nike');
}
