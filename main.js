import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { createBackdrop, createWorld, DESK_Y, LAPTOP_YAW } from './scene.js';
import { createOS } from './os.js';
import { createCloud } from './cloud.js';
import { createDetail } from './detail.js';
import { PROFILE, SECTIONS } from './content.js';

/* The flow of the site: load everything, spin the laptop in, zoom into its screen (os.js), open a company's
   page (detail.js), and all the way back out again. */

const canvas = document.getElementById('stage');
const hintEl = document.getElementById('hint'), loaderEl = document.getElementById('loader');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping;   // the screen's colours come through exactly as drawn
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;        // redrawn only when the laptop has turned
renderer.autoClear = false;
renderer.setClearColor(0x0b0c0e, 0);          // alpha 0 so the desk reflection only shows real objects

/* ================================================================== tweens */
const clamp01 = v => Math.min(1, Math.max(0, v));
const ease = {
  inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuart: t => 1 - Math.pow(1 - t, 4),
};
const tweens = [];
const SPEED = +new URLSearchParams(location.search).get('speed') || 1;   // ?speed=0.25 for slow motion
function tween(dur, onUpdate, onDone) { tweens.push({ t: 0, dur: reduceMotion ? 0.01 : dur / SPEED, onUpdate, onDone }); }
function runTweens(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    const k = clamp01(tw.t / tw.dur);
    tw.onUpdate(k);
    if (k >= 1) { tweens.splice(i, 1); tw.onDone?.(); }
  }
}

/* ================================================================== load */
const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/').preload();
const fonts = ['600 60px "Inter Tight"', '400 30px "Inter Tight"', '500 30px "Inter Tight"', '400 30px "JetBrains Mono"', '800 40px "Prompt"'];
const [gltf] = await Promise.all([
  new GLTFLoader().setDRACOLoader(draco).loadAsync('assets/macbook.glb'),
  ...fonts.map(f => document.fonts.load(f).catch(() => null)),
]).catch(e => {
  loaderEl.textContent = 'This page couldn’t load. Please check your connection and refresh.';
  throw e;
});
draco.dispose();

const backdrop = createBackdrop(renderer);
const { scene, laptop, SW, SH, mountScreen, compile } = createWorld(renderer, gltf);

