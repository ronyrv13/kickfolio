// A split-flap counter whose cards hang on a shoelace (or, for money, on a gold chain).
const HALF = 130;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const make = (cls) => { const s = document.createElement('span'), i = document.createElement('i'); s.className = cls; s.append(i); return [s, i]; };
const bright = (hex) => [1, 3, 5].reduce((s, i, k) => s + parseInt(hex.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][k], 0);

function flap() {
  const box = document.createElement('span'); box.className = 'flap';
  const top = make('half up'), low = make('half down'), leafA = make('half up leaf'), leafB = make('half down leaf');
  box.append(top[0], low[0], leafA[0], leafB[0]);
  let now = [' '], want = [' '], busy = false;
  // each half remembers its own digit and colour, so a card turns over from one shoe's colour to the next
  const put = ([half, i], [ch, hue]) => {
    i.textContent = ch;
    if (hue) { half.style.setProperty('--face', hue); half.style.setProperty('--ink', bright(hue) > 150 ? '#141a24' : '#f6f7f6'); }
  };
  const all = (v) => [top, low, leafA, leafB].forEach((h) => put(h, v));
  async function turn() {
    busy = true;
    while (want[0] !== now[0]) {
      const next = want;
      put(top, next); put(leafB, next); put(leafA, now);
      leafA[0].style.visibility = 'visible';
      await leafA[0].animate([{ transform: 'rotateX(0)', filter: 'brightness(1)' }, { transform: 'rotateX(-90deg)', filter: 'brightness(.55)' }], { duration: HALF, easing: 'ease-in' }).finished;
      leafA[0].style.visibility = 'hidden'; leafB[0].style.visibility = 'visible';
      const last = want[0] === next[0];
      await leafB[0].animate([{ transform: 'rotateX(90deg)', filter: 'brightness(1.35)' }, { transform: 'rotateX(0)', filter: 'brightness(1)', offset: last ? 0.45 : 1 },
        ...(last ? [{ transform: 'rotateX(20deg)', offset: 0.68 }, { transform: 'rotateX(0)' }] : [])], { duration: last ? HALF * 2.4 : HALF, easing: 'ease-out' }).finished;
      put(low, next); leafB[0].style.visibility = 'hidden'; now = next;
    }
    busy = false;
  }
  all(now);
  return { box, set(ch, hue) { if (ch === want[0]) return; want = [ch, hue]; if (still) { now = want; all(want); } else if (!busy) turn(); } };
}

// layout: '#' is a card, anything else is printed between them, e.g. '₹##,##,###'
export function createFlip(host, layout, look = 'laced') {
  const cards = [];
  host.classList.add('flip', look); host.setAttribute('aria-hidden', 'true');
  host.replaceChildren(...[...layout].map((ch) => {
    if (ch === '#') { const f = flap(); cards.push(f); return f.box; }
    const s = document.createElement('span'); s.className = 'case-mark'; s.textContent = ch; return s;
  }));
  return { size: cards.length, show(text, hue) { [...String(text).padStart(cards.length, ' ')].slice(-cards.length).forEach((ch, i) => cards[i].set(ch, hue)); } };
}
// Rolls up to a number with a few visible flips on the way.
export async function runUp(flip, value) {
  if (!still) for (let k = 1; k <= 9; k++) {
    flip.show(Math.round(value * (1 - (1 - k / 10) ** 2)));
    await new Promise((r) => setTimeout(r, 300));
  }
  flip.show(value);
}
