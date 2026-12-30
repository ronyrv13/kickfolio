// A steel cupboard in the wall: five spray cans, each in the liveliest colour of one real pair, and an eraser.
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lively = (hex) => { const v = parts(hex); return Math.max(...v) - Math.min(...v); };
const hue = (hex) => { const [r, g, b] = parts(hex), m = Math.max(r, g, b), d = m - Math.min(r, g, b) || 1; return 60 * (m === r ? ((g - b) / d + 6) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4); };
export const CAN = '<svg viewBox="0 0 26 50" aria-hidden="true"><path class="cap" d="M10 1h6v5h-6z" fill="#f6f7f6"/><path d="M8 6h10v5H8z" fill="#141a24"/><path d="M3 18c0-5 5-7 10-7s10 2 10 7z" fill="#c9cdd0"/><path d="M3 18h20v29q0 2-2 2H5q-2 0-2-2z" fill="var(--can)"/><path d="M3 27h20v10H3z" fill="#f6f7f6" opacity=".88"/><path d="M6 19h3v29H6z" fill="#fff" opacity=".45"/><path d="M19 18h4v29q0 2-2 2h-2z" fill="#000" opacity=".2"/></svg>';

export const ERASER = '<svg viewBox="0 0 60 34" aria-hidden="true"><rect x="1" y="1" width="58" height="32" rx="5" fill="#f3f1ea"/><path d="M1 24h58v4q0 5-5 5H6q-5 0-5-5z" fill="#000" opacity=".14"/><path d="M13 1h41q5 0 5 5v22q0 5-5 5H13z" fill="#1c2430"/><path d="M13 1h41q5 0 5 5v2H13z" fill="#fff" opacity=".14"/><text x="36" y="22.5" text-anchor="middle" font-size="14" fill="#f3f1ea">Eraser</text></svg>';
// The name is painted in a blend of the pair's own colours, the can's first. Dark ones are lifted until they read on the steel.
const lit = (hex) => { let v = parts(hex); while (v[0] * 0.299 + v[1] * 0.587 + v[2] * 0.114 < 135) v = v.map((c) => c + (255 - c) * 0.08 + 0.5); return `rgb(${v.map(Math.round).join(' ')})`; };
const blend = (x) => { const c = [x.colour, ...x.p.all.filter((o) => o !== x.colour)].slice(0, 3).map(lit); return `linear-gradient(90deg, ${c[0]} 15%, ${c.slice(1).join(', ') || c[0]})`; };

export function createCans(row, pairs, { still, onPick, onUse }) {
  const pool = pairs.map((p) => ({ p, colour: [...p.all].sort((a, b) => lively(b) - lively(a))[0] })).filter((x) => lively(x.colour) > 70);
  const name = document.createElement('p'), more = document.createElement('button'), set = document.createElement('div'), shelf = document.createElement('div'), edge = document.createElement('div'), shutter = document.createElement('div'), eraser = document.createElement('button'); let now = null, busy = false;
  more.type = 'button'; more.className = 'more-cans'; more.textContent = 'New colours'; set.className = 'can-set'; set.setAttribute('role', 'group'); set.setAttribute('aria-label', 'Spray paint colours');
  const shake = (svg) => { if (!still) svg.animate([0, -13, 11, -13, 11, -9, 5, 0].map((d, i) => ({ transform: `translateY(${i % 2 ? -7 : 0}px) rotate(${d}deg) scale(1.2)` })), { duration: 560, easing: 'ease-in-out' }); };
  function pick(x, button, picked = false) {
    now = x; for (const b of [...set.children, eraser]) b.setAttribute('aria-pressed', String(b === button));
    name.textContent = x ? x.p.title : 'Rub to erase'; name.style.backgroundImage = x ? blend(x) : 'linear-gradient(#f3f1ea, #f3f1ea)';
    if (!still) name.animate([{ opacity: 0, transform: 'translateY(40%)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); onPick(x?.colour ?? null, picked);
  }
  function fill() {
    const mixed = [...pool].sort(() => Math.random() - 0.5), chosen = [];
    // first try five clearly different colours, then settle for less
    for (const gap of [45, 25, 8, 0]) for (const x of mixed) if (chosen.length < 5 && !chosen.includes(x) && chosen.every((c) => c.p.title !== x.p.title && Math.min(Math.abs(hue(c.colour) - hue(x.colour)), 360 - Math.abs(hue(c.colour) - hue(x.colour))) >= gap)) chosen.push(x);
    set.replaceChildren(...chosen.map((x) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'can'; b.innerHTML = CAN; b.style.setProperty('--can', x.colour);
      b.setAttribute('aria-label', `Spray in the colour of ${x.p.full}`); b.title = x.p.full; b.addEventListener('click', () => { pick(x, b, true); shake(b.firstChild); onUse(); });
      return b;
    }));
    if (chosen[0]) pick(chosen[0], set.firstChild);
  }
  // the shutter comes down, the cans change behind it, and it rolls up again
  const roll = (from, to, duration, delay = 0) => shutter.animate([{ transform: `translateY(${from}%)` }, { transform: `translateY(${to}%)` }], { duration, delay, fill: 'both', easing: 'cubic-bezier(.5,0,.3,1)' }).finished;
  async function change() {
    if (still) { fill(); return; }
    if (busy) return;
    busy = true;
    try { await roll(-102, 0, 240); fill(); await roll(0, -102, 420, 110); } finally { busy = false; }
  }
  shelf.className = 'shelf'; edge.className = 'shelf-edge'; shutter.className = 'shutter'; name.className = 'can-name';
  eraser.type = 'button'; eraser.className = 'eraser'; eraser.innerHTML = ERASER; eraser.setAttribute('aria-label', 'Eraser'); eraser.title = 'Rub paint off the wall'; eraser.addEventListener('click', () => { pick(null, eraser, true); onUse(); });
  more.addEventListener('click', change); shelf.append(set, eraser, shutter); edge.append(name, more); row.append(shelf, edge); fill();
  if (!still) roll(0, -102, 520, 700);
  return { colour: () => now?.colour ?? null }; // no colour: the eraser is in hand
}