/* ---------- the live screen ---------- */
const CW = 2048, CH = Math.round(CW * SH / SW);                // the size of its canvas
const os = createOS(CW, CH, PROFILE, SECTIONS, { onExit: () => leaveScreen(), onDetail: (item, i) => openDetail(item, i) });
// Its textures are decoded from sRGB here: copying a canvas into an sRGB texture takes Chrome about ten times as long.
const screenMat = new THREE.ShaderMaterial({
  uniforms: { tBlank: { value: os.blank }, tMenu: { value: os.texture }, uMenu: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D tBlank, tMenu; uniform float uMenu;
    void main() {
      vec3 c = mix(texture2D(tBlank, vUv).rgb, texture2D(tMenu, vUv).rgb, uMenu);
      c = mix(pow(c * 0.9478672986 + 0.0521327014, vec3(2.4)), c * 0.0773993808, vec3(lessThanEqual(c, vec3(0.04045))));
      gl_FragColor = vec4(c * 0.855, 1.0);
      #include <colorspace_fragment>
    }`,
});
const menuShown = k => { screenMat.uniforms.uMenu.value = k; };
const screenPlane = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), screenMat);
mountScreen(screenPlane);
const pxToPlane = (px, py) => new THREE.Vector3((px / CW - 0.5) * SW, (0.5 - py / CH) * SH, 0);

// the idle screen's points, lying just over the display
const cloud = createCloud({ SW, SH, CW, CH });
cloud.setText(os.menuLines());
screenPlane.add(cloud.points);

const detail = createDetail(renderer, { reduceMotion, onBack: () => leaveDetail() });

/* ================================================================== cameras */
const view = { w: 1, h: 1 };
// Each layout frames a box around the laptop; the camera backs off until it fits.
const FRAMES = {
  landscape: { target: new THREE.Vector3(0.0, 0.875, 0.07), dir: new THREE.Vector3(0.30, 0.33, 1).normalize(), w: 0.80, h: 0.44, fov: 30 },
  portrait: { target: new THREE.Vector3(0.015, 0.85, 0.11), dir: new THREE.Vector3(0.15, 0.85, 1).normalize(), w: 0.50, h: 0.4, fov: 40 },
};
const photoCam = new THREE.PerspectiveCamera(30, 1, 0.02, 30), flyCam = new THREE.PerspectiveCamera();
let activeCam = photoCam;
function fitPhotoCam() {
  const f = view.w / view.h < 0.9 ? FRAMES.portrait : FRAMES.landscape;
  photoCam.fov = f.fov;
  photoCam.aspect = view.w / view.h;
  const t = Math.tan(THREE.MathUtils.degToRad(f.fov / 2));
  const d = Math.max(f.h / 2 / t, f.w / 2 / (t * photoCam.aspect));
  photoCam.position.copy(f.target).addScaledVector(f.dir, d);
  photoCam.lookAt(f.target);
  photoCam.updateProjectionMatrix();
}
/** Where a camera sits for the laptop's screen to fill the window. */
function screenFillPose(cam) {
  screenPlane.updateWorldMatrix(true, false);
  const quat = screenPlane.getWorldQuaternion(new THREE.Quaternion());
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quat), up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
  const centre = screenPlane.getWorldPosition(new THREE.Vector3());
  const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const dist = Math.max(SH / 2 / t, SW / 2 / (t * cam.aspect)) * 1.04;
  const pos = centre.clone().addScaledVector(normal, dist);
  return { pos, normal, dist, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, centre, up)) };
}
function fly(to, dur, done) {
  const p0 = flyCam.position.clone(), q0 = flyCam.quaternion.clone();
  tween(dur, k => {
    const e = ease.inOutCubic(k), { pos, quat } = to();        // asked for every frame, in case the window is resized on the way
    flyCam.position.lerpVectors(p0, pos, e);
    flyCam.quaternion.slerpQuaternions(q0, quat, e);
  }, done);
}

/* ================================================================== turning the laptop */
let mode = 'desk';           // desk → zooming → os → opening → detail → closing → os → zooming → desk
let revealed = false, arriving = true;
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();

function startIntro() {
  const from = LAPTOP_YAW - Math.PI * 2 * 1.25, reveal = () => { if (!revealed) { revealed = true; hintEl.classList.add('show'); } };
  if (reduceMotion) { reveal(); return; }
  tween(3.6, k => {
    if (!arriving) return;                                     // already taken hold of
    laptop.rotation.y = from + (LAPTOP_YAW - from) * ease.outQuart(k);
    if (k > 0.75) reveal();                                    // all but still
  }, () => { arriving = false; });
}

// Spinning works like grabbing a turntable: the point under the cursor on the desk turns around the
// laptop's centre, so circling the mouse keeps it spinning. No limit on how far it turns.
let spin = null;             // the drag in progress
let yawVel = 0;              // how fast it's turning, in radians a second
const spinPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(DESK_Y + 0.0035)), spinHit = new THREE.Vector3();
function spinDelta(e) {
  const dxPx = e.clientX - spin.lastX;
  spin.lastX = e.clientX;
  const hit = raycaster.ray.intersectPlane(spinPlane, spinHit);
  if (!hit) { spin.ang = null; return dxPx * 0.0065; }        // above the horizon: plain sideways drag
  const dx = hit.x - laptop.position.x, dz = hit.z - laptop.position.z;
  const ang = Math.atan2(dx, dz), r = Math.hypot(dx, dz);
  let d = dxPx * 0.0065;
  if (spin.ang != null) {
    let da = ang - spin.ang;
    da = ((da + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    const w = clamp01((r - 0.05) / 0.12);                      // right at the centre the angle is unreliable
    d = da * w + d * (1 - w);
    // far from the laptop a big drag is only a small angle, so keep a minimum speed
    const floor = Math.abs(dxPx) * 0.004;
    if (d !== 0 && Math.abs(d) < floor) d = Math.sign(d) * floor;
  }
  spin.ang = ang;
  return d;
}
function turnLaptop(dt) {
  if (spin) {
    laptop.rotation.y += spin.turn;
    // the speed it's let go at: recent movement only, so holding still first means no throw
    yawVel += (spin.turn / dt - yawVel) * (1 - Math.exp(-dt * 22));
    spin.turn = 0;
  } else if (Math.abs(yawVel) > 0.002) {
    laptop.rotation.y += yawVel * dt;
    yawVel *= Math.exp(-dt * 5);
  } else yawVel = 0;
}

/* ================================================================== input */
function setRay(e) {
  ndc.set(e.clientX / view.w * 2 - 1, -(e.clientY / view.h) * 2 + 1);
  raycaster.setFromCamera(ndc, activeCam);
}
/** The point on the laptop's screen under the pointer, in canvas pixels. */
function screenUnderPointer() {
  const hit = raycaster.intersectObject(screenPlane, false)[0];
  return hit ? { px: hit.uv.x * CW, py: (1 - hit.uv.y) * CH } : null;
}

canvas.addEventListener('pointerdown', e => {
  if (mode === 'os') { setRay(e); const s = screenUnderPointer(); os.pointer(s?.px, s?.py, 'click'); return; }
  if (!revealed || mode !== 'desk' || spin) return;
  setRay(e);
  canvas.setPointerCapture(e.pointerId);
  arriving = false;
  // a drag spins the laptop; a click on the screen (see endPointer) moves in closer
  spin = { id: e.pointerId, lastX: e.clientX, ang: null, turn: 0, x0: e.clientX, y0: e.clientY, onScreen: !!screenUnderPointer(), moved: false };
  spinDelta(e);
  yawVel = 0;
  canvas.style.cursor = 'grabbing';
});
canvas.addEventListener('pointermove', e => {
  if (spin) {
    if (e.pointerId !== spin.id) return;
    setRay(e);
    if (spin.moved) { spin.turn += spinDelta(e); return; }
    if (spin.onScreen && Math.hypot(e.clientX - spin.x0, e.clientY - spin.y0) < 6) return;
    spin.moved = true;
    spinDelta(e);                                              // start from here, without a jump
  } else if (mode === 'os') {
    setRay(e);
    const s = screenUnderPointer();
    canvas.style.cursor = os.pointer(s?.px, s?.py, 'move') ? 'pointer' : '';
  } else if (mode === 'desk' && revealed) {
    setRay(e);
    canvas.style.cursor = screenUnderPointer() ? 'pointer' : 'grab';
  }
});
function endPointer(e) {
  if (!spin || e.pointerId !== spin.id) return;
  const click = spin.onScreen && !spin.moved && e.type === 'pointerup';
  spin = null;
  canvas.style.cursor = '';
  if (click) zoomIn();                                         // only moves closer: nothing on the screen is chosen
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

let wheelAcc = 0;
canvas.addEventListener('wheel', e => {
  if (mode !== 'os') return;
  e.preventDefault();
  wheelAcc += e.deltaY;
  while (Math.abs(wheelAcc) >= 80) { os.wheel(Math.sign(wheelAcc)); wheelAcc -= Math.sign(wheelAcc) * 80; }
}, { passive: false });

window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (mode === 'desk' && revealed && (e.key === 'Enter' || e.key === ' ') && !e.target.closest?.('a')) { e.preventDefault(); zoomIn(); }
  else if (mode === 'os') { if (os.key(e)) e.preventDefault(); }
  else if ((mode === 'detail' || (mode === 'opening' && wantDetail)) && ['Escape', 'Backspace', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); if (!e.repeat) leaveDetail(); }
});

/* ================================================================== into the screen and back */
function zoomIn() {
  if (mode !== 'desk') return;
  mode = 'zooming';
  document.body.classList.add('zoomed');
  spin = null; yawVel = 0; arriving = false;
  hintEl.classList.remove('show');
  canvas.style.cursor = '';
  flyCam.copy(photoCam);
  activeCam = flyCam;
  // if the screen is turned away, the laptop comes round to face us on the way in
  const { normal } = screenFillPose(flyCam), yaw = laptop.rotation.y;
  if (normal.dot(photoCam.position.clone().sub(laptop.position).normalize()) < 0.45) {
    const to = LAPTOP_YAW + Math.round((yaw - LAPTOP_YAW) / (Math.PI * 2)) * Math.PI * 2;
    tween(1.3, k => { laptop.rotation.y = yaw + (to - yaw) * ease.inOutCubic(k); });
  }
  fly(() => screenFillPose(flyCam), 1.9);
  // the points unroll into the menu as the screen comes closer, then the crisp menu takes over
  tween(2.3, k => { cloud.morph = k; }, () => {
    tween(0.4, k => { menuShown(k); cloud.alpha = 1 - k; }, () => { mode = 'os'; });
  });
}

function leaveScreen() {
  if (mode !== 'os') return;
  mode = 'zooming';
  document.body.classList.remove('zoomed');
  canvas.style.cursor = '';
  tween(0.3, k => { menuShown(1 - k); cloud.alpha = k; }, () => {
    os.home();
    tween(1.9, k => { cloud.morph = 1 - k; });
    fly(() => ({ pos: photoCam.position, quat: photoCam.quaternion }), 1.9, () => { mode = 'desk'; activeCam = photoCam; });
  });
}

/* ================================================================== a company's own page */
// The camera pushes through the laptop's screen while everything on the desk goes dark; the title makes
// its own way to the page's corner (see detail.js). Back runs it all in reverse.
const dark = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x07080a, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
const darkScene = new THREE.Scene().add(dark), flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
let detailItem = null, wantDetail = false;

/** Item `i`'s title on the laptop in page pixels (baseline start, font size), for the camera at rest in front of it. */
function titleOnPage(i) {
  const t = os.titleAt(i), cam = flyCam.clone(), pose = screenFillPose(cam);
  cam.position.copy(pose.pos); cam.quaternion.copy(pose.quat); cam.updateMatrixWorld(true);
  const at = (x, y) => { const p = screenPlane.localToWorld(pxToPlane(x, y)).project(cam); return { x: (p.x + 1) / 2 * view.w, y: (1 - p.y) / 2 * view.h }; };
  const a = at(t.x, t.y), b = at(t.x + 100, t.y);
  return { x: a.x, y: a.y, size: t.size * (b.x - a.x) / 100 };
}
function pushThrough(from, to, dur, done) {
  tween(dur, k => {
    const e = from + (to - from) * ease.inOutCubic(k), { pos, normal, dist } = screenFillPose(flyCam);
    flyCam.position.copy(pos).addScaledVector(normal, -dist * 0.45 * e);
    dark.material.opacity = clamp01(e * 1.25);
  }, done);
}

function openDetail(item, i) {
  if (mode !== 'os') return;
  detailItem = { item, i };
  history.pushState({ detail: true }, '');                     // so the browser's Back button closes it, too
  showDetail();
}
function showDetail() {
  mode = 'opening'; wantDetail = true;
  canvas.style.cursor = '';
  detail.open(detailItem.item, titleOnPage(detailItem.i));
  os.lift(detailItem.i);
  document.body.classList.add('reading');
  pushThrough(0, 1, 1.0, () => { mode = 'detail'; if (!wantDetail) hideDetail(); });
}
function hideDetail() {
  mode = 'closing'; wantDetail = false;
  document.body.classList.remove('reading');
  // back at the menu once both the title and the camera are home
  let left = 2;
  const home = () => { if (--left) return; mode = 'os'; if (wantDetail) showDetail(); };
  detail.close(titleOnPage(detailItem.i), () => { os.lift(-1); os.update(0); home(); });
  pushThrough(1, 0, 0.8, home);
}
function leaveDetail() { if (wantDetail) { wantDetail = false; history.back(); } }   // → popstate
if (history.state?.detail) history.replaceState(null, '');                           // reloaded while reading
window.addEventListener('popstate', e => {
  wantDetail = !!e.state?.detail;
  if (!wantDetail && mode === 'detail') hideDetail();
  else if (wantDetail && mode === 'os' && detailItem) showDetail();
  // mid-flight, the transition checks wantDetail when it finishes
});

/* ================================================================== size */
let quality = 1, stale = true;                                 // `stale`: something outside the animations needs a redraw
function resize() {
  view.w = innerWidth; view.h = innerHeight;
  const ratio = Math.min(devicePixelRatio, 1.5) * quality;
  renderer.setPixelRatio(ratio);
  renderer.setSize(view.w, view.h, false);
  backdrop.resize();
  fitPhotoCam();
  flyCam.aspect = view.w / view.h; flyCam.updateProjectionMatrix();
  if (mode === 'os') { const p = screenFillPose(flyCam); flyCam.position.copy(p.pos); flyCam.quaternion.copy(p.quat); }
  detail.resize(view.w, view.h, ratio);
  stale = true;
}
window.addEventListener('resize', resize);

// On a computer that can't keep up, draw fewer pixels; if that turns out not to help, put them back.
const pace = { sum: 0, n: 0, before: 0, done: reduceMotion };
function keepPace(raw) {
  if (pace.done) return;
  if (raw > 0.25 || tweens.length || spin || (mode !== 'desk' && mode !== 'detail')) { pace.sum = pace.n = 0; return; }   // never while something is moving
  pace.sum += raw; pace.n++;
  if (pace.sum < 1.2) return;
  const frame = pace.sum / pace.n;
  pace.sum = pace.n = 0;
  if (pace.before && frame > pace.before * 0.9) { quality /= 0.8; pace.done = true; resize(); }
  else if (frame > 1 / 42 && quality > 0.55) { pace.before = frame; quality *= 0.8; resize(); }
  else pace.before = 0;
}

/* ================================================================== drawing */
let shadowYaw = null, drawnMenu = -1;
function drawDesk() {
  renderer.shadowMap.needsUpdate = laptop.rotation.y !== shadowYaw;
  shadowYaw = laptop.rotation.y;
  renderer.clear();
  backdrop.render();
  renderer.clearDepth();
  renderer.render(scene, activeCam);
}
function drawDetail(dt) {
  renderer.render(darkScene, flatCam);
  detail.update(dt);
  detail.render();
}
function draw(dt) {
  runTweens(dt);
  turnLaptop(dt);
  if (mode === 'detail') { renderer.clear(); drawDetail(dt); return; }
  os.update(dt);
  if (!reduceMotion) cloud.update(dt);
  // the menu sits still most of the time, and then there's nothing to draw
  if (mode === 'os' && !tweens.length && !stale && os.texture.version === drawnMenu) return;
  stale = false; drawnMenu = os.texture.version;
  drawDesk();
  if (dark.material.opacity > 0) drawDetail(dt);
}

/* ================================================================== get everything ready, then start */
/** Compiles every shader and uploads every texture, so that nothing has to wait for them later. */
async function warmUp() {
  await Promise.all([compile(photoCam), detail.prepare()]);
  menuShown(0.5); drawDesk(); menuShown(0);
  renderer.render(darkScene, flatCam);
  detail.warm();
  renderer.getContext().readPixels(0, 0, 1, 1, 0x1908, 0x1401, new Uint8Array(4));   // wait until it has really been drawn
}
resize();
await warmUp();
if (!reduceMotion) laptop.rotation.y = LAPTOP_YAW - Math.PI * 2 * 1.25;
drawDesk();
const nextFrame = () => new Promise(requestAnimationFrame);
await nextFrame(); await nextFrame();                          // let the browser settle before anything moves

// read-only hook for automated tests
window.__desk = { state: () => ({ mode, revealed, yaw: laptop.rotation.y, yawVel, quality, os: os.state, morph: cloud.morph }) };

document.body.classList.add('ready');
startIntro();
let last = performance.now();
renderer.setAnimationLoop(now => {
  const raw = Math.max(0.0005, (now - last) / 1000);
  last = now;
  draw(Math.min(raw, 0.1));                                 // after a hiccup, carry on from where things were instead of jumping
  keepPace(raw);
});
