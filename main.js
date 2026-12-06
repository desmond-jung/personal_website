import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { createWorld } from './scene.js';
import { createRoom, loadRoomPictures, fromRoom, SHRUNK } from './room.js';
import { createOS } from './os.js';
import { createCloud, ARRIVE } from './cloud.js';
import { createPicker } from './pick.js';
import { LIGHT, fit, letGo } from './device.js';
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
const load = url => new GLTFLoader().setDRACOLoader(draco).loadAsync(url);
const [gltf, roomModel, pictures, badgeData] = await Promise.all([
  load('assets/macbook.glb'), load('assets/room/room.glb'), loadRoomPictures(), fetch('assets/room/badges.json').then(r => r.json()),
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

const room = createRoom(renderer, roomModel, pictures);
const { scene, laptop, laptopBox, gear, mirror, SW, SH, mountScreen, compile, resize: resizeWorld } = createWorld(renderer, gltf, room);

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
screenPlane.add(cloud.points);

// what can be chosen on the desk, from left to right
const base = laptopBox.clone(); base.max.y = base.min.y + 0.02;
const lid = new THREE.Box3(new THREE.Vector3(-SW / 2 - 0.006, -SH / 2 - 0.012, -0.008), new THREE.Vector3(SW / 2 + 0.006, SH / 2 + 0.006, 0.001));

const detail = createDetail(renderer, { reduceMotion, onBack: () => leaveDetail() });

/* ================================================================== cameras */
const view = { w: 1, h: 1 };
// Where we stand in the room and what we look at. On a tall screen that's closer to the table.
const STAND = fromRoom(1.95, 2.08, 4.15), WIDE_AT = fromRoom(-0.14, 0.92, 0), TALL_AT = fromRoom(0.22, 0.92, 0.02);
const ACROSS = Math.tan(THREE.MathUtils.degToRad(28.5));       // half of what a wide screen takes in, at a distance of one
const photoCam = new THREE.PerspectiveCamera(34, 1, 0.02, 120), flyCam = new THREE.PerspectiveCamera(34, 1, 0.02, 120);
let activeCam = photoCam;
const stand = new THREE.Vector3(), target = new THREE.Vector3();
// looking around: how far we've turned from there (radians), where that's heading, and how far it may go
const look = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, leanX: 0, leanY: 0, toLeanX: 0, toLeanY: 0, left: 0, right: 0, up: 0.1, down: 0.16 };
const BASE_YAW = Math.atan2(WIDE_AT.x - STAND.x, WIDE_AT.z - STAND.z);      // from straight ahead at the garage door

/* ---------- the badges on the shelf ---------- */
// They're part of the baked room, so each has a stand-in here that's never drawn, only felt for by the pointer and outlined when chosen.
const EXPERIENCE = SECTIONS.findIndex(s => s.title === 'Experience');
const CARD = { w: 0.108 * SHRUNK, h: 0.152 * SHRUNK };
const fromBlender = v => new THREE.Vector3(-v[0], v[2], v[1]);         // a direction in Blender's axes, as seen from the table
const badges = badgeData.map((b, i) => {
  const at = fromRoom(b.at[0], b.at[2], -b.at[1]), across = fromBlender(b.x).normalize(), up = fromBlender(b.z).normalize();
  const out = new THREE.Vector3().crossVectors(across, up).normalize();
  if (out.dot(new THREE.Vector3().subVectors(STAND, at)) < 0) { out.negate(); across.negate(); }
  const body = new THREE.Mesh(new THREE.PlaneGeometry(CARD.w * 1.1, CARD.h * 1.08), new THREE.MeshBasicMaterial());
  body.layers.set(1);                                          // only the outline's own pass ever draws it
  body.position.copy(at).addScaledVector(out, 0.0015);
  body.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, out));
  scene.add(body);
  const item = SECTIONS[EXPERIENCE].items[i];
  return { at, out, up, body, item, name: `badge${i}` };
});
const badgeThings = Object.fromEntries(badges.map(b => [b.name, { body: b.body, boxes: [[b.body, new THREE.Box3(new THREE.Vector3(-CARD.w * 0.55, -CARD.h * 0.54, -0.002), new THREE.Vector3(CARD.w * 0.55, CARD.h * 0.54, 0.002))]] }]));
const picker = createPicker(renderer, scene, { mac: { body: laptop, boxes: [[laptop, base], [screenPlane, lid]] }, ...gear.things, ...badgeThings });
function fitPhotoCam() {
  const aspect = view.w / view.h, tall = aspect < 0.9;
  gear.layout(tall);
  target.copy(tall ? TALL_AT : WIDE_AT);
  stand.copy(STAND);
  if (tall) stand.lerp(target, 0.07);
  photoCam.aspect = aspect;
  photoCam.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.atan(ACROSS / aspect)) * 2, 30, tall ? 50 : 46);
  photoCam.updateProjectionMatrix();
  // the room has been built as far as 70° to the left of the garage door and 17° to its right
  const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(photoCam.fov / 2)) * aspect);
  look.left = Math.max(0.05, 1.2 - BASE_YAW - half); look.right = Math.max(0.05, BASE_YAW - half + 0.28);
  aim();
}
const away = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3();
/** Points the camera. Turning also carries us a little way round the table, so that near things slide across far ones. */
function aim() {
  away.subVectors(stand, target).applyAxisAngle(UP, look.yaw * 0.3);
  side.set(away.z, 0, -away.x).normalize();
  photoCam.position.copy(target).add(away).addScaledVector(side, look.leanX);
  photoCam.position.y += look.leanY - look.pitch * 0.5 * SHRUNK;
  photoCam.up.set(0, 1, 0);
  photoCam.lookAt(target);
  photoCam.rotateOnWorldAxis(UP, look.yaw * 0.7 + look.leanX * 0.12);
  photoCam.rotateX(look.pitch);
  photoCam.updateMatrixWorld();
}
/** Moves the view towards where it has been dragged; true while it's on its way. */
function lookAround(dt) {
  const k = 1 - Math.exp(-dt * 9), lazy = 1 - Math.exp(-dt * 4);
  const d = [look.toYaw - look.yaw, look.toPitch - look.pitch, look.toLeanX - look.leanX, look.toLeanY - look.leanY];
  if (d.every(x => Math.abs(x) < 2e-5)) return false;
  look.yaw += d[0] * k; look.pitch += d[1] * k; look.leanX += d[2] * lazy; look.leanY += d[3] * lazy;
  aim();
  return true;
}
/* From where we stand we see the back of the laptop. To the keyboard and the screen the camera swings round the end of the table. */
/** How `cam` stands to the point `dist` in front of it. */
function stance(cam, dist) {
  const ahead = cam.getWorldDirection(new THREE.Vector3()), at = cam.position.clone().addScaledVector(ahead, dist);
  return { at, arm: new THREE.Spherical().setFromVector3(ahead.multiplyScalar(-dist)) };
}
const home = () => stance(photoCam, photoCam.position.distanceTo(target));
const swung = { at: new THREE.Vector3(), arm: new THREE.Spherical() };
/** Puts `cam` a part `t` of the way from one stance to another, looking down on the table from higher up on the way. */
function swing(cam, a, b, t) {
  const { at, arm } = swung, round = Math.min(1, Math.abs(b.arm.theta - a.arm.theta) / 2.5);
  at.lerpVectors(a.at, b.at, t);
  arm.set(lerp(a.arm.radius, b.arm.radius, t), lerp(a.arm.phi, b.arm.phi, t) - 0.34 * round * Math.sin(t * Math.PI), lerp(a.arm.theta, b.arm.theta, t));
  cam.position.setFromSpherical(arm).add(at);
  cam.up.set(0, 1, 0); cam.lookAt(at);
}
/** In front of the keyboard, square on to it and looking down at it. */
function keyboardStance(cam) {
  const tall = view.w / view.h < 0.9, k = gear.keysAt;
  const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), dist = Math.max(0.36 / 2 / half, (tall ? 0.43 : 0.56) / 2 / (half * cam.aspect));
  // it sits below the middle, with room for the words above
  return { at: new THREE.Vector3(k.x, k.y + 0.015, k.z).addScaledVector(new THREE.Vector3(Math.sin(k.yaw), 0, Math.cos(k.yaw)), -dist * half * 0.5), arm: new THREE.Spherical(dist, 0.98, k.yaw) };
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
/** In front of the laptop's screen, which fills the window. */
function screenStance(cam) {
  const { pos, normal, dist } = screenFillPose(cam);
  return { at: pos.clone().addScaledVector(normal, -dist), arm: new THREE.Spherical().setFromVector3(normal.clone().multiplyScalar(dist)) };
}
/** Square on to badge `i`, close enough to read it, with room beside it (or, on a tall screen, below it) for its details. */
function badgeStance(cam, i) {
  const b = badges[i], tall = cam.aspect < 0.9, t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const dist = Math.max(CARD.h / (tall ? 0.3 : 0.46) / 2 / t, CARD.w / (tall ? 0.62 : 0.3) / 2 / (t * cam.aspect));
  const at = b.at.clone(), right = new THREE.Vector3().crossVectors(b.out, UP).negate().normalize();
  if (tall) at.addScaledVector(b.up, -dist * t * 0.36); else at.addScaledVector(right, dist * t * cam.aspect * 0.4);
  return { at, arm: new THREE.Spherical().setFromVector3(b.out.clone().multiplyScalar(dist)) };
}
/** Swings the camera from where it is to the stance `to()`, asked for every frame in case the window is resized on the way. */
function fly(from, to, dur, done) { tween(dur, k => swing(flyCam, from, to(), ease.inOutCubic(k)), done); }
/** The same, but gliding straight there: up to the shelf there's nothing to swing round, and swinging would dip under the table. */
const posOf = st => new THREE.Vector3().setFromSpherical(st.arm).add(st.at);
function glide(from, to, dur, done) {
  const p0 = posOf(from), a0 = from.at.clone();
  tween(dur, k => {
    const e = ease.inOutCubic(k), b = to();
    flyCam.position.lerpVectors(p0, posOf(b), e); flyCam.position.y += 0.06 * Math.sin(Math.PI * e);
    flyCam.up.set(0, 1, 0); flyCam.lookAt(new THREE.Vector3().lerpVectors(a0, b.at, e));
  }, done);
}

