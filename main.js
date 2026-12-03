import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { createBackdrop, createWorld, DESK_Y, LAPTOP_YAW } from './scene.js';
import { createOS } from './os.js';
import { createCloud, ARRIVE } from './cloud.js';
import { createCursor } from './cursor.js';
import { createPicker } from './pick.js';
import { LIGHT, fit } from './device.js';
import { createDetail } from './detail.js';
import { PROFILE, SECTIONS } from './content.js';

/* The flow of the site: load everything while the name lights up, drop the desk's things onto it, zoom into its screen (os.js), open a company's
   page (detail.js), and all the way back out again. */

const canvas = document.getElementById('stage');
const hintEl = document.getElementById('hint'), loaderEl = document.getElementById('loader');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping;   // the screen's colours come through exactly as drawn
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;        // redrawn only when something on the desk has moved
renderer.autoClear = false;
renderer.setClearColor(0x0b0c0e, 0);          // alpha 0 so the desk reflection only shows real objects

/* ================================================================== tweens */
const clamp01 = v => Math.min(1, Math.max(0, v)), { lerp } = THREE.MathUtils;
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
const fonts = ['600 60px "Inter Tight"', '500 30px "Inter Tight"', '400 30px "JetBrains Mono"', ...[400, 500, 600, 800].map(w => `${w} 40px "Prompt"`)];
const [gltf] = await Promise.all([
  new GLTFLoader().setDRACOLoader(draco).loadAsync('assets/macbook.glb'),
  ...fonts.map(f => document.fonts.load(f).catch(() => null)),
]).catch(e => {
  loaderEl.textContent = 'This page couldn’t load. Please check your connection and refresh.';
  throw e;
});
draco.dispose();
// the laptop's maps are up to 2048 pixels, far more than a phone can show or comfortably hold
if (LIGHT) {
  const smaller = new Map();
  gltf.scene.traverse(o => {
    for (const m of [].concat(o.material ?? [])) for (const t of Object.values(m)) {
      if (!t?.isTexture || !t.image) continue;
      if (!smaller.has(t.image)) smaller.set(t.image, fit(t.image, 512));
      if (smaller.get(t.image) !== t.image) { t.image = smaller.get(t.image); t.needsUpdate = true; }
    }
  });
}
const nextFrame = () => new Promise(requestAnimationFrame);

const backdrop = createBackdrop(renderer);
const { scene, laptop, laptopBox, gear, mirror, SW, SH, mountScreen, compile, resize: resizeWorld } = createWorld(renderer, gltf);

