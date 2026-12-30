// "SPRAY ME" the way somebody would tag it: single strokes, leaning, a quick underline and an arrow to the cans.
import * as THREE from 'three';

// [round or straight, points]. One unit is the height of a letter.
const P = [[0, 0.05, 1.04, 0.07, -0.02], [1, -0.06, 0.06, 0.38, -0.02, 0.6, 0.25, 0.42, 0.5, 0.06, 0.56]];
const HAND = {
  S: [[1, 0.66, 0.1, 0.34, -0.03, 0.07, 0.2, 0.3, 0.47, 0.57, 0.75, 0.31, 1.02, -0.08, 0.9]], P, R: [...P, [0, 0.2, 0.55, 0.68, 1.08]],
  A: [[0, -0.04, 1.02, 0.32, -0.04, 0.6, 1.04], [0, 0.04, 0.7, 0.62, 0.6]], Y: [[0, 0, 0, 0.3, 0.5], [1, 0.66, -0.06, 0.32, 0.5, 0.16, 0.95, -0.04, 1.2]],
  M: [[0, 0, 1.02, 0.08, -0.02, 0.37, 0.62, 0.7, -0.04, 0.76, 1.04]], E: [[1, 0.58, 0.02, 0.2, 0, 0.03, 0.25, 0.3, 0.47, 0.03, 0.74, 0.2, 1, 0.6, 0.95]],
};
const RIGHT = [[1, 0, 0.8, 0.55, 0.62, 0.98, 0.26, 0.78, 0, 0.56, 0.3, 0.9, 0.7, 1.6, 0.62, 2.3, 0.42], [0, 1.92, 0.14, 2.34, 0.41, 2.02, 0.78]];
const UP = [[1, 0, 0.86, 0.45, 0.84, 0.75, 0.5, 0.78, -0.08], [0, 0.48, 0.22, 0.78, -0.1, 1.06, 0.24]];

export function tag(text, { x, y, w, h, up }) {
  const list = []; let at = 0;
  const add = ([round, ...n], dx, turn = 0) => list.push([round, n.map((v, i) => (i % 2 ? v : v + dx + (1 - n[i + 1]) * 0.16)), turn]);
  [...text].forEach((ch, i) => { if (ch === ' ') { at += 0.42; return; } for (const s of HAND[ch]) add(s, at, i % 2 ? 0.05 : -0.03); at += ch === 'M' ? 1 : 0.84; });
  add([1, 0.5, 1.3, at * 0.35, 1.22, at * 0.7, 1.2, at - 0.25, 1.12], 0); at += 0.12;
  for (const s of up ? UP : RIGHT) add(s, at);
  at += up ? 1.2 : 2.5;
  const size = Math.min(h / 1.55, w / (at + 0.3)), left = x + size * 0.15, top = y + (h - size * 1.34) / 2;
  return { size, strokes: list.map(([round, n, turn]) => {
    const pts = Array.from({ length: n.length / 2 }, (_, i) => new THREE.Vector3(left + n[i * 2] * size, top + (n[i * 2 + 1] + turn) * size, 0));
    const path = round ? new THREE.CatmullRomCurve3(pts) : pts.slice(1).reduce((c, p, i) => { c.add(new THREE.LineCurve3(pts[i], p)); return c; }, new THREE.CurvePath());
    return { path, long: path.getLength() };
  }) };
}