/* ================================================================== where we are */
let mode = 'desk';           // desk → zooming → os → opening → detail → closing → os → zooming → desk, or desk → turning → keys (or badge) → turning → desk
let badgeAt = -1;            // which badge we're in front of
let wanted = -1, wantedItem = -1;   // the section, and the item in it, to open once the laptop's screen has been reached
let revealed = false, falling = false;   // `falling`: something on the desk has moved this frame
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();

// Everything's already in its place but the can, which is thrown on to the table and rolls along it, and the Roadrunner, which comes down out of the sky.
const READY = 2.4;                                             // seconds until things can be chosen: the Roadrunner is still on its way down
function introAt(t) { gear.arrive(t); falling = true; }
function startIntro() {
  const reveal = () => { if (revealed) return; revealed = true; if (wanted >= 0) zoomIn(); else hintEl.classList.add('show'); };
  if (reduceMotion) { reveal(); return; }
  const wait = 0.35, dur = gear.END;                           // until the dark has mostly lifted
  tween(wait + dur, k => {
    const t = k * (wait + dur) - wait;
    introAt(t);
    if (t > READY) reveal();
  });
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

// Dragging looks around the room. Without a button down, the view leans very slightly after the pointer.
let drag = null;
canvas.addEventListener('pointerleave', () => { look.toLeanX = look.toLeanY = 0; if (hovered && mode === 'desk') choose(null); hovered = null; });
canvas.addEventListener('pointerdown', e => {
  if (mode === 'os') { setRay(e); const s = screenUnderPointer(); os.pointer(s?.px, s?.py, 'click'); return; }
  if (mode === 'keys') { leaveKeyboard(); return; }
  if (mode === 'badge') {                                       // the badge itself opens its page; another one goes to it; anywhere else goes back
    setRay(e); const on = picker.hit(raycaster.ray), j = badges.findIndex(b => b.name === on);
    if (j === badgeAt) openBadge(); else if (j >= 0) toBadge(j); else leaveBadge();
    return;
  }
  if (!revealed || mode !== 'desk' || drag) return;
  setRay(e);
  canvas.setPointerCapture(e.pointerId);
  // a click on something that can be chosen (see endPointer) chooses it; anything further is a drag
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: look.toYaw, pitch: look.toPitch, on: picker.hit(raycaster.ray), moved: false };
});
canvas.addEventListener('pointermove', e => {
  if (drag) {
    if (e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.moved = true; hovered = null; choose(null); hintEl.classList.remove('show'); canvas.style.cursor = 'grabbing';
    }
    const perPx = 1.15 * THREE.MathUtils.degToRad(photoCam.fov) / view.h;      // the room follows the pointer
    look.toYaw = THREE.MathUtils.clamp(drag.yaw + dx * perPx, -look.right, look.left);
    look.toPitch = THREE.MathUtils.clamp(drag.pitch + dy * perPx, -look.down, look.up);
  } else if (mode === 'os') {
    setRay(e);
    const s = screenUnderPointer();
    canvas.style.cursor = os.pointer(s?.px, s?.py, 'move') ? 'pointer' : '';
  } else if (mode === 'badge') {
    setRay(e);
    canvas.style.cursor = picker.hit(raycaster.ray) === badges[badgeAt].name ? 'pointer' : '';
  } else if (mode === 'desk' && revealed) {
    setRay(e);
    if (!reduceMotion && e.pointerType === 'mouse') { look.toLeanX = ndc.x * 0.05; look.toLeanY = ndc.y * 0.025; }
    const on = picker.hit(raycaster.ray);
    if (on !== hovered) { hovered = on; choose(on); }          // resting on nothing leaves a choice made with the keys alone
    canvas.style.cursor = on ? 'pointer' : 'grab';
  }
});
function endPointer(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const click = !drag.moved && e.type === 'pointerup' && drag.on;
  drag = null;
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
    if (!revealed || drag) return;
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key], { names, chosen } = picker;
    if (step) { e.preventDefault(); choose(names[chosen ? (names.indexOf(chosen) + step + names.length) % names.length : step > 0 ? 0 : names.length - 1]); }
    else if (e.key === 'Escape') choose(null);
    else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && !e.target.closest?.('a, button')) { e.preventDefault(); go(chosen ?? 'mac'); }
  }
  else if (mode === 'keys') {
    if (['Escape', 'Backspace'].includes(e.key)) { e.preventDefault(); leaveKeyboard(); }
    else if (e.key === 'Enter' && !e.repeat && !e.target.closest?.('a, button')) { e.preventDefault(); document.querySelector('#typing a').click(); }
  }
  else if (mode === 'badge') {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) { e.preventDefault(); toBadge((badgeAt + step + badges.length) % badges.length); }
    else if (['Escape', 'Backspace'].includes(e.key)) { e.preventDefault(); leaveBadge(); }
    else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && !e.target.closest?.('a, button')) { e.preventDefault(); openBadge(); }
  }
  else if (mode === 'os') { if (os.key(e)) e.preventDefault(); }
  else if ((mode === 'detail' || (mode === 'opening' && wantDetail)) && ['Escape', 'Backspace', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); if (!e.repeat) leaveDetail(); }
});

