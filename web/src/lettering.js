// Letters cut like shoe panels: a raised edge, a coloured face, a line of stitching.
const ctx = document.createElement('canvas').getContext('2d');
const NS = 'http://www.w3.org/2000/svg';
export const BASE = 80;
const measure = (ch) => { ctx.font = '700 100px "Fredoka"'; return ctx.measureText(ch); };
export const rise = (ch) => measure(ch).actualBoundingBoxAscent;
const bright = (hex) => [1, 3, 5].reduce((s, i, k) => s + parseInt(hex.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][k], 0);

export function paintLetter(el, face) {
  el.style.setProperty('--face', face);
  el.style.setProperty('--thread', bright(face) > 150 ? '#141a24' : '#f6f7f6');
}
// A letter that has been kicked: it flies, spins, drops back and settles.
export function boot(el, far = 1) {
  if (!el || el.dataset.air) return;
  el.dataset.air = '1'; el.style.zIndex = 2;
  el.animate([
    { transform: 'none', easing: 'cubic-bezier(.1,.7,.4,1)' },
    { transform: `translate(${0.75 * far}em, ${-0.62 * far}em) rotate(${250 * far}deg)`, offset: 0.36, easing: 'cubic-bezier(.6,0,.9,.6)' },
    { transform: `translate(${0.12 * far}em, 0) rotate(${350 * far}deg)`, offset: 0.66, easing: 'ease-out' },
    { transform: `translate(${0.05 * far}em, ${-0.13 * far}em) rotate(${362 * far}deg) `, offset: 0.8, easing: 'ease-in' },
    { transform: `rotate(${360 * Math.sign(far)}deg)` },
  ].map((k, i, l) => (i === l.length - 1 ? { transform: `rotate(${far >= 1 ? 360 : 0}deg)` } : k)), { duration: 700 + 420 * Math.abs(far) }).finished.finally(() => { delete el.dataset.air; el.style.zIndex = ''; });
}
export function letter(ch, i) {
  const wide = measure(ch).width, svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${wide} 100`);
  for (const layer of ['depth', 'edge', 'face', 'gloss', 'stitch']) {
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('y', BASE); t.setAttribute('class', layer); t.textContent = ch;
    if (layer === 'depth') t.setAttribute('transform', 'translate(2.5 6)');
    svg.append(t);
  }
  const s = document.createElement('span');
  s.className = 'letter'; s.dataset.ch = ch; s.style.setProperty('--i', i); s.style.width = `${wide / 100}em`;
  s.append(svg);
  return s;
}
