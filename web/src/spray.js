// The street wall behind the title. Drag to spray, in the colours of real pairs. Slow strokes get thick and run.
// The paint lives in two textures: its colour, and how thick it lies. The light then falls on the thickness, so it looks wet.
import * as THREE from 'three';
import { tag } from './tag.js';

const CLEAN = 20, FADE = 5, MOST = 6000; // seconds until the wall clears, seconds that takes, dots per frame
const rand = (a = 1, b = 0) => b + Math.random() * (a - b);
const bell = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.random() * 6.2832);

const dots = `
attribute vec4 aDot; attribute vec4 aInk; uniform vec2 uView; uniform float uScale; varying vec4 vInk; varying float vHard;
void main() { gl_Position = vec4(aDot.x / uView.x * 2. - 1., 1. - aDot.y / uView.y * 2., 0., 1.); gl_PointSize = max(1.2, aDot.z * 2. * uScale); vInk = aInk; vHard = aDot.w; }`;
const inkDot = `
varying vec4 vInk; varying float vHard;
void main() { float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float a = vInk.a * (vHard > .5 ? smoothstep(1., .72, r) : exp(-r * r * 4.) * (1. - r * r)); gl_FragColor = vec4(vInk.rgb * a, a); }`;
const bodyDot = `
varying vec4 vInk; varying float vHard;
void main() { float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float hard = step(.8, vHard), fine = step(.5, vHard) - hard; gl_FragColor = vec4(vec3(hard * sqrt(1. - r * r) * vInk.a), (1. - hard) * (1. - fine) * exp(-r * r * 4.) * vInk.a); }`;
const flat = 'varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const show = `
uniform sampler2D uInk, uBody; uniform vec2 uPx, uView; uniform float uLeft, uEdge; varying vec2 vAt;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float body(vec2 p) { vec4 b = texture2D(uBody, p); return b.r * 1.5 + .7 * (1. - exp(-b.a * .8)); }
void main() {
  vec4 ink = texture2D(uInk, vAt); if (ink.a < .004) discard;
  vec2 at = vAt * uView; float rough = noise(at * .55) * .6 + noise(at * .16) * .4;
  float a = ink.a * mix(.72 + .4 * rough, 1., ink.a); vec3 c = ink.rgb / ink.a; // thin paint misses the pits of the concrete
  float h = body(vAt), dx = body(vAt + vec2(uPx.x, 0.)) - h, dy = body(vAt + vec2(0., uPx.y)) - h;
  vec3 n = normalize(vec3(-dx * 1.7 + (rough - .5) * .1, -dy * 1.7, 1.)), l = normalize(vec3(-.45, .75, .8));
  c *= .8 + .27 * dot(n, l) / l.z; c += pow(max(0., dot(n, normalize(l + vec3(0., 0., 1.)))), 60.) * .55 * smoothstep(.35, 1.1, h);
  float y = (1. - vAt.y) * uView.y, k = clamp(a, 0., 1.) * uLeft * (1. - smoothstep(uEdge, uView.y, y));
  gl_FragColor = vec4(min(c, 1.) * k, k);
}`;

export function createSpray(canvas, { colour, zone, still, free, hand, signBox }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
  const scale = Math.min(devicePixelRatio, 2); renderer.setPixelRatio(scale); renderer.autoClear = false; renderer.setClearColor(0, 0);
  const camera = new THREE.Camera(), view = new THREE.Vector2(1, 1);
  const sheet = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
  const ink = sheet(), body = sheet();

  const geo = new THREE.BufferGeometry(), dot = new THREE.BufferAttribute(new Float32Array(MOST * 4), 4), tint = new THREE.BufferAttribute(new Float32Array(MOST * 4), 4);
  dot.setUsage(THREE.DynamicDrawUsage); tint.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aDot', dot); geo.setAttribute('aInk', tint); geo.setAttribute('position', dot);
  const u = { uView: { value: view }, uScale: { value: scale } }, one = THREE.OneFactor, plain = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending };
  const inkMat = new THREE.ShaderMaterial({ ...plain, uniforms: u, vertexShader: dots, fragmentShader: inkDot, blendSrc: one, blendDst: THREE.OneMinusSrcAlphaFactor });
  // runs keep their round shape (the highest wins), mist adds up
  const bodyMat = new THREE.ShaderMaterial({ ...plain, uniforms: u, vertexShader: dots, fragmentShader: bodyDot, blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.AddEquation, blendSrc: one, blendDst: one, blendSrcAlpha: one, blendDstAlpha: one });
  const rubMat = new THREE.ShaderMaterial({ ...plain, uniforms: u, vertexShader: dots, fragmentShader: inkDot, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const cloud = new THREE.Points(geo, inkMat); cloud.frustumCulled = false; const cloudScene = new THREE.Scene(); cloudScene.add(cloud);
  const seen = { uInk: { value: ink.texture }, uBody: { value: body.texture }, uPx: { value: new THREE.Vector2() }, uView: { value: view }, uLeft: { value: 1 }, uEdge: { value: 1 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: seen, vertexShader: flat, fragmentShader: show, transparent: true, depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
  quad.frustumCulled = false; const quadScene = new THREE.Scene(); quadScene.add(quad);
  const thin = new THREE.ShaderMaterial({ ...plain, uniforms: { k: { value: 1 } }, vertexShader: flat, fragmentShader: 'uniform float k; void main() { gl_FragColor = vec4(k); }', blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor });
  const showMat = quad.material;

  let n = 0, raf = 0, last = 0, on = false, quiet = 0, dirty = false, soon = 0, shown = false, rubs = [];
  let sign = 'none', writing = null, later = 0; // the tag on the wall: none yet, up, or gone
  let runs = [], heavy = new Map(); const hands = new Map();
  const put = (x, y, r, hard, c, a) => { if (n >= MOST) return; dot.array.set([x, y, r, hard], n * 4); tint.array.set([c[0], c[1], c[2], a], n * 4); n++; };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  // One moment of spraying, from a to b. The can gives the same amount every second, so slow means thick.
  function spray(a, b, dt, c, r, much = 1) {
    const far = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.max(1, Math.ceil(far / (r * 0.22))), each = 1 - Math.exp((-much * (dt * 13 + (far / r) * 0.26)) / steps);
    for (let i = 1; i <= steps; i++) put(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps, r * 1.45, 0, c, each);
    for (let i = dt * 1500 + far * 1.1; i > 0; i--) {
      const k = Math.random(), wide = Math.random() < 0.12 ? 1.5 : 0.72;
      put(a.x + (b.x - a.x) * k + bell() * r * wide, a.y + (b.y - a.y) * k + bell() * r * wide, rand(0.4, 1), 0.6, c, rand(0.25, 0.7));
    }
    if (Math.random() < dt * 5) put(b.x + bell() * r * 1.5, b.y + bell() * r * 1.5, rand(1.2, 2.6), 1, c, 1); // the can spits
    if (still || !on) return;
    const cell = `${Math.round(b.x / (r * 0.7))},${Math.round(b.y / (r * 0.7))}`, got = (heavy.get(cell) ?? -rand(0.1)) + dt; heavy.set(cell, got);
    if (got > 0.13) { heavy.set(cell, -rand(0.25)); run(b.x + bell() * r * 0.4, b.y + r * rand(0.5), c, r); }
  }
  // Rubbing takes off only what is under the eraser. Paint still running there stops too.
  function erase(a, b, r) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (r * 0.25)));
    for (let i = 0; i <= steps; i++) { const x = a.x + ((b.x - a.x) * i) / steps, y = a.y + ((b.y - a.y) * i) / steps; rubs.push([x, y, r]); runs = runs.filter((d) => Math.hypot(d.x - x, d.y - y) > r); }
    heavy.clear();
  }
  function run(x, y, c, r) { if (runs.length < 60) runs.push({ x, y, c, w: Math.max(1.1, r * rand(0.08, 0.16)), left: r * rand(1.5, 8), v: rand(45, 130), sway: rand(6) }); }
  function flow(dt) {
    runs = runs.filter((d) => {
      const go = Math.min(d.left, d.v * dt * (0.35 + 0.65 * Math.abs(Math.sin(d.sway + d.y * 0.045)))), steps = Math.ceil(go / (d.w * 0.4));
      for (let i = 0; i < steps; i++) { d.y += go / steps; d.x += Math.sin(d.y * 0.09 + d.sway) * 0.05; put(d.x, d.y, d.w, 1, d.c, 1); }
      d.left -= go; d.w *= 1 - dt * 0.12; d.v *= 1 - dt * 0.45;
      if (d.left > 0.5 && d.v > 8) return true;
      put(d.x, d.y, d.w * 1.45, 1, d.c, 1); return false; // a bead hangs at the end
    });
  }
  // Somebody's hand at work: along each stroke, a short lift between them, and paint that runs where it stops.
  function write(dt) {
    let far = writing.size * 7.5 * dt;
    while (writing && far > 0) {
      const s = writing.strokes[writing.i]; if (!s) { writing = null; return; }
      const from = s.path.getPointAt(Math.min(1, writing.at / s.long)), go = Math.min(far, s.long - writing.at); writing.at += go; far -= go;
      const to = s.path.getPointAt(Math.min(1, writing.at / s.long)); spray(from, to, go / (writing.size * 7.5), writing.c, writing.r, 2.2);
      if (writing.at >= s.long - 0.01) { if (on && Math.random() < 0.6) run(to.x, to.y, writing.c, writing.r * 1.6); writing.i++; writing.at = 0; far -= writing.r * 2; }
    }
  }
  function startSign(atOnce) {
    clearTimeout(later); const c = colour(); if (sign === 'gone' || !c) return;
    const { size, strokes } = tag('SPRAY ME', signBox()); if (size < 8) return;
    sign = 'up'; writing = { strokes, size, i: 0, at: 0, c: rgb(c), r: Math.max(2.2, size * 0.1) };
    if (atOnce) finish(); wake();
  }
  function finish() { while (writing) { write(0.02); if (n > MOST / 2) print(); } print(); }
  // The visitor takes over: the tag fades on a copy of the wall, so their own paint can start at once.
  function leave() {
    clearTimeout(later); const was = sign; sign = 'gone'; writing = null; if (was !== 'up') return;
    if (dirty && !still) {
      const copy = document.createElement('canvas'); copy.className = 'ghost'; copy.width = canvas.width; copy.height = canvas.height; copy.style.height = canvas.style.height; copy.getContext('2d').drawImage(canvas, 0, 0); canvas.after(copy);
      copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-out', fill: 'forwards' }).finished.finally(() => copy.remove());
    }
    wipe();
  }
  function stamp(passes) {
    dot.addUpdateRange(0, n * 4); tint.addUpdateRange(0, n * 4); dot.needsUpdate = tint.needsUpdate = true; geo.setDrawRange(0, n);
    for (const [mat, to] of passes) { cloud.material = mat; renderer.setRenderTarget(to); renderer.render(cloudScene, camera); }
    renderer.setRenderTarget(null); dot.clearUpdateRanges(); tint.clearUpdateRanges(); n = 0;
  }
  function print() {
    if (n) { stamp([[inkMat, ink], [bodyMat, body]]); dirty = true; }
    if (rubs.length) { for (const [x, y, r] of rubs) put(x, y, r, 1, [0, 0, 0], 1); rubs = []; if (dirty) stamp([[rubMat, ink], [rubMat, body]]); n = 0; }
    renderer.clear(); if (dirty) renderer.render(quadScene, camera);
  }
  function wipe() { for (const t of [ink, body]) { renderer.setRenderTarget(t); renderer.clear(); } renderer.setRenderTarget(null); renderer.clear(); seen.uLeft.value = 1; runs = []; heavy.clear(); dirty = false; quiet = 0; }
  // someone paints while the wall is clearing: what is left stays as it looks now
  function keep() {
    quiet = 0; if (seen.uLeft.value === 1) return;
    thin.uniforms.k.value = seen.uLeft.value; quad.material = thin; for (const t of [ink, body]) { renderer.setRenderTarget(t); renderer.render(quadScene, camera); }
    renderer.setRenderTarget(null); quad.material = showMat; seen.uLeft.value = 1;
  }
  function frame(now) {
    raf = 0; const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    for (const h of hands.values()) if (h.on) { let a = h.was; for (const b of h.way.length ? h.way : [h.was]) { if (h.rub) erase(a, b, h.r); else spray(a, b, dt / Math.max(1, h.way.length), h.c, h.r); a = b; } h.was = a; h.way = []; }
    const busy = [...hands.values()].some((h) => h.on);
    if (writing) { if (on) write(dt); else finish(); }
    if (on) flow(dt);
    if (busy || runs.length || sign === 'up') quiet = 0; else quiet += dt;
    if (quiet > CLEAN && dirty) { const k = still || !on ? 1 : (quiet - CLEAN) / FADE; seen.uLeft.value = Math.max(0, 1 - k * k * (3 - 2 * Math.min(1, k))); if (k >= 1) { wipe(); return; } }
    print();
    if (busy || writing || (on && runs.length) || quiet > CLEAN) wake();
    else if (dirty && sign !== 'up') { clearTimeout(soon); const since = now; soon = setTimeout(() => { quiet = CLEAN + 0.01 + Math.max(0, (performance.now() - since) / 1000 - CLEAN - 1); if (dirty) wake(); }, CLEAN * 1000); }
  }
  function wake() { if (raf || !shown || document.hidden) return; clearTimeout(soon); if (performance.now() - last > 200) last = performance.now(); raf = requestAnimationFrame(frame); }
  function resize() {
    const w = canvas.parentElement.clientWidth, h = Math.round(zone());
    if (!w || h < 40 || (w === view.x && h === view.y)) return;
    canvas.style.height = `${h}px`; view.set(w, h); renderer.setSize(w, h, false);
    for (const t of [ink, body]) t.setSize(w * scale, h * scale);
    seen.uPx.value.set(1 / w, 1 / h); seen.uEdge.value = h * 0.8; wipe(); if (sign === 'up') startSign(true);
  }
  function begin(id, x, y, mouse = false) { leave(); keep(); const c = colour(), r = Math.max(12, Math.min(23, view.x * 0.017)) * (c ? 1 : 1.25); hands.set(id, { on: true, rub: !c, was: { x, y }, way: [], c: c && rgb(c), r }); if (id !== 'tap') hand.press(mouse ? null : { x, y }); wake(); }

  /* hands: a mouse paints while pressed. A finger paints sideways or when it rests; up and down still scrolls the page. */
  const area = canvas.parentElement, place = (e) => { const b = area.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  let painted = false; const waits = new Map();
  const drop = (id) => { clearTimeout(waits.get(id)?.timer); waits.delete(id); };
  area.addEventListener('pointerdown', (e) => {
    painted = false; const at = place(e);
    if (e.button || !shown || at.y > view.y || e.target.closest?.('a, button, .cans') || !free(e.clientX, e.clientY)) return;
    if (e.pointerType !== 'touch') { painted = true; begin(e.pointerId, at.x, at.y, true); return; }
    waits.set(e.pointerId, { ...at, timer: setTimeout(() => { drop(e.pointerId); painted = true; begin(e.pointerId, at.x, at.y); }, 230) });
  });
  addEventListener('pointermove', (e) => {
    const h = hands.get(e.pointerId), w = waits.get(e.pointerId); if (!h && !w) return;
    const at = place(e);
    if (h) { h.way.push(...(e.getCoalescedEvents?.() ?? []).map(place)); if (!h.way.length) h.way.push(at); if (e.pointerType === 'touch') hand.move(at); wake(); return; }
    const dx = Math.abs(at.x - w.x), dy = Math.abs(at.y - w.y); if (dx < 6 && dy < 6) return;
    drop(e.pointerId); if (dx > dy) { painted = true; begin(e.pointerId, w.x, w.y); hands.get(e.pointerId).way.push(at); }
  }, { passive: true });
  const lift = (e) => {
    const w = waits.get(e.pointerId), h = hands.get(e.pointerId); drop(e.pointerId);
    if (w && e.type === 'pointerup') { painted = true; begin('tap', w.x, w.y); const t = hands.get('tap'); setTimeout(() => { if (hands.get('tap') === t) hands.delete('tap'); }, 130); } // a tap is a short burst
    if (h) requestAnimationFrame(() => { hands.delete(e.pointerId); hand.lift(e.pointerType === 'touch'); }); // one more frame, so even a quick click leaves a mark
  };
  for (const kind of ['pointerup', 'pointercancel']) addEventListener(kind, lift);
  area.addEventListener('touchmove', (e) => { if (hands.size && e.cancelable) e.preventDefault(); }, { passive: false });
  area.addEventListener('click', (e) => { if (painted) { painted = false; e.stopPropagation(); } }, true); // letting go over a box does not open it
  document.addEventListener('visibilitychange', wake);

  resize();
  return {
    resize, painting: () => hands.size > 0,
    // moving = false holds everything that moves by itself. Painting by hand still works.
    run(moving) { on = moving && !still; if (!on) runs = []; wake(); },
    show(yes) { shown = yes; if (yes) { resize(); wake(); } else { cancelAnimationFrame(raf); raf = 0; hands.clear(); hand.lift(true); } if (yes && sign === 'none') { clearTimeout(later); later = setTimeout(() => startSign(still || !on), still ? 0 : 1300); } },
    leave,
  };
}