/* ================================================================== choosing something on the desk */
const CALLED = { keyboard: 'Keyboard: take a typing test', roadrunner: 'Roadrunner: my work at Anduril', mac: 'Laptop: look around' };
for (const b of badges) CALLED[b.name] = `Badge: ${b.item.title}`;
let hovered = null;
function choose(name) {
  if (name === picker.chosen) return;
  picker.choose(name);
  document.getElementById('picked').textContent = CALLED[name] ?? '';
}
function go(name) {
  if (name === 'keyboard') { toKeyboard(); return; }
  const j = badges.findIndex(b => b.name === name);
  if (j >= 0) { toBadge(j); return; }
  if (name === 'roadrunner') {
    wanted = SECTIONS.findIndex(s => s.items.some(i => i.visual === 'craft'));
    wantedItem = SECTIONS[wanted].items.findIndex(i => i.visual === 'craft');
  }
  zoomIn();
}

/* ---------- round to the keyboard, and back ---------- */
function toKeyboard() {
  drag = null; hovered = null;
  choose(null);
  hintEl.classList.remove('show');
  canvas.style.cursor = '';
  flyCam.copy(photoCam); activeCam = flyCam;
  mode = 'turning';
  fly(home(), () => keyboardStance(flyCam), 2.2, () => { mode = 'keys'; document.body.classList.add('typing'); if (wanted >= 0) zoomIn(); });
}
function leaveKeyboard() {
  document.body.classList.remove('typing');
  mode = 'turning';
  fly(keyboardStance(flyCam), home, 2.2, () => { mode = 'desk'; activeCam = photoCam; if (wanted >= 0) zoomIn(); });
}

