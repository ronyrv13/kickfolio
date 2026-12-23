// What happens on the title, in turns: a sneaker cartwheels over it, a shoelace ties it up, a pair runs across it.
import { BASE, boot, paintLetter, rise } from './lettering.js';
import { dressShoe } from './shoe.js';
import { createLace } from './lace.js';

const REST = 1500; // ms between two acts
const smooth = (k) => k * k * (3 - 2 * k);
const dip = (el, deep = 1) => el?.animate([
  { transform: 'none' }, { transform: `translateY(${4 * deep}%) scale(${1 + 0.12 * deep}, ${1 - 0.2 * deep})`, offset: 0.25, easing: 'ease-out' },
  { transform: `translateY(${-5 * deep}%) scale(.95, 1.07)`, offset: 0.6 }, { transform: 'none' }], { duration: 480 });

export function createRunner(title, styles) {
  const shoes = [0, 1].map(() => { const s = document.createElement('div'); s.className = 'runner'; title.after(s); return s; });
  let stops = [], size = 0, em = 0;

  function measure() {
    const letters = [...title.querySelectorAll('.letter')].filter((s) => /\w/.test(s.dataset.ch));
    em = parseFloat(getComputedStyle(title).fontSize);
    size = em * 0.66;
    for (const s of shoes) s.style.width = `${size}px`;
    stops = letters.map((s) => ({ el: s, x: title.offsetLeft + s.offsetLeft + s.offsetWidth / 2, y: title.offsetTop + s.offsetTop + (em * (BASE - rise(s.dataset.ch) - 3)) / 100 }));
    if (!stops.length) return;
    const first = stops[0], last = stops.at(-1);
    stops.unshift({ x: -size * 1.5, y: first.y }); stops.push({ x: innerWidth + size, y: last.y });
  }
  const place = (shoe, x, y, spin) => { shoe.style.visibility = 'visible'; shoe.style.transform = `translate(${x - size / 2}px, ${y - size * 0.62}px) rotate(${spin}deg) scaleX(-1)`; };
  const hide = () => { for (const s of shoes) s.style.visibility = 'hidden'; };

  /* one: the cartwheel. Each letter gives way as the shoe lands. */
  function cartwheel() {
    const HOP = 0.4; let landed = -1;
    return {
      start(look) { landed = -1; dressShoe(shoes[0], look, true); },
      frame(t, look) {
        const i = Math.floor(t / HOP), k = t / HOP - i;
        if (i >= stops.length - 1) return true;
        const a = stops[i], b = stops[i + 1];
        if (i !== landed) {
          landed = i;
          if (a.el) paintLetter(a.el, look.main); // the shoe leaves its colour behind
          // the last letter does not get stepped on. It gets kicked.
          if (a.el && i === stops.length - 2) boot(a.el, 1.25); else dip(a.el);
        }
        // two lines on a phone: the long way down is one bigger leap
        const lift = size * 0.62 + Math.abs(b.x - a.x) * 0.12;
        // one full turn every second hop, always landing on the sole
        place(shoes[0], a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k - lift * 4 * k * (1 - k), i % 2 ? 360 * smooth(k) : 16 * Math.sin(k * Math.PI * 2));
        return false;
      },
      stop: hide,
    };
  }

  /* three: a pair on the run. Left and right take every second letter, heel first, toe last. */
  function run() {
    const STEP = 0.17; let landed = [];
    const puff = (x, y, colour) => {
      for (let n = 0; n < 4; n++) {
        const bit = document.createElement('i'); bit.className = 'puff'; bit.style.background = colour; title.after(bit);
        const w = em * (0.05 + Math.random() * 0.07); bit.style.width = bit.style.height = `${w}px`;
        bit.animate([{ transform: `translate(${x - size * 0.3}px, ${y - w}px) scale(.5)`, opacity: 0.9 },
          { transform: `translate(${x - size * (0.55 + Math.random() * 0.6)}px, ${y - em * (0.06 + Math.random() * 0.22)}px) scale(1.5)`, opacity: 0 }], { duration: 380 + Math.random() * 200, easing: 'ease-out' }).finished.finally(() => bit.remove());
      }
    };
    return {
      start(look) { landed = [-1, -1]; for (const s of shoes) dressShoe(s, look, true); },
      frame(t, look) {
        let out = 0;
        shoes.forEach((shoe, foot) => {
          // a stride is two steps long: most of it in the air, a short moment on the letter
          const stride = t / STEP / 2 - foot / 2 + 0.5, n = Math.floor(stride), k = stride - n;
          const at = (m) => stops[Math.max(0, Math.min(stops.length - 1, m * 2 + foot))], a = at(n), b = at(n + 1);
          if (n < 0) { shoe.style.visibility = 'hidden'; return; }
          if (n * 2 + foot >= stops.length - 1) { out++; shoe.style.visibility = 'hidden'; return; }
          if (n !== landed[foot]) { landed[foot] = n; if (a.el) { paintLetter(a.el, foot ? look.lid : look.main); dip(a.el, 0.6); puff(a.x, a.y, look.main); } }
          const HOLD = 0.26, f = Math.max(0, (k - HOLD) / (1 - HOLD)), push = Math.min(1, k / HOLD);
          const lift = size * 0.42 + Math.abs(b.y - a.y) * 0.5;
          // on the letter it rolls onto the toe, in the air the heel kicks up, then the toe lifts for the landing
          const spin = f === 0 ? -14 * (1 - push) + 24 * push : 24 + 34 * Math.sin(Math.min(1, f * 1.7) * Math.PI) - 38 * smooth(f);
          place(shoe, a.x + (b.x - a.x) * smooth(f), a.y + (b.y - a.y) * f - lift * 4 * f * (1 - f), spin);
        });
        return out === shoes.length;
      },
      stop: hide,
    };
  }

  const acts = [cartwheel(), createLace(title, () => ({ stops: stops.slice(1, -1), em })), run()];
  let on = false, turn = 0, raf = 0, begun = 0, act = null, look = null;
  function next(now, wait) {
    act?.stop(); act = acts[turn % acts.length]; look = styles[turn % styles.length]; turn++;
    begun = now + wait; act.start(look);
  }
  function frame(now) {
    if (!on) return;
    raf = requestAnimationFrame(frame);
    if (now < begun || stops.length < 3) return;
    if (act.frame((now - begun) / 1000, look)) next(now, REST);
  }
  return {
    run(want) {
      if (want === on) return;
      on = want; cancelAnimationFrame(raf);
      if (!on) { act?.stop(); act = null; return; }
      measure(); next(performance.now(), 700); raf = requestAnimationFrame(frame);
    },
    resize() { if (!on) return; measure(); if (stops.length < 3) return; turn--; next(performance.now(), 300); },
  };
}
