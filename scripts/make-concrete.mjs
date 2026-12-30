// Draws web/public/concrete.webp, the street wall behind the title. It holds only light and shade, so any colour shows through.
import sharp from 'sharp';
const W = 720, H = 540, px = Buffer.alloc(W * H * 4);
const hash = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
// noise whose edges meet, so the picture can repeat
function noise(x, y, nx, ny, s) {
  const u = (x / W) * nx, v = (y / H) * ny, i = Math.floor(u), j = Math.floor(v), f = (t) => t * t * (3 - 2 * t), a = f(u - i), b = f(v - j), h = (p, q) => hash((p + nx) % nx, (q + ny) % ny, s);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b - 0.5;
}
const pits = Array.from({ length: 150 }, (_, i) => ({ x: hash(i, 1, 9) * W, y: hash(i, 2, 9) * H, r: 0.8 + hash(i, 3, 9) ** 4 * 4 }));
const holes = [[0.17, 0.2], [0.83, 0.2], [0.17, 0.8], [0.83, 0.8]].map(([x, y]) => ({ x: x * W, y: y * H, r: 7.5 }));
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let v = noise(x, y, 4, 3, 1) * 0.16 + noise(x, y, 12, 9, 2) * 0.09 + noise(x, y, 40, 30, 3) * 0.05 + noise(x, y, 240, 180, 4) * 0.07 + (hash(x, y, 5) - 0.5) * 0.05;
  for (const p of [...pits, ...holes]) { // dark inside, a lit lower edge
    const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy) / p.r; if (d > 1.35) continue;
    if (d < 1) v -= (p.r > 7 ? 0.2 : 0.14) * (1 - d ** 4) * (1 - (dy / p.r) * 0.45); else if (dy > 0) v += 0.16 * (1.35 - d);
  }
  const seam = Math.min(x, W - x, y, H - y); if (seam < 1.5) v -= 0.17; else if (x === 2 || y === 2) v += 0.14;
  px.set([v > 0 ? 255 : 20, v > 0 ? 255 : 26, v > 0 ? 255 : 36, Math.min(255, Math.abs(v) * (v > 0 ? 420 : 300))], (y * W + x) * 4);
}
await sharp(px, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 40, alphaQuality: 30 }).toFile('web/public/concrete.webp');