/* ---------- up to a badge on the shelf, and back ---------- */
const badgeEl = document.getElementById('badge');
function showBadge(i) {
  const { item } = badges[i], roles = item.roles ?? [];
  badgeEl.querySelector('.badge-company').textContent = item.title;
  badgeEl.querySelector('.badge-role').textContent = roles.map(r => r.title).join(' · ');
  badgeEl.querySelector('.badge-when').textContent = roles.map(r => r.meta).filter(Boolean).join(' · ');
  document.body.classList.add('badging');
}
function toBadge(i) {
  const along = mode === 'badge', from = along ? badgeStance(flyCam, badgeAt) : home();      // `along`: from one badge to the next
  if (mode === 'desk') { drag = null; hovered = null; choose(null); hintEl.classList.remove('show'); canvas.style.cursor = ''; flyCam.copy(photoCam); activeCam = flyCam; }
  document.body.classList.remove('badging');
  mode = 'turning'; badgeAt = i;
  glide(from, () => badgeStance(flyCam, i), along ? 0.9 : 2.0, () => {
    mode = 'badge'; showBadge(i); picker.choose(badges[i].name);
    if (wanted >= 0) zoomIn();
  });
}
function leaveBadge() {
  if (mode !== 'badge') return;
  document.body.classList.remove('badging'); picker.choose(null);
  mode = 'turning';
  glide(badgeStance(flyCam, badgeAt), home, 2.0, () => { mode = 'desk'; activeCam = photoCam; badgeAt = -1; if (wanted >= 0) zoomIn(); });
}
/** On to the company's own page: over to the laptop, into its screen and through to the page. */
function openBadge() {
  if (mode !== 'badge') return;
  wanted = EXPERIENCE; wantedItem = badgeAt;
  zoomIn();
}
badgeEl.querySelector('.badge-open').addEventListener('click', openBadge);
badgeEl.querySelector('.badge-back').addEventListener('click', leaveBadge);

