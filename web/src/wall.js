import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import { stir } from './stir.js';
import { W, H, D, LID, endTexture, markMaterial } from './box.js';

const GAP = 0.05, DROP = 17, FLOOR = 0.07;

export function createWall(canvas, pairs, { still, top, onKick, onCount }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 1, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa0a6, 2.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 120), new THREE.ShadowMaterial({ opacity: 0.26 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  const n = pairs.length;
  const mat = () => new THREE.MeshStandardMaterial({ roughness: 0.82 });
  const bodies = new THREE.InstancedMesh(new RoundedBoxGeometry(W - 0.06, H - LID, D - 0.06, 2, 0.02), mat(), n);
  const lids = new THREE.InstancedMesh(new RoundedBoxGeometry(W, LID, D, 2, 0.03), mat(), n);
  const face = new THREE.PlaneGeometry(W - 0.1, H - LID - 0.04);
  const sideFace = new THREE.PlaneGeometry(1.4, 0.7).rotateY(Math.PI / 2), topFace = new THREE.PlaneGeometry(1.5, 0.75).rotateX(-Math.PI / 2);
  const labels = [], sides = [], tops = [];
  for (const m of [bodies, lids]) {
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    scene.add(m);
  }
  const colour = new THREE.Color();
  pairs.forEach((p, i) => {
    bodies.setColorAt(i, colour.set(p.main));
    lids.setColorAt(i, colour.set(p.lid));
    const m = new THREE.Mesh(face, new THREE.MeshStandardMaterial({ map: endTexture(p, aniso), roughness: 0.7 }));
    m.receiveShadow = true; m.matrixAutoUpdate = false; labels.push(m); scene.add(m);
    const s = new THREE.Mesh(sideFace, markMaterial(p.brand, p.mark)), u = new THREE.Mesh(topFace, markMaterial(p.brand, p.lidMark));
    for (const x of [s, u]) { x.matrixAutoUpdate = false; scene.add(x); }
    sides.push(s); tops.push(u);
  });

  // slight, repeatable untidiness: nobody stacks boxes perfectly
  const rand = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) - 0.5; };

  let rows = 8, cols = 12, share = 0.6, target = n, focus = 0, hover = -1;
  const t = new Float32Array(n).fill(still ? 1 : 0);
  const pull = new Float32Array(n), shove = new Float32Array(n), speed = new Float32Array(n);
  let landed = -1;
  const cam = { x: 0, y: 5, d: 40 };
  let ready = false;

  function goal() {
    const aspect = camera.aspect;
    const width = cols * (W + GAP);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const height = rows * H;
    const full = Math.max((width * 1.09) / aspect, height / share);
    // close-ups follow the height of the first stack: tight on one box, wide once it is full
    const close = Math.min(full, Math.max(4.6, (Math.min(rows, target) * H) / share));
    const view = full + (close - full) * focus;
    const col = Math.floor(Math.max(0, target - 1) / rows);
    const colX = (col - (cols - 1) / 2) * (W + GAP);
    const nudge = aspect > 1 ? view * aspect * 0.12 : 0;
    return { x: (colX - nudge) * focus, y: view * (0.5 - FLOOR), d: view / 2 / tan + D / 2 };
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // The words keep the top of the screen. Use the rest: try every row count, keep the one with the biggest boxes.
    share = Math.max(0.3, 1 - top() / h - FLOOR - 0.045);
    let best = 0;
    for (let r = 4; r <= 24; r++) {
      const size = Math.min((w * 0.92) / (Math.ceil(n / r) * (W + GAP)), (h * share) / (r * H));
      if (size > best) { best = size; rows = r; }
    }
    cols = Math.ceil(n / rows);
    camera.updateProjectionMatrix();
    if (!ready) { Object.assign(cam, goal()); ready = true; }
    const r = Math.max(cols * W, rows * H) * 0.75;
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 90 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.position.set(-12, rows * H + 14, 24);
    sun.target.position.set(0, rows * H * 0.4, 0);
  }

  const o = new THREE.Object3D(), m4 = new THREE.Matrix4(), off = new THREE.Matrix4();
  function place(i) {
    const col = Math.floor(i / rows), row = i % rows;
    const k = t[i];
    const fall = still ? 0 : DROP * (1 - k * k);
    o.position.set((col - (cols - 1) / 2) * (W + GAP) + rand(i, 1) * 0.05, row * H + fall, rand(i, 2) * 0.16 + pull[i] * 0.9 - shove[i] * 1.5);
    o.rotation.set(0, rand(i, 3) * 0.035, (1 - k) * rand(i, 4) * 0.5 + shove[i] * 0.16);
    o.scale.setScalar(k <= 0.001 ? 0.0001 : 1);
    o.updateMatrix();
    bodies.setMatrixAt(i, m4.multiplyMatrices(o.matrix, off.makeTranslation(0, (H - LID) / 2, 0)));
    lids.setMatrixAt(i, m4.multiplyMatrices(o.matrix, off.makeTranslation(0, H - LID / 2, 0)));
    const l = labels[i];
    l.visible = k > 0.001;
    l.matrix.multiplyMatrices(o.matrix, off.makeTranslation(0, (H - LID) / 2, D / 2 - 0.02));
    // side and top marks only exist where that face can be seen
    const open = (q) => q >= n || t[q] < 0.98;
    sides[i].visible = l.visible && (open(i + rows) || pull[i] > 0.05);
    tops[i].visible = l.visible && (row === rows - 1 || open(i + 1) || pull[i] > 0.05);
    if (sides[i].visible) sides[i].matrix.multiplyMatrices(o.matrix, off.makeTranslation(W / 2 - 0.02, (H - LID) / 2, 0));
    if (tops[i].visible) tops[i].matrix.multiplyMatrices(o.matrix, off.makeTranslation(0, H + 0.004, 0));
  }

  let last = 0, running = false;
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    // boxes always finish their own fall, whatever the scrollbar does
    let settledBelow = true, down = 0;
    for (let i = 0; i < n; i++) {
      const want = i < target ? 1 : 0;
      if (want && t[i] < 1) { if (settledBelow || t[i] > 0) t[i] = Math.min(1, t[i] + dt / 0.55); settledBelow = t[i] > 0.09; }
      else if (!want && t[i] > 0) t[i] = Math.max(0, t[i] - dt / 0.4);
      pull[i] += ((i === hover ? 1 : 0) - pull[i]) * Math.min(1, dt * 12);
      // a kicked box is knocked back, then springs home
      if (speed[i] || shove[i]) {
        speed[i] += (-150 * shove[i] - 11 * speed[i]) * dt; shove[i] += speed[i] * dt;
        if (Math.abs(speed[i]) + Math.abs(shove[i]) < 0.002) speed[i] = shove[i] = 0;
      }
      if (t[i] > 0.6) down++;
      place(i);
    }
    if (down !== landed) onCount((landed = down));
    bodies.instanceMatrix.needsUpdate = lids.instanceMatrix.needsUpdate = true;
    const g = goal(), e = still ? 1 : 1 - Math.exp(-dt * 3.2);
    for (const k of ['x', 'y', 'd']) cam[k] += (g[k] - cam[k]) * e;
    camera.position.set(cam.x + cam.d * 0.13, cam.y + cam.d * 0.05, cam.d);
    camera.lookAt(cam.x, cam.y, 0);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  const ray = new THREE.Raycaster(), pt = new THREE.Vector2();
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    pt.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pt, camera);
    const hit = ray.intersectObjects([bodies, lids])[0];
    return hit && t[hit.instanceId] === 1 ? hit.instanceId : -1;
  }
  // boxes slide out under the mouse, and under a finger
  stir(canvas, ({ x, y, finger }) => { hover = pick({ clientX: x, clientY: y }); if (!finger) canvas.classList.toggle('is-hit', hover >= 0); }, () => { hover = -1; });
  canvas.addEventListener('click', (e) => { const i = pick(e); if (i >= 0) onKick(pairs[i], () => { speed[i] = 13; }, e); });

  new ResizeObserver(resize).observe(canvas);
  resize();
  new IntersectionObserver(([e]) => {
    const on = e.isIntersecting;
    if (on && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
    running = on;
  }).observe(canvas);

  return { resize, at: (x, y) => pick({ clientX: x, clientY: y }), set(count, close) { target = count; focus = close; } };
}
