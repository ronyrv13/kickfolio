// The box that opens when you pick a pair: drops in, lid swings back, tissue parts, the card rises.
import * as THREE from 'three';
import { W, H, D, LID, endTexture, markMaterial, texture } from './box.js';
import { modelShoe, solidShoe } from './solid.js';

const ease = (x) => 1 - (1 - x) ** 3;
const back = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const span = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

export function createOpening(canvas, still) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const sky = new THREE.HemisphereLight(0xffffff, 0x9aa0a6, 2); scene.add(sky);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-4, 8, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 24 });
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.24 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // the show: a spotlight snaps on, light spills from the box, and a lamp sweeps across the shoe
  const spot = new THREE.SpotLight(0xfff4e2, 0, 14, 0.42, 0.7); spot.position.set(-1.6, 7.2, 4.4); spot.target.position.set(0, 1.9, 0); scene.add(spot, spot.target);
  const inside = new THREE.PointLight(0xffffff, 0, 5); inside.position.set(0, 0.7, 0);
  const sweep = new THREE.PointLight(0xffffff, 0, 9); scene.add(sweep);
  const rims = [-1, 1].map((x) => { const l = new THREE.PointLight(0xffffff, 0, 8); l.position.set(x * 2.9, 2.6, -1.5); scene.add(l); return l; });
  const fade = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d'), img = g.createImageData(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const v = (y / 127) ** 1.7, half = 0.3 + 0.7 * (1 - y / 127), e = Math.max(0, 1 - Math.abs(x / 63.5 - 1) / half); img.data.set([255, 255, 255, 255 * v * Math.min(1, e * 1.6) * e], (y * 128 + x) * 4); }
    g.putImageData(img, 0, 0); return new THREE.CanvasTexture(c);
  })();
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.4), new THREE.MeshBasicMaterial({ map: fade, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.set(0, H + 1.75, -0.7);
  const MOTES = 70, seeds = Array.from({ length: MOTES }, () => [Math.random(), Math.random(), Math.random(), Math.random()]);
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3)), new THREE.PointsMaterial({ size: 0.035, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  dust.frustumCulled = false;
  scene.add(beam, dust);

  let box = null, parts = null, begun = 0, live = false, turn = 0, pull = 0, grab = null, shown = 0;
  const FLAT = 0.7; // a photo has no other side, so it never turns all the way round
  canvas.addEventListener('pointerdown', (e) => { if (!parts?.shoe) return; grab = { x: e.clientX, from: pull }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (!grab) return; pull = grab.from + (e.clientX - grab.x) * 0.008; if (!parts.round) pull = Math.max(-FLAT, Math.min(FLAT, pull)); if (!live) once(); });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { grab = null; });
  const once = () => { turn = pull; pose(9); renderer.render(scene, camera); };

  const slab = (w, h, d, material, x, y, z, parent) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };
  const plane = (w, h, material, parent) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); parent.add(m); return m; };

  function card(pair) {
    const c = document.createElement('canvas'); c.width = 900; c.height = 600;
    const g = c.getContext('2d');
    pair.all.slice(0, 6).forEach((hex, i, l) => { g.fillStyle = hex; g.fillRect((i * 900) / l.length, 0, 900 / l.length + 1, 600); });
    g.fillStyle = '#f6f7f6'; g.fillRect(60, 330, 780, 210);
    g.fillStyle = '#141a24';
    let s = 92; do { g.font = `600 ${s}px "Fredoka"`; s -= 4; } while (g.measureText(pair.title).width > 720);
    g.fillText(pair.title, 88, 438);
    g.font = '500 38px "Archivo Variable"'; g.fillText('Photo to come', 90, 505);
    return texture(c);
  }

  function build(pair) {
    if (box) { scene.remove(box); box.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); }
    box = new THREE.Group(); scene.add(box);
    const paint = (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.8 });
    const main = paint(pair.main), lidMat = paint(pair.lid), tall = H - 0.04, w = W - 0.06, d = D - 0.06, k = 0.04;
    slab(w, k, d, main, 0, k / 2, 0, box);
    slab(k, tall, d, main, -w / 2 + k / 2, tall / 2, 0, box);
    slab(k, tall, d, main, w / 2 - k / 2, tall / 2, 0, box);
    slab(w, tall, k, main, 0, tall / 2, d / 2 - k / 2, box);
    slab(w, tall, k, main, 0, tall / 2, -d / 2 + k / 2, box);
    const end = plane(W - 0.1, H - LID - 0.04, new THREE.MeshStandardMaterial({ map: endTexture(pair, 8, 2), roughness: 0.7 }), box);
    end.position.set(0, (H - LID) / 2, d / 2 + 0.004);
    const side = plane(1.5, 0.75, markMaterial(pair.brand, pair.mark), box);
    side.position.set(w / 2 + 0.004, (H - LID) / 2, 0); side.rotation.y = Math.PI / 2;

    // lid hinged on the back edge
    const hinge = new THREE.Group(); hinge.position.set(0, H - LID, -D / 2); box.add(hinge);
    slab(W, k, D, lidMat, 0, LID - k / 2, D / 2, hinge);
    slab(k, LID, D, lidMat, -W / 2 + k / 2, LID / 2, D / 2, hinge);
    slab(k, LID, D, lidMat, W / 2 - k / 2, LID / 2, D / 2, hinge);
    slab(W, LID, k, lidMat, 0, LID / 2, D - k / 2, hinge);
    slab(W, LID, k, lidMat, 0, LID / 2, k / 2, hinge);
    const top = plane(1.5, 0.75, markMaterial(pair.brand, pair.lidMark), hinge);
    top.rotation.x = -Math.PI / 2; top.position.set(0, LID + 0.004, D / 2);

    // tissue paper: two crumpled sheets
    const paper = new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.95, side: THREE.DoubleSide, flatShading: true });
    const sheets = [-1, 1].map((dir) => {
      const g = new THREE.PlaneGeometry(w / 2 + 0.12, d - 0.14, 7, 10), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(i * 12.9) * 0.028);
      g.rotateX(-Math.PI / 2); g.translate(-dir * (w / 4 + 0.02), 0, 0); g.computeVertexNormals();
      const m = new THREE.Mesh(g, paper); m.receiveShadow = m.castShadow = true;
      m.position.set(dir * (w / 2 - 0.07), H - LID - 0.12, 0); box.add(m); return m;
    });
    // stands in for the shoe until there is a photograph
    const photo = plane(2.1, 1.4, new THREE.MeshStandardMaterial({ map: card(pair), roughness: 0.6, side: THREE.DoubleSide }), box);
    photo.castShadow = true;
    const mine = { hinge, sheets, photo, shoe: null, came: null };
    parts = mine; turn = pull = 0; grab = null;
    const glow = new THREE.Color(pair.grail ? '#ffcf6b' : '#ffe9cf'), tones = [pair.lid, pair.main].map((h) => new THREE.Color(h).lerp(new THREE.Color('#ffffff'), 0.3));
    inside.color = beam.material.color = dust.material.color = glow; rims.forEach((l, i) => { l.color = tones[i]; }); box.add(inside);
    canvas.parentElement.classList.remove('is-lit');
    if (!pair.cut && !pair.model3d) { if (pair.images[0]) print(pair.face ?? pair.images[0], mine); return; }
    photo.scale.setScalar(0); mine.photo = null; box.remove(photo);
    mine.round = Boolean(pair.model3d);
    (pair.model3d ? modelShoe(`/media/${pair.model3d}.glb`).catch((e) => { if (!pair.cut) throw e; mine.round = false; return solidShoe(`/media/${pair.cut}-c.webp`, 16); }) : solidShoe(`/media/${pair.cut}-c.webp`, 16)).then(({ group, high, pale = 0.5 }) => {
      if (parts !== mine) return;
      box.add(group); mine.shoe = group; mine.high = high; mine.dim = 1.35 - 1.2 * pale; mine.came = (performance.now() - begun) / 1000;
      if (!live) once();
    }).catch((e) => console.warn('shoe picture unavailable', e));
  }

  // no cut-out of this shoe: the photograph itself comes out of the box, with a white border like a print
  function print(file, mine) {
    const img = new Image();
    img.onload = () => {
      if (parts !== mine) return;
      const k = 900 / Math.max(img.naturalWidth, img.naturalHeight), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k), edge = 28;
      const c = document.createElement('canvas'); c.width = w + edge * 2; c.height = h + edge * 2;
      const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, edge, edge, w, h);
      const fit = Math.min(2.1 / c.width, 1.7 / c.height), m = mine.photo.material;
      mine.photo.geometry.dispose(); mine.photo.geometry = new THREE.PlaneGeometry(c.width * fit, c.height * fit);
      m.map.dispose(); m.map = texture(c);
      if (!live) once();
    };
    img.onerror = () => console.warn('shoe picture unavailable', file);
    img.src = `/media/${file}.webp`;
  }

  function pose(t) {
    const drop = span(t, 0, 0.42);
    box.position.y = 3.4 * (1 - drop * drop);
    const hit = span(t, 0.42, 0.66);
    box.scale.set(1 + 0.05 * Math.sin(hit * Math.PI), 1 - 0.08 * Math.sin(hit * Math.PI), 1);
    box.rotation.y = -0.62 + 0.1 * ease(span(t, 0.5, 2));
    parts.hinge.rotation.x = -1.95 * back(span(t, 0.7, 1.35));
    const part = ease(span(t, 1.1, 1.7));
    parts.sheets[0].rotation.z = 1.75 * part; parts.sheets[1].rotation.z = -1.75 * part;
    const lit = ease(span(t, 0.8, 1.5)), flick = still || t > 1.35 ? 1 : 0.55 + 0.45 * Math.sin(t * 60);
    sky.intensity = 2 - 1.15 * lit; sun.intensity = 2.4 - 1.5 * lit;
    const k = parts.dim ?? 1; // white shoes need far less light than black ones
    spot.intensity = 150 * k * lit * flick; rims[0].intensity = rims[1].intensity = 22 * lit;
    const flash = Math.max(0, 1 - Math.abs(t - 1.55) / 0.55);
    inside.intensity = lit * (9 + 30 * flash);
    beam.material.opacity = lit * (0.2 + 0.5 * flash + 0.03 * Math.sin(t * 1.3)); beam.lookAt(camera.position.x, beam.position.y, camera.position.z);
    if (lit > 0.05) canvas.parentElement.classList.add('is-lit');
    const pass = ease(span(t, 1.9, 3.3)), roam = Math.max(0, t - 3.3);
    sweep.position.set(-3.4 + 6.8 * pass - 3.4 * (1 - Math.cos(roam * 0.7)), 2.9 + 0.4 * Math.sin(roam * 0.5), 2.3);
    sweep.intensity = lit * 15 * k;
    dust.material.opacity = 0.75 * lit;
    const spots = dust.geometry.attributes.position;
    seeds.forEach(([a, b, c, d], i) => { const up = (b + t * (0.05 + 0.07 * c)) % 1; spots.setXYZ(i, (a - 0.5) * (1.3 + up * 1.8) + 0.08 * Math.sin(t + d * 9), H * 0.6 + up * 3.4, (c - 0.5) * 1.6); });
    spots.needsUpdate = true;
    // a slow download starts its own rise, so the shoe never pops in
    const from = still ? 0 : Math.max(1.3, parts.came ?? 1.3), rise = back(span(t, from, from + 0.8));
    const thing = parts.shoe ?? parts.photo;
    if (!thing) return;
    thing.visible = t > from - 0.05;
    if (parts.shoe) {
      thing.position.set(0, 0.2 + (H + parts.high / 2 - 0.02) * rise + (still ? 0 : 0.035 * Math.sin((t - from) * 1.6) * rise), 0.1);
      thing.rotation.set(-0.04, 0.22 * rise + turn + (1 - rise) * 0.9, 0); thing.scale.setScalar(0.55 + 0.45 * rise);
    } else {
      thing.position.set(0, 0.35 + 1.75 * rise, 0.1);
      thing.rotation.set(-0.08, 0.5 * rise, 0); thing.scale.setScalar(0.7 + 0.3 * rise);
    }
  }

  function size() {
    const { clientWidth: w, clientHeight: h } = canvas; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const far = Math.max(9.8, 8.6 / camera.aspect);
    camera.position.set(0, far * 0.42, far); camera.lookAt(0, 1.35, 0); camera.updateProjectionMatrix();
  }
  new ResizeObserver(() => { size(); if (box && !live) renderer.render(scene, camera); }).observe(canvas);

  function frame(now) {
    if (!live) return;
    const t = (now - begun) / 1000;
    // turns gently by itself until someone takes hold of it
    if (!grab && !pull) shown = parts.round ? Math.max(0, t - 2.2) * 0.55 : 0.42 * Math.sin(Math.max(0, t - 2.2) * 0.75); else if (!parts.round) shown *= 0.9;
    turn += (pull + shown - turn) * 0.16;
    pose(t); renderer.render(scene, camera);
    if (canvas.closest('dialog').open && (parts.shoe || t < 12)) requestAnimationFrame(frame); else live = false;
  }
  return {
    play(pair) {
      build(pair); size();
      if (still) { begun = 0; pose(9); renderer.render(scene, camera); return; }
      begun = performance.now();
      if (!live) { live = true; requestAnimationFrame(frame); }
    },
  };
}