/* ---------- the live screen ---------- */
const CW = 2048, CH = Math.round(CW * SH / SW);                // the size of its canvas
const os = createOS(CW, CH, PROFILE, SECTIONS, { onExit: () => leaveScreen(), onDetail: (item, i) => openDetail(item, i) });
// Its textures are decoded from sRGB here: copying a canvas into an sRGB texture takes Chrome about ten times as long.
const ROWS = SECTIONS.length;
const screenMat = new THREE.ShaderMaterial({
  uniforms: {
    tBlank: { value: os.blank }, tMenu: { value: os.texture }, uMenu: { value: 1 }, uMorph: { value: 0 },
    uRows: { value: Array.from({ length: ROWS }, () => new THREE.Vector4()) }, uAcross: { value: new THREE.Vector2(0, 1) },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D tBlank, tMenu; uniform float uMenu, uMorph; uniform vec4 uRows[${ROWS}]; uniform vec2 uAcross;
    ${ARRIVE}
    void main() {
      // the names print themselves as the points reach them; everything round them follows
      float shown = smoothstep(0.62, 0.98, uMorph);
      for (int i = 0; i < ${ROWS}; i++) {
        vec4 r = uRows[i];                       // left, bottom, right, top
        if (vUv.x > r.x && vUv.x < r.z && vUv.y > r.y && vUv.y < r.w)
          shown = smoothstep(0.7, 0.985, arrive(uMorph, clamp((vUv.x - uAcross.x) / (uAcross.y - uAcross.x), 0.0, 1.0)));
      }
      vec3 c = mix(texture2D(tBlank, vUv).rgb, texture2D(tMenu, vUv).rgb, uMenu * shown);
      c = mix(pow(c * 0.9478672986 + 0.0521327014, vec3(2.4)), c * 0.0773993808, vec3(lessThanEqual(c, vec3(0.04045))));
      gl_FragColor = vec4(c * 0.855, 1.0);
      #include <colorspace_fragment>
    }`,
});
const menuShown = k => { screenMat.uniforms.uMenu.value = k; };
/** 0: the ring of points; 1: the menu, printed. */
const setMorph = k => { cloud.morph = k; screenMat.uniforms.uMorph.value = k; };
const screenPlane = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), screenMat);
mountScreen(screenPlane);
const pxToPlane = (px, py) => new THREE.Vector3((px / CW - 0.5) * SW, (0.5 - py / CH) * SH, 0);

// the idle screen's points, lying just over the display
const cloud = createCloud({ SW, SH, CW, CH });
/** Tells the points and the screen where the menu's names are. */
function placeWords() {
  const lines = os.menuLines(), { uRows, uAcross } = screenMat.uniforms;
  cloud.setText(lines);
  lines.forEach((l, i) => uRows.value[i].set(l.box[0] / CW, 1 - l.box[3] / CH, l.box[2] / CW, 1 - l.box[1] / CH));
  uAcross.value.set(Math.min(...lines.map(l => l.box[0])) / CW, Math.max(...lines.map(l => l.box[2])) / CW);
}
placeWords();
const cursor = createCursor({ SW, SH });
screenPlane.add(cloud.points, cursor.group);

// what can be chosen on the desk, from left to right
const base = laptopBox.clone(); base.max.y = base.min.y + 0.02;
const lid = new THREE.Box3(new THREE.Vector3(-SW / 2 - 0.006, -SH / 2 - 0.012, -0.008), new THREE.Vector3(SW / 2 + 0.006, SH / 2 + 0.006, 0.001));
const picker = createPicker(renderer, scene, { ...gear.things, mac: { body: laptop, boxes: [[laptop, base], [screenPlane, lid]] } });

const detail = createDetail(renderer, { reduceMotion, onBack: () => leaveDetail() });

/* ================================================================== cameras */
const view = { w: 1, h: 1 };
// Each layout frames a box around the laptop; the camera backs off until it fits.
const FRAMES = {
  landscape: { target: new THREE.Vector3(-0.032, 0.875, 0.07), dir: new THREE.Vector3(0.30, 0.33, 1).normalize(), w: 0.87, h: 0.44, fov: 30 },
  portrait: { target: new THREE.Vector3(-0.025, 0.85, 0.09), dir: new THREE.Vector3(0.15, 0.85, 1).normalize(), w: 0.80, h: 0.4, fov: 40 },
};
const photoCam = new THREE.PerspectiveCamera(30, 1, 0.02, 30), flyCam = new THREE.PerspectiveCamera();
let activeCam = photoCam;
function fitPhotoCam() {
  const tall = view.w / view.h < 0.9, f = tall ? FRAMES.portrait : FRAMES.landscape;
  gear.layout(tall);
  photoCam.fov = f.fov;
  photoCam.aspect = view.w / view.h;
  const t = Math.tan(THREE.MathUtils.degToRad(f.fov / 2));
  const d = Math.max(f.h / 2 / t, f.w / 2 / (t * photoCam.aspect));
  photoCam.position.copy(f.target).addScaledVector(f.dir, d);
  photoCam.lookAt(f.target);
  photoCam.updateProjectionMatrix();
}
/** The camera in front of the keyboard, square on to it and looking down at it. `t` from the usual view (0) to there (1),
    swinging round the desk on the way. */
const orbit = { from: new THREE.Vector3(), to: new THREE.Vector3(), arm: new THREE.Vector3(), sph0: new THREE.Spherical(), sph1: new THREE.Spherical(), sph: new THREE.Spherical() };
function keyboardPose(cam, t) {
  const tall = view.w / view.h < 0.9, f = tall ? FRAMES.portrait : FRAMES.landscape, k = gear.keysAt, o = orbit;
  const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), dist = Math.max(0.36 / 2 / half, (tall ? 0.43 : 0.56) / 2 / (half * cam.aspect));
  o.sph0.setFromVector3(o.arm.subVectors(photoCam.position, f.target));
  o.sph1.set(dist, 0.98, k.yaw);
  o.sph.set(lerp(o.sph0.radius, o.sph1.radius, t), lerp(o.sph0.phi, o.sph1.phi, t), lerp(o.sph0.theta, o.sph1.theta, t));
  // it sits below the middle, with room for the words above
  o.to.set(k.x, k.y + 0.015, k.z).addScaledVector(o.arm.set(Math.sin(k.yaw), 0, Math.cos(k.yaw)), -dist * half * 0.5);
  o.from.lerpVectors(f.target, o.to, t);
  cam.position.setFromSpherical(o.sph).add(o.from);
  cam.up.set(0, 1, 0); cam.lookAt(o.from);
}
/** How far from the screen the camera stops: close enough that the screen covers the whole window, unless the window's
    shape is so unlike the screen's that too much would be lost off its edges (a phone). */
function screenDistance(cam) {
  const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), byHeight = SH / 2 / t, byWidth = SW / 2 / (t * cam.aspect);
  const cover = Math.min(byHeight, byWidth) * 0.995, whole = Math.max(byHeight, byWidth);
  return cam.aspect < 1.1 ? whole * 1.01 : Math.max(cover, whole * 0.76);
}
/** Lays the menu out inside the part of the screen that will be on view. */
function frameScreen(cam) {
  const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), high = 2 * screenDistance(cam) * t, wide = high * cam.aspect;
  if (os.setFrame(Math.max(0, SW - wide) / 2 / SW * CW, Math.max(0, SH - high) / 2 / SH * CH)) placeWords();
}
/** Where a camera sits for the laptop's screen to fill the window. */
function screenFillPose(cam) {
  screenPlane.updateWorldMatrix(true, false);
  const quat = screenPlane.getWorldQuaternion(new THREE.Quaternion());
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quat), up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
  const centre = screenPlane.getWorldPosition(new THREE.Vector3());
  const dist = screenDistance(cam);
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
let mode = 'desk';           // desk → zooming → os → opening → detail → closing → os → zooming → desk, or desk → turning → keys → turning → desk
let wanted = -1, wantedItem = -1;   // the section, and the item in it, to open once the laptop's screen has been reached
let revealed = false, arriving = true, falling = false;   // `falling`: something on the desk has moved this frame
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();

// The pad falls flat on the desk, the laptop comes spinning down onto it, the mouse drops in beside it and a can rolls up behind.
const SEAT = laptop.position.y, YAW_FROM = LAPTOP_YAW - Math.PI * 2 * 1.25, LAPTOP_AT = 0.55, LAPTOP_LANDS = 1.5;
function introAt(t) {
  gear.fall(t);
  const s = clamp01((t - LAPTOP_AT) / LAPTOP_LANDS);
  laptop.visible = s > 0;
  laptop.position.y = SEAT + 0.62 * Math.pow(1 - s, 3);
  if (arriving) laptop.rotation.y = YAW_FROM + (LAPTOP_YAW - YAW_FROM) * ease.outQuart(clamp01((t - LAPTOP_AT) / 3.6));
  falling = true;
}
function startIntro() {
  const reveal = () => { if (revealed) return; revealed = true; if (wanted >= 0) zoomIn(); else hintEl.classList.add('show'); };
  if (reduceMotion) { reveal(); return; }
  const wait = 0.35, dur = Math.max(LAPTOP_AT + 3.6, gear.ALL_END);   // until the dark has mostly lifted
  tween(wait + dur, k => {
    const t = k * (wait + dur) - wait;
    introAt(t);
    if (t > gear.END) reveal();                          // everything has landed and the laptop is all but still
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

/* ================================================================== moving the mouse */
// The mouse goes where it's dragged, as far as the pad lets it, and the cursor on the laptop goes along.
let grab = null;
const REACH = 1.7;                                             // how much further the cursor goes than the pointer
const grabPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0)), grabHit = new THREE.Vector3();
function grabMouse(e, at) {
  grab = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: gear.mouseAt.x - at.x, dz: gear.mouseAt.z - at.z };
  grabPlane.constant = -at.y;
  cursor.move(0, 0);
}
function dragMouse(e) {
  if (raycaster.ray.direction.y < -0.02 && raycaster.ray.intersectPlane(grabPlane, grabHit)) gear.moveMouse(grabHit.x + grab.dx, grabHit.z + grab.dz);
  const perPx = REACH * 2 * Math.tan(THREE.MathUtils.degToRad(photoCam.fov / 2)) * photoCam.position.distanceTo(laptop.position) / view.h;
  cursor.move((e.clientX - grab.x) * perPx, (grab.y - e.clientY) * perPx);
  grab.x = e.clientX; grab.y = e.clientY;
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

canvas.addEventListener('pointerleave', () => { if (hovered && mode === 'desk') choose(null); hovered = null; });
canvas.addEventListener('pointerdown', e => {
  if (mode === 'os') { setRay(e); const s = screenUnderPointer(); os.pointer(s?.px, s?.py, 'click'); return; }
  if (mode === 'keys') { leaveKeyboard(); return; }
  if (!revealed || mode !== 'desk' || spin || grab) return;
  setRay(e);
  canvas.setPointerCapture(e.pointerId);
  const onMouse = gear.mouseHit(raycaster.ray), on = picker.hit(raycaster.ray);
  if (onMouse) { grabMouse(e, onMouse); canvas.style.cursor = 'grabbing'; return; }
  arriving = false;
  // a drag spins the laptop; a click on something that can be chosen (see endPointer) chooses it
  spin = { id: e.pointerId, lastX: e.clientX, ang: null, turn: 0, x0: e.clientX, y0: e.clientY, on, moved: false };
  spinDelta(e);
  yawVel = 0;
  canvas.style.cursor = 'grabbing';
});
canvas.addEventListener('pointermove', e => {
  if (grab) {
    if (e.pointerId === grab.id) { setRay(e); dragMouse(e); }
  } else if (spin) {
    if (e.pointerId !== spin.id) return;
    setRay(e);
    if (spin.moved) { spin.turn += spinDelta(e); return; }
    if (spin.on && Math.hypot(e.clientX - spin.x0, e.clientY - spin.y0) < 6) return;
    spin.moved = true;
    choose(null);
    spinDelta(e);                                              // start from here, without a jump
  } else if (mode === 'os') {
    setRay(e);
    const s = screenUnderPointer();
    canvas.style.cursor = os.pointer(s?.px, s?.py, 'move') ? 'pointer' : '';
  } else if (mode === 'desk' && revealed) {
    setRay(e);
    const on = gear.mouseHit(raycaster.ray) ? null : picker.hit(raycaster.ray);
    if (on !== hovered) { hovered = on; choose(on); }          // resting on nothing leaves a choice made with the keys alone
    canvas.style.cursor = on ? 'pointer' : 'grab';
  }
});
function endPointer(e) {
  if (grab && e.pointerId === grab.id) { grab = null; cursor.hide(); canvas.style.cursor = ''; return; }
  if (!spin || e.pointerId !== spin.id) return;
  const click = !spin.moved && e.type === 'pointerup' && spin.on;
  spin = null;
  canvas.style.cursor = '';
  if (click) go(click);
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
  if (mode === 'desk') {
    if (!revealed || spin || grab) return;
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key], { names, chosen } = picker;
    if (step) { e.preventDefault(); choose(names[chosen ? (names.indexOf(chosen) + step + names.length) % names.length : step > 0 ? 0 : names.length - 1]); }
    else if (e.key === 'Escape') choose(null);
    else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && !e.target.closest?.('a, button')) { e.preventDefault(); go(chosen ?? 'mac'); }
  }
  else if (mode === 'keys') {
    if (['Escape', 'Backspace'].includes(e.key)) { e.preventDefault(); leaveKeyboard(); }
    else if (e.key === 'Enter' && !e.repeat && !e.target.closest?.('a, button')) { e.preventDefault(); document.querySelector('#typing a').click(); }
  }
  else if (mode === 'os') { if (os.key(e)) e.preventDefault(); }
  else if ((mode === 'detail' || (mode === 'opening' && wantDetail)) && ['Escape', 'Backspace', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); if (!e.repeat) leaveDetail(); }
});

/* ================================================================== choosing something on the desk */
const CALLED = { keyboard: 'Keyboard: take a typing test', roadrunner: 'Roadrunner: my work at Anduril', mac: 'Laptop: look around' };
let hovered = null;
function choose(name) {
  if (name === picker.chosen) return;
  picker.choose(name);
  document.getElementById('picked').textContent = CALLED[name] ?? '';
}
function go(name) {
  if (name === 'keyboard') { toKeyboard(); return; }
  if (name === 'roadrunner') {
    wanted = SECTIONS.findIndex(s => s.items.some(i => i.visual === 'craft'));
    wantedItem = SECTIONS[wanted].items.findIndex(i => i.visual === 'craft');
  }
  zoomIn();
}

/* ---------- round to the keyboard, and back ---------- */
let turned = 0;
function turnTo(to, done) {
  const from = turned;
  mode = 'turning';
  tween(1.5, k => { turned = from + (to - from) * ease.inOutCubic(k); keyboardPose(flyCam, turned); }, done);
}
function toKeyboard() {
  spin = grab = null; yawVel = 0; arriving = false; hovered = null;
  choose(null); cursor.hide();
  hintEl.classList.remove('show');
  canvas.style.cursor = '';
  flyCam.copy(photoCam); activeCam = flyCam; turned = 0;
  turnTo(1, () => { mode = 'keys'; document.body.classList.add('typing'); if (wanted >= 0) zoomIn(); });
}
function leaveKeyboard() {
  document.body.classList.remove('typing');
  turnTo(0, () => { mode = 'desk'; activeCam = photoCam; if (wanted >= 0) zoomIn(); });
}

/* ================================================================== the links at the top right */
for (const b of document.querySelectorAll('#links button')) b.addEventListener('click', () => {
  if (!['desk', 'keys', 'turning'].includes(mode)) return;
  wanted = SECTIONS.findIndex(s => s.title === b.dataset.opens);
  b.blur();
  if (revealed) zoomIn();                                      // otherwise as soon as everything has landed, or the camera has
});

/* ================================================================== into the screen and back */
function zoomIn() {
  if (mode !== 'desk' && mode !== 'keys') return;
  if (mode === 'desk') flyCam.copy(photoCam);
  document.body.classList.remove('typing');
  choose(null); hovered = null;
  mode = 'zooming';
  document.body.classList.add('zoomed');
  spin = grab = null; yawVel = 0; arriving = false;
  cursor.hide();
  hintEl.classList.remove('show');
  canvas.style.cursor = '';
  activeCam = flyCam;
  // if the screen is turned away, the laptop comes round to face us on the way in
  const { normal } = screenFillPose(flyCam), yaw = laptop.rotation.y;
  if (normal.dot(flyCam.position.clone().sub(laptop.position).normalize()) < 0.45) {
    const to = LAPTOP_YAW + Math.round((yaw - LAPTOP_YAW) / (Math.PI * 2)) * Math.PI * 2;
    tween(1.3, k => { laptop.rotation.y = yaw + (to - yaw) * ease.inOutCubic(k); });
  }
  fly(() => screenFillPose(flyCam), 1.9);
  // the points stream into the menu's names as the screen comes closer, and the names print as they land
  menuShown(1);
  tween(2.1, setMorph, () => { cloud.alpha = 0; mode = 'os'; if (wanted >= 0) os.open(wanted); wanted = -1; });
}

function leaveScreen() {
  if (mode !== 'os') return;
  mode = 'zooming';
  document.body.classList.replace('zoomed', 'was-zoomed');
  canvas.style.cursor = '';
  const away = () => {
    cloud.alpha = 1;
    tween(1.7, k => setMorph(1 - k));
    fly(() => ({ pos: photoCam.position, quat: photoCam.quaternion }), 1.9, () => { mode = 'desk'; activeCam = photoCam; });
  };
  // with a section open, fade over to the plain menu first, which is what turns back into points
  if (os.state.focus === 'nav') { os.home(); os.update(0); away(); return; }
  tween(0.18, k => menuShown(1 - k), () => { os.home(); os.update(1); tween(0.18, menuShown, away); });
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
  resizeWorld(canvas.width, canvas.height);
  picker.resize(canvas.width, canvas.height, ratio);
  fitPhotoCam();
  flyCam.aspect = view.w / view.h; flyCam.fov = photoCam.fov; flyCam.updateProjectionMatrix();
  frameScreen(flyCam);
  if (mode === 'keys') keyboardPose(flyCam, 1);
  if (mode === 'os') { const p = screenFillPose(flyCam); flyCam.position.copy(p.pos); flyCam.quaternion.copy(p.quat); }
  detail.resize(view.w, view.h, ratio);
  stale = true;
}
window.addEventListener('resize', resize);

// On a computer that can't keep up, draw fewer pixels; if that turns out not to help, put them back.
const pace = { sum: 0, n: 0, before: 0, done: reduceMotion };
function keepPace(raw) {
  if (pace.done) return;
  if (raw > 0.25 || tweens.length || spin || grab || (mode !== 'desk' && mode !== 'detail')) { pace.sum = pace.n = 0; return; }   // never while something is moving
  pace.sum += raw; pace.n++;
  if (pace.sum < 1.2) return;
  const frame = pace.sum / pace.n;
  pace.sum = pace.n = 0;
  if (pace.before && frame > pace.before * 0.9) { quality /= 0.8; pace.done = true; resize(); }
  else if (frame > 1 / 42 && quality > 0.55) { pace.before = frame; quality *= 0.8; resize(); }
  else pace.before = 0;
}

/* ================================================================== drawing */
let shadowYaw = null, drawnMenu = -1, mirrorCam = null, mirrorAge = 0;
function drawDesk(dt = 0) {
  const moved = falling || laptop.rotation.y !== shadowYaw;
  renderer.shadowMap.needsUpdate = moved;
  // the reflection: every frame while something or the camera is moving, otherwise just often enough for the idle dots
  mirror.fresh = moved || stale || tweens.length > 0 || activeCam !== mirrorCam || ++mirrorAge >= 4;
  if (mirror.fresh) { mirrorAge = 0; mirrorCam = activeCam; }
  shadowYaw = laptop.rotation.y; falling = false;
  renderer.clear();
  backdrop.render();
  renderer.clearDepth();
  renderer.render(scene, activeCam);
  picker.draw(activeCam, dt, moved || stale || tweens.length > 0);
}
function drawDetail(dt) {
  renderer.render(darkScene, flatCam);
  detail.update(dt);
  detail.render();
}
let sliding = false;
function draw(dt) {
  runTweens(dt);
  turnLaptop(dt);
  if (mode === 'detail') { renderer.clear(); drawDetail(dt); return; }
  os.update(dt);
  if (!reduceMotion) cloud.update(dt);
  if (mode === 'os' && wantedItem >= 0 && !os.state.moving) { const i = wantedItem; wantedItem = -1; os.choose(i); }
  if (mode === 'desk' || mode === 'zooming' || mode === 'turning') { sliding = gear.slide(dt); if (sliding) falling = true; cursor.update(dt, cloud.touch); }
  // the menu sits still most of the time, and then there's nothing to draw
  if (mode === 'os' && !tweens.length && !stale && os.texture.version === drawnMenu) return;
  drawnMenu = os.texture.version;
  drawDesk(dt);
  stale = false;
  if (dark.material.opacity > 0) drawDetail(dt);
}

/* ================================================================== get everything ready, then start */
/** Compiles every shader and uploads every texture, so that nothing has to wait for them later. */
async function warmUp() {
  await Promise.all([compile(photoCam), detail.prepare()]);
  setMorph(0.5); drawDesk(); setMorph(0);
  picker.warm(photoCam);
  renderer.render(darkScene, flatCam);
  detail.warm();
  renderer.getContext().readPixels(0, 0, 1, 1, 0x1908, 0x1401, new Uint8Array(4));   // wait until it has really been drawn
}
resize();
await warmUp();
if (!reduceMotion) introAt(0);
drawDesk();
await nextFrame(); await nextFrame();                        // let the browser settle

// read-only hook for automated tests
window.__desk = { state: () => ({ mode, revealed, chosen: picker.chosen, yaw: laptop.rotation.y, yawVel, quality, os: os.state, morph: cloud.morph, mouse: gear.mouseAt.toArray(), cursor: cursor.group.position.toArray() }) };

document.body.classList.add('ready', 'named');
startIntro();
let last = performance.now(), due = last;
renderer.setAnimationLoop(now => {
  // With nothing but slow movement to show, 60 frames a second is plenty, however fast the display is.
  if (!(tweens.length || spin || grab || sliding || yawVel)) {
    if (now < due - 3) return;
    due = Math.max(due + 1000 / 60, now);
  } else due = now;
  const raw = Math.max(0.0005, (now - last) / 1000);
  last = now;
  draw(Math.min(raw, 0.1));                                 // after a hiccup, carry on from where things were instead of jumping
  keepPace(raw);
});