/* ================================================================== the links at the top right */
for (const b of document.querySelectorAll('#links button')) b.addEventListener('click', () => {
  if (!['desk', 'keys', 'turning', 'badge'].includes(mode)) return;
  wanted = SECTIONS.findIndex(s => s.title === b.dataset.opens);
  b.blur();
  if (revealed) zoomIn();                                      // otherwise as soon as everything has landed, or the camera has
});

/* ================================================================== into the screen and back */
function zoomIn() {
  if (mode !== 'desk' && mode !== 'keys' && mode !== 'badge') return;
  const mode0 = mode, SWING = mode0 === 'keys' ? 1.6 : 2.5;
  if (mode === 'desk') flyCam.copy(photoCam);
  document.body.classList.remove('typing', 'badging');
  choose(null); hovered = null;
  mode = 'zooming';
  document.body.classList.add('zoomed');
  drag = null;
  hintEl.classList.remove('show');
  canvas.style.cursor = '';
  activeCam = flyCam;
  fly(mode0 === 'keys' ? keyboardStance(flyCam) : mode0 === 'badge' ? badgeStance(flyCam, badgeAt) : home(), () => screenStance(flyCam), SWING);
  badgeAt = -1;
  // the points stream into the menu's names as the screen comes closer, and the names print as they land
  menuShown(1);
  tween(SWING + 0.2, k => setMorph(clamp01((k - 0.4) / 0.6)), () => { cloud.alpha = 0; mode = 'os'; if (wanted >= 0) os.open(wanted); wanted = -1; });
}

