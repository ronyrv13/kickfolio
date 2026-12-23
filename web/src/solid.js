// Turns a cut-out photo into a rounded solid: thick in the middle, thin at the outline, so it can turn in the light.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new THREE.TextureLoader();
export async function solidShoe(src, aniso) {
  const map = await loader.loadAsync(src);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = aniso;
  const ratio = map.image.width / map.image.height, wide = Math.min(2.5, 1.75 * ratio), high = wide / ratio;
  const nx = 220, ny = Math.max(24, Math.round(nx / ratio)), w = nx + 1, h = ny + 1;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(map.image, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, far = new Float32Array(w * h);
  let sum = 0, seen = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 128) { sum += px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; seen++; }
  const pale = seen ? sum / seen / 255 : 0.5;
  // distance from the outline, in two sweeps
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : far[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) far[y * w + x] = px[(y * w + x) * 4 + 3] < 128 ? 0 : Math.min(at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.41, at(x + 1, y - 1) + 1.41);
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (far[i]) far[i] = Math.min(far[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.41, at(x - 1, y + 1) + 1.41); }
  const round = nx * 0.13;
  let z = far.map((d) => { const k = Math.min(1, d / round); return k * (2 - k); });
  for (let pass = 0; pass < 8; pass++) z = z.map((v, i) => { const x = i % w, y = (i / w) | 0; return x && y && x < w - 1 && y < h - 1 ? (v * 2 + z[i - 1] + z[i + 1] + z[i - w] + z[i + w]) / 6 : v; });
  const group = new THREE.Group();
  // The photo glows a little with its own colours, so it is never greyer than the original. The lamps add the rest,
  // and its own light and dark act as relief, so grain, mesh and stitching catch the moving light.
  const material = new THREE.MeshPhysicalMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.5, bumpMap: map, bumpScale: 1.2, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35, alphaTest: 0.6 });
  for (const dir of [1, -1]) {
    const geo = new THREE.PlaneGeometry(wide, high, nx, ny), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, (dir > 0 ? 0.1 : -0.03) * z[i] * wide);
    geo.computeVertexNormals();
    // the photo already carries its own shading, so the light only hints at the curve
    const n = geo.attributes.normal;
    for (let i = 0; i < n.count; i++) { const x = n.getX(i) * 0.45, y = n.getY(i) * 0.45, l = Math.hypot(x, y, 1); n.setXYZ(i, x / l, y / l, 1 / l); }
    const m = new THREE.Mesh(geo, material); m.castShadow = dir > 0; group.add(m);
  }
  return { group, high, pale };
}

// A true model (.glb), scaled and stood on its sole. This one can turn all the way round.
export async function modelShoe(src) {
  const { scene } = await new GLTFLoader().loadAsync(src);
  const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  scene.position.sub(mid);
  const inner = new THREE.Group(); inner.add(scene);
  if (size.z > size.x) inner.rotation.y = Math.PI / 2; // long side across the box
  const k = Math.min(2.5 / Math.max(size.x, size.z), 1.75 / size.y); inner.scale.setScalar(k);
  scene.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  const group = new THREE.Group(); group.add(inner);
  return { group, high: size.y * k };
}
