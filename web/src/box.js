// Everything that is printed on a box, shared by the wall and the box that opens.
import * as THREE from 'three';
import { drawLogo, logoRatio } from './logos.js';

export const W = 1.9, H = 1.18, D = 3.1, LID = 0.3;

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
export function texture(c, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}

// The end of the box: size label on the left, brand mark on the right, as on a retail box.
export function endTexture(pair, aniso, scale = 1) {
  const [c, g] = canvas(512 * scale, 256 * scale);
  g.scale(scale, scale);
  g.fillStyle = pair.main; g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#f6f7f6'; g.fillRect(22, 26, 316, 204);
  g.fillStyle = '#15181d'; g.textBaseline = 'alphabetic';
  const fit = (text, size, weight, max) => {
    let s = size;
    do { g.font = `${weight} ${s}px "Archivo Variable"`; s -= 2; } while (g.measureText(text).width > max && s > 13);
    return text;
  };
  g.fillText(fit(pair.title, 42, 800, 288), 36, 76);
  g.fillText(fit(pair.nickname ? pair.model : pair.brand, 25, 500, 288), 36, 110);
  g.fillText(fit(pair.sku ?? '', 22, 500, 180), 36, 194);
  g.font = '800 44px "Archivo Variable"'; g.textAlign = 'right';
  g.fillText(String(pair.size), 324, 196); g.textAlign = 'left';
  const bars = pair.all.slice(0, 6);
  bars.forEach((hex, i) => { g.fillStyle = hex; g.fillRect(36 + (i * 288) / bars.length, 206, 288 / bars.length + 0.5, 13); });
  drawLogo(g, pair.brand, 358, 62, 134, 132, pair.mark);
  if (pair.sale) { // the same yellow swing tag as on the page
    g.fillStyle = '#ffd21f'; g.beginPath(); g.moveTo(352, 36); g.lineTo(370, 12); g.lineTo(502, 12); g.lineTo(502, 60); g.lineTo(370, 60); g.closePath(); g.fill();
    g.fillStyle = '#141a24'; g.beginPath(); g.arc(371, 36, 5, 0, 7); g.fill(); g.font = '850 27px "Archivo Variable"'; g.fillText('For sale', 384, 46);
  }
  return texture(c, aniso);
}

// One transparent mark per brand and colour, reused across boxes.
const cache = new Map();
export function markTexture(brand, colour) {
  const key = brand + colour;
  if (!cache.has(key)) {
    const [c, g] = canvas(512, 256);
    drawLogo(g, brand, 8, 8, 496, 240, colour);
    cache.set(key, texture(c));
  }
  return cache.get(key);
}
export const markMaterial = (brand, colour) => new THREE.MeshStandardMaterial({
  map: markTexture(brand, colour), transparent: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
});
export { logoRatio };