function leaveScreen() {
  if (mode !== 'os') return;
  mode = 'zooming';
  document.body.classList.replace('zoomed', 'was-zoomed');
  canvas.style.cursor = '';
  const away = () => {
    cloud.alpha = 1;
    tween(1.4, k => setMorph(1 - k));
    fly(screenStance(flyCam), home, 2.5, () => { mode = 'desk'; activeCam = photoCam; });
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
  const ratio = Math.min(devicePixelRatio, LIGHT ? 1.25 : 1.5) * quality;
  renderer.setPixelRatio(ratio);
  renderer.setSize(view.w, view.h, false);
  room.resize();
  resizeWorld(canvas.width, canvas.height);
  picker.resize(canvas.width, canvas.height, ratio);
  fitPhotoCam();
  flyCam.aspect = view.w / view.h; flyCam.fov = photoCam.fov; flyCam.updateProjectionMatrix();
  frameScreen(flyCam);
  if (mode === 'keys') { const k = keyboardStance(flyCam); swing(flyCam, k, k, 1); }
  if (mode === 'badge') { const k = badgeStance(flyCam, badgeAt); swing(flyCam, k, k, 1); }
  if (mode === 'os') { const p = screenFillPose(flyCam); flyCam.position.copy(p.pos); flyCam.quaternion.copy(p.quat); }
  detail.resize(view.w, view.h, ratio);
  stale = true;
}
window.addEventListener('resize', resize);

// On a computer that can't keep up, draw fewer pixels; if that turns out not to help, put them back.
const pace = { sum: 0, n: 0, before: 0, done: reduceMotion };
function keepPace(raw) {
  if (pace.done) return;
  if (raw > 0.25 || tweens.length || looking || drag || (mode !== 'desk' && mode !== 'detail')) { pace.sum = pace.n = 0; return; }   // never while something is moving
  pace.sum += raw; pace.n++;
  if (pace.sum < 1.2) return;
  const frame = pace.sum / pace.n;
  pace.sum = pace.n = 0;
  if (pace.before && frame > pace.before * 0.9) { quality /= 0.8; pace.done = true; resize(); }
  else if (frame > 1 / 42 && quality > 0.55) { pace.before = frame; quality *= 0.8; resize(); }
  else pace.before = 0;
}

/* ================================================================== drawing */
let shadowsDrawn = false, drawnMenu = -1, mirrorCam = null, mirrorAge = 0;
function drawDesk(dt = 0) {
  const moved = falling || !shadowsDrawn;
  renderer.shadowMap.needsUpdate = moved;
  // the reflection: every frame while something or the camera is moving, otherwise just often enough for the idle dots
  mirror.fresh = moved || stale || tweens.length > 0 || looking || activeCam !== mirrorCam || ++mirrorAge >= 4;
  if (mirror.fresh) { mirrorAge = 0; mirrorCam = activeCam; }
  shadowsDrawn = true; falling = false;
  renderer.clear();
  room.render(activeCam);
  renderer.clearDepth();
  renderer.render(scene, activeCam);
  picker.draw(activeCam, dt, moved || stale || looking || tweens.length > 0);
}
function drawDetail(dt) {
  renderer.render(darkScene, flatCam);
  detail.update(dt);
  detail.render();
}
let looking = false;
function draw(dt) {
  runTweens(dt);
  looking = mode === 'desk' && lookAround(dt);
  if (mode === 'detail') { renderer.clear(); drawDetail(dt); return; }
  os.update(dt);
  if (!reduceMotion) cloud.update(dt);
  if (mode === 'os' && wantedItem >= 0 && !os.state.moving) { const i = wantedItem; wantedItem = -1; os.choose(i); }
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
  // a phone doesn't get the companies' 3D models (a second WebGL context, as much memory again): their pages show a figure of dots instead
  await Promise.all([room.compile(photoCam), compile(photoCam), LIGHT ? null : detail.prepare()]);
  room.warm(photoCam);
  setMorph(0.5); drawDesk(); setMorph(0);
  picker.warm(photoCam);
  renderer.render(darkScene, flatCam);
  detail.warm();
  if (LIGHT) letGo(renderer, [room.scene, room.slab, gear.group, laptop]);
  renderer.getContext().readPixels(0, 0, 1, 1, 0x1908, 0x1401, new Uint8Array(4));   // wait until it has really been drawn
}
resize();
await warmUp();
if (!reduceMotion) introAt(0);
drawDesk();
await nextFrame(); await nextFrame();                        // let the browser settle

// read-only hook for automated tests
window.__desk = { state: () => ({ mode, revealed, chosen: picker.chosen, look: { ...look }, quality, os: os.state, morph: cloud.morph, calls: renderer.info.render }) };

document.body.classList.add('ready', 'named');
startIntro();
let last = performance.now(), due = last;
renderer.setAnimationLoop(now => {
  // With nothing but slow movement to show, 60 frames a second is plenty, however fast the display is.
  if (!(tweens.length || drag || looking)) {
    if (now < due - 3) return;
    due = Math.max(due + 1000 / 60, now);
  } else due = now;
  const raw = Math.max(0.0005, (now - last) / 1000);
  last = now;
  draw(Math.min(raw, 0.1));                                 // after a hiccup, carry on from where things were instead of jumping
  keepPace(raw);
});
