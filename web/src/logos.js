// Brand marks belong to their owners. They are shown only to identify the shoe in the box.
import marks from './logos.json';

export const hasLogo = (brand) => brand in marks;
export const logoRatio = (brand) => (marks[brand] ? marks[brand].box[2] / marks[brand].box[3] : 4);

// Draws the mark inside x, y, w, h. A brand without a mark gets its name set in type.
export function drawLogo(g, brand, x, y, w, h, colour, align = 0.5) {
  g.save();
  g.fillStyle = colour;
  const mark = marks[brand];
  if (!mark) {
    g.font = '600 40px "Fredoka"';
    const size = Math.min(h * 0.9, (40 * w) / g.measureText(brand).width);
    g.font = `600 ${size}px "Fredoka"`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(brand, x + w / 2, y + h / 2);
  } else {
    const [bx, by, bw, bh] = mark.box;
    const s = Math.min(w / bw, h / bh);
    g.translate(x + (w - bw * s) * align, y + (h - bh * s) / 2);
    g.scale(s, s); g.translate(-bx, -by);
    for (const { d, t } of mark.paths) {
      g.save(); if (t) g.transform(...t); g.fill(new Path2D(d)); g.restore();
    }
  }
  g.restore();
}

export function logoSvg(brand) {
  const mark = marks[brand];
  if (!mark) { const s = document.createElement('span'); s.className = 'logo logo-word'; s.textContent = brand; return s; }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', mark.box.join(' '));
  svg.setAttribute('class', 'logo'); svg.setAttribute('aria-hidden', 'true');
  for (const { d, t } of mark.paths) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d); if (t) p.setAttribute('transform', `matrix(${t})`);
    svg.append(p);
  }
  return svg;
}

export function drawInto(group, brand, { x, y, w, h }, flip) {
  const mark = marks[brand]; group.replaceChildren(); if (!mark) return;
  const [bx, by, bw, bh] = mark.box, s = Math.min(w / bw, h / bh), left = x + (w - bw * s) / 2, up = y + (h - bh * s) / 2;
  group.setAttribute('transform', `${flip ? `translate(${2 * x + w} 0) scale(-1 1) ` : ''}translate(${left} ${up}) scale(${s}) translate(${-bx} ${-by})`);
  for (const { d, t } of mark.paths) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d); if (t) p.setAttribute('transform', `matrix(${t})`); group.append(p);
  }
}
