import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { jigsawShape, extrudePiece } from './jigsaw.js';
import { createScreen, CW, HOLE } from './screen.js';
import { makeEarbud, budSilhouette, CableSim, Tube, BUD, BUD_SCALE } from './earbuds.js';

/* ================================================================== setup */
const canvas = document.getElementById('stage');
const hintEl = document.getElementById('hint');
const backBtn = document.getElementById('back');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;   // identical colours whether drawn direct or via the puzzle texture
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
renderer.setClearColor(0x0b0c0e, 0);           // alpha 0 so the desk reflection only shows real objects

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const WAVE_SPREAD = reduceMotion ? 0 : 1.7;
const FLIP_TIME = reduceMotion ? 0.01 : 0.95;
const JITTER = reduceMotion ? 0 : 0.12;
const SEAM_FADE = reduceMotion ? 0.01 : 0.9;

const clamp01 = v => Math.min(1, Math.max(0, v));
const ease = {
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t, s = 1.2) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
};

const tweens = [];
function tween(dur, onUpdate, onDone) {
  tweens.push({ t0: performance.now() / 1000, dur: reduceMotion ? 0.01 : dur, onUpdate, onDone });
}
function runTweens(now) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i], k = clamp01((now - tw.t0) / tw.dur);
    tw.onUpdate(k);
    if (k >= 1) { tweens.splice(i, 1); tw.onDone?.(); }
  }
}

/* ================================================================== load */
const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
const [gltf] = await Promise.all([
  new GLTFLoader().setDRACOLoader(draco).loadAsync('assets/macbook.glb'),
  document.fonts.load('800 100px "Inter Tight"').catch(() => null),
  document.fonts.load('500 30px "Inter Tight"').catch(() => null),
  document.fonts.load('400 30px "JetBrains Mono"').catch(() => null),
]);

const view = { w: 1, h: 1 };

/* ================================================================== background: grey studio */
// After the references: a charcoal-to-pale-grey studio sweep, faint concrete texture, and soft
// daylight falling through a window onto the wall behind the desk.
const bgScene = new THREE.Scene();
const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const bgMat = new THREE.ShaderMaterial({
  uniforms: {
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    cTop: { value: new THREE.Color(0x2c3037) },
    cBottom: { value: new THREE.Color(0x9ba0a7) },
    cLight: { value: new THREE.Color(0xdfe3e8) },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `
    uniform vec2 uRes; uniform float uTime;
    uniform vec3 cTop, cBottom, cLight;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
    // soft-edged window pane, sheared like light coming in from the upper left
    float pane(vec2 p, vec2 c, vec2 h, float soft) {
      p -= c; p.x -= p.y * 0.55;
      vec2 d = abs(p) - h;
      return 1.0 - smoothstep(-soft, soft, max(d.x, d.y));
    }
    void main() {
      float aspect = uRes.x / uRes.y;
      vec2 q = vec2(vUv.x * aspect, vUv.y);
      vec3 col = mix(cBottom, cTop, smoothstep(0.0, 1.0, vUv.y));
      // window light: two panes split by a mullion, very soft
      float l = 0.0;
      vec2 wc = vec2(aspect * 0.80, 0.70);
      l += pane(q, wc + vec2(-0.13, 0.0), vec2(0.11, 0.24), 0.05);
      l += pane(q, wc + vec2( 0.13, 0.0), vec2(0.11, 0.24), 0.05);
      col = mix(col, cLight, l * 0.13);
      // the lit side of the room is a touch brighter overall
      col += vec3(0.035) * smoothstep(0.2, 1.0, vUv.x) * smoothstep(0.3, 0.9, vUv.y);
      // concrete: low-frequency mottling plus fine speckle
      vec2 px = vUv * uRes;
      col *= 0.96 + 0.08 * fbm(px / 260.0);
      col += (noise(px / 1.6) - 0.5) * 0.018;
      // vignette
      vec2 v = (vUv - 0.5) * vec2(aspect, 1.0);
      col *= 1.0 - 0.28 * dot(v, v);
      col += (hash(px + fract(uTime) * 100.0) - 0.5) * 0.006;
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
  depthTest: false, depthWrite: false,
});
bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat));

/* ================================================================== 3D scene */
const scene3d = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene3d.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene3d.environmentIntensity = 0.55;

const DESK_Y = 0.75;
const LAPTOP_YAW = 0.18;

/* ---------- waterfall desk: glossy black slab that rolls over its right edge ---------- */
const DESK = { left: -1.6, right: 0.46, back: -0.5, front: 0.3, t: 0.024, r: 0.07 };
{
  const { left, right, t, r } = DESK;
  const s = new THREE.Shape();
  s.moveTo(left, DESK_Y);
  s.lineTo(right - r, DESK_Y);
  s.absarc(right - r, DESK_Y - r, r, Math.PI / 2, 0, true);
  s.lineTo(right, 0);
  s.lineTo(right - t, 0);
  s.lineTo(right - t, DESK_Y - r);
  s.absarc(right - r, DESK_Y - r, r - t, 0, Math.PI / 2, false);
  s.lineTo(left, DESK_Y - t);
  s.closePath();
  const depth = DESK.front - DESK.back;
  const geo = new THREE.ExtrudeGeometry(s, { depth, curveSegments: 32, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 4 });
  geo.translate(0, 0, DESK.back + 0.003);
  // a much dimmer studio for the desk, so it stays black and only picks up soft highlights
  const dimEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x060708, roughness: 0.14, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.08,
    envMap: dimEnv, envMapIntensity: 0.16,
  });
  const desk = new THREE.Mesh(geo, mat);
  desk.receiveShadow = true;
  scene3d.add(desk);
}

// mirror-like reflection of the laptop and earbuds on the desk top, blended in softly
const FadeReflectorShader = {
  name: 'FadeReflectorShader',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, opacity: { value: 0.3 } },
  vertexShader: Reflector.ReflectorShader.vertexShader,
  fragmentShader: `
    uniform vec3 color; uniform sampler2D tDiffuse; uniform float opacity;
    varying vec4 vUv;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec4 base = texture2DProj(tDiffuse, vUv);
      gl_FragColor = vec4(base.rgb * color, base.a * opacity);
      #include <colorspace_fragment>
    }`,
};
const reflector = new Reflector(new THREE.PlaneGeometry(DESK.right - DESK.left - DESK.r, DESK.front - DESK.back), {
  textureWidth: 1024, textureHeight: 1024, clipBias: 0.002, color: 0xffffff, shader: FadeReflectorShader,
});
reflector.material.transparent = true;
reflector.material.depthWrite = false;
reflector.material.uniforms.opacity.value = 0.32;
reflector.rotation.x = -Math.PI / 2;
reflector.position.set((DESK.left + DESK.right - DESK.r) / 2, DESK_Y + 0.0035, (DESK.front + DESK.back) / 2);
scene3d.add(reflector);

/* ---------- the MacBook ---------- */
const laptop = gltf.scene;
// the base as a box in the laptop's own frame, so the cable can't pass through it
const baseBox = new THREE.Box3();
laptop.updateMatrixWorld(true);
laptop.getObjectByName('LaptopBase').traverse(o => {
  if (!o.isMesh) return;
  o.geometry.computeBoundingBox();
  baseBox.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
});
// the whole laptop (base + lid) in its own frame: used to keep the earbuds in view and to seat it on the desk
const allBox = new THREE.Box3();
laptop.traverse(o => {
  if (!o.isMesh) return;
  o.geometry.computeBoundingBox();
  allBox.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
});
const allCorners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => new THREE.Vector3(
  i & 1 ? allBox.max.x : allBox.min.x, i & 2 ? allBox.max.y : allBox.min.y, i & 4 ? allBox.max.z : allBox.min.z));
laptop.rotation.order = 'YXZ';
laptop.rotation.y = LAPTOP_YAW;
scene3d.add(laptop);
// rest the laptop on the desk
const seatM = new THREE.Matrix4(), seatV = new THREE.Vector3();
function seatLaptop() {
  seatM.makeRotationFromEuler(laptop.rotation);
  let minY = Infinity;
  for (const c of allCorners) minY = Math.min(minY, seatV.copy(c).applyMatrix4(seatM).y);
  laptop.position.y = DESK_Y + 0.0035 - minY;
  laptop.updateMatrixWorld(true);
}
seatLaptop();
laptop.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
laptop.getObjectByName('Display').visible = false;    // replaced by the live screen below

/* ---------- lights ---------- */
const lightTarget = new THREE.Vector3(0, DESK_Y, 0.05);
const key = new THREE.DirectionalLight(0xf3f5f8, 2.0);
key.position.copy(lightTarget).add(new THREE.Vector3(-0.9, 1.6, 1.1));
key.target.position.copy(lightTarget);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -0.55, right: 0.55, top: 0.55, bottom: -0.55, near: 0.5, far: 4 });
key.shadow.bias = -0.0003;
key.shadow.normalBias = 0.0015;
key.shadow.radius = 6;
const rim = new THREE.DirectionalLight(0xbfd4ff, 1.4);
rim.position.copy(lightTarget).add(new THREE.Vector3(1.0, 0.8, -1.2));
rim.target.position.copy(lightTarget);
const hemi = new THREE.HemisphereLight(0xd6dde8, 0x101114, 0.35);
scene3d.add(key, key.target, rim, rim.target, hemi);

/* ---------- live screen ---------- */
const frame = laptop.getObjectByName('ScreenFrame');
const SW = frame.userData.width, SH = frame.userData.height;   // metres
const CH = Math.round(CW * SH / SW);
const screen = createScreen(CH);
const PX = SW / CW;                                            // metres per canvas pixel

// Placement comes straight from the display mesh: area-weighted normal, centre of its bounds,
// nudged just in front of whichever is frontmost, the display or its black glass.
const worldVerts = mesh => {
  const pos = mesh.geometry.attributes.position, out = [];
  for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
  return out;
};
function displayBasis() {
  const mesh = laptop.getObjectByName('Display');
  const g = mesh.geometry, pos = g.attributes.position, idx = g.index;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const tri = i => (idx ? idx.getX(i) : i);
  for (let i = 0; i < (idx ? idx.count : pos.count); i += 3) {
    a.fromBufferAttribute(pos, tri(i)).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(pos, tri(i + 1)).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(pos, tri(i + 2)).applyMatrix4(mesh.matrixWorld);
    n.add(new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)));
  }
  n.normalize();
  const verts = worldVerts(mesh);
  const centre = new THREE.Box3().setFromPoints(verts).getCenter(new THREE.Vector3());
  const front = new THREE.Vector3(0, 0, 1).transformDirection(laptop.matrixWorld);
  if (n.dot(front) < 0) n.negate();
  const x = new THREE.Vector3(1, 0, 0).transformDirection(laptop.matrixWorld);
  const y = new THREE.Vector3().crossVectors(n, x).normalize();
  x.crossVectors(y, n).normalize();
  const glass = laptop.getObjectByName('KiqAGoiMITVbhxa');
  let frontmost = 0;
  for (const v of [...verts, ...(glass ? worldVerts(glass) : [])]) {
    const d = v.clone().sub(centre);
    if (Math.abs(d.dot(x)) < SW * 0.45 && Math.abs(d.dot(y)) < SH * 0.45) frontmost = Math.max(frontmost, d.dot(n));
  }
  centre.addScaledVector(n, frontmost + 0.00015);
  return new THREE.Matrix4().makeBasis(x, y, n).setPosition(centre);
}
// flat plane over the display: x right, y up the screen, +z out of it
const screenPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(SW, SH),
  new THREE.MeshBasicMaterial({ map: screen.texture, color: 0xeeeeee }));
displayBasis().decompose(screenPlane.position, screenPlane.quaternion, screenPlane.scale);
scene3d.add(screenPlane);
screenPlane.updateMatrixWorld(true);
const pxToPlane = (px, py) => new THREE.Vector3((px / CW - 0.5) * SW, (0.5 - py / CH) * SH, 0);

laptop.attach(screenPlane);                  // turns with the laptop

/* ---------- the earbud-shaped hole in the screen ---------- */
const holeShape = budSilhouette(BUD_SCALE * 1.06);
const holeLocal = pxToPlane(HOLE.cx, HOLE.cy);
const hole = new THREE.Group();
hole.position.copy(holeLocal).setZ(0.00005);
hole.add(new THREE.Mesh(new THREE.ShapeGeometry(holeShape, 32), new THREE.MeshBasicMaterial({ color: 0x16191e })));
const holeEdgeMat = new THREE.LineBasicMaterial({ color: 0x2f6bff });
const holeEdge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(holeShape.getPoints(32)), holeEdgeMat);
holeEdge.position.z = 0.00001;
hole.add(holeEdge);
screenPlane.add(hole);
let holeFilled = false;

const SNAP_SQUASH = 0.3;                      // the bud presses almost flat into the screen
function slotPose() {
  screenPlane.updateWorldMatrix(true, false);
  const quat = screenPlane.getWorldQuaternion(new THREE.Quaternion());
  const pos = screenPlane.localToWorld(holeLocal.clone().setZ(BUD.halfThick * SNAP_SQUASH + 0.0002));
  return { pos, quat, normal: new THREE.Vector3(0, 0, 1).applyQuaternion(quat) };
}

/* ---------- wired earbuds with a simulated cable ---------- */
const deskTop = DESK_Y + 0.0035;
const plastic = new THREE.MeshPhysicalMaterial({ color: 0xf3f2ef, roughness: 0.26, clearcoat: 0.7, clearcoatRoughness: 0.2 });
const budMats = {
  plastic,
  grille: new THREE.MeshStandardMaterial({ color: 0x8c8c8c, roughness: 0.55, metalness: 0.5 }),
  accent: new THREE.MeshStandardMaterial({ color: 0xcfcfcf, roughness: 0.3, metalness: 0.85 }),
};
const cableMat = new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.45 });
const R = 0.0011;                             // cable radius
const STEM_R = 0.0026 * BUD_SCALE;

const onDeskTop = (x, z) => x > DESK.left && x < DESK.right - 0.01 && z > DESK.back && z < DESK.front;
const laptopCollider = { box: baseBox, matrix: laptop.matrixWorld, inverse: new THREE.Matrix4() };
const sim = new CableSim({ floorAt: (x, z) => (onDeskTop(x, z) ? deskTop : 0), colliders: [laptopCollider] });

// initial layout, in a frame on the desk turned with the laptop (x right, z towards the viewer)
const deskFrame = new THREE.Object3D();
deskFrame.position.set(0, deskTop, 0);
deskFrame.rotation.y = LAPTOP_YAW;
deskFrame.updateMatrixWorld(true);
const onDesk = (x, z, y = R) => deskFrame.localToWorld(new THREE.Vector3(x, y, z));

// plug in the headphone jack (part of the laptop, so it spins with it)
const jackLocal = laptop.worldToLocal(laptop.getObjectByName('HeadphoneJack').getWorldPosition(new THREE.Vector3()));
const OUT = new THREE.Vector3(-1, 0, 0);     // the laptop's left side
const plug = new THREE.Mesh(new THREE.CapsuleGeometry(0.0026, 0.011, 6, 16), plastic);
plug.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), OUT);
plug.position.copy(jackLocal).addScaledVector(OUT, 0.0075);
plug.castShadow = true;
laptop.add(plug);
const plugEndLocal = jackLocal.clone().addScaledVector(OUT, 0.0165);

const plugNode = sim.add(laptop.localToWorld(plugEndLocal.clone()), R);
sim.pin[plugNode] = true;
const splitNode = sim.add(onDesk(-0.205, 0.215, 0.0022), 0.0022, 2);
const STEM_LEN = Math.abs(BUD.stemEnd);

const buds = [
  { end: [-0.172, 0.268], dir: [0.3, 1], via: [[-0.19, 0.245]] },
  { end: [-0.146, 0.202], dir: [1, -0.06], via: [[-0.172, 0.208]] },
].map(({ end, dir, via }) => {
  const d = deskFrame.localToWorld(new THREE.Vector3(dir[0], 0, dir[1])).sub(deskFrame.position).normalize();
  const P = sim.add(onDesk(end[0], end[1], STEM_R), STEM_R, 1);
  const H = sim.add(sim.pos[P].clone().addScaledVector(d, STEM_LEN).setY(deskTop + BUD.halfThick), BUD.halfThick, 3);
  sim.link(H, P, STEM_LEN);
  const chain = sim.chain(splitNode, P, via.map(([x, z]) => onDesk(x, z)), 0.009, R);
  const group = makeEarbud(budMats);
  scene3d.add(group);
  const tube = new Tube(chain.length, R, cableMat);
  scene3d.add(tube);
  return { H, P, chain, group, tube, snapped: false, squash: 1, lastZ: new THREE.Vector3(0, 1, 0), hold: null };
});
const mainChain = sim.chain(plugNode, splitNode,
  [onDesk(-0.21, -0.02), onDesk(-0.25, 0.05), onDesk(-0.262, 0.13), onDesk(-0.24, 0.195)], 0.009, R);
const mainTube = new Tube(mainChain.length, R, cableMat);
scene3d.add(mainTube);
const bead = new THREE.Mesh(new THREE.CapsuleGeometry(0.0022, 0.006, 6, 12), plastic);
bead.castShadow = true;
scene3d.add(bead);

// orientation of a free bud: stem towards its cable, flat side facing up
function freeQuat(b) {
  const y = sim.pos[b.H].clone().sub(sim.pos[b.P]).normalize();
  const z = new THREE.Vector3(0, 1, 0).addScaledVector(y, -y.y);
  if (z.lengthSq() < 1e-6) z.copy(b.lastZ); else z.normalize();
  b.lastZ.copy(z);
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

const SIM_DT = 1 / 180;
let simAcc = 0;
function stepPhysics(dt) {
  laptopCollider.inverse.copy(laptop.matrixWorld).invert();
  sim.pos[plugNode].copy(laptop.localToWorld(plugEndLocal.clone()));
  const slot = slotPose();
  for (const b of buds) {
    if (!b.snapped) continue;
    if (!b.hold) sim.pos[b.H].copy(slot.pos);
    const down = new THREE.Vector3(0, -1, 0).applyQuaternion(slot.quat);
    sim.pos[b.P].copy(sim.pos[b.H]).addScaledVector(down, STEM_LEN);
  }
  simAcc = Math.min(simAcc + dt, SIM_DT * 8);
  while (simAcc >= SIM_DT) { sim.step(SIM_DT); simAcc -= SIM_DT; }
  keepBudsInView(dt);
}

/* ---------- the earbuds never end up under, inside or behind the laptop, or off the desk ---------- */
const BUD_MARGIN = BUD.headR * 1.6;
const lcl = new THREE.Vector3(), lray = new THREE.Ray(), hitV = new THREE.Vector3();
function moveNode(i, to) {                   // teleport a sim node without giving it velocity
  const d = to.clone().sub(sim.pos[i]);
  sim.pos[i].add(d); sim.prev[i].add(d);
}
function budHidden(b) {
  // is the laptop between the camera and this bud?
  const inv = laptopCollider.inverse;
  lray.origin.copy(photoCam.position).applyMatrix4(inv);
  lcl.copy(sim.pos[b.H]).applyMatrix4(inv);
  lray.direction.copy(lcl).sub(lray.origin);
  const dist = lray.direction.length();
  lray.direction.normalize();
  const hit = lray.intersectBox(allBox, hitV);
  return !!hit && hit.distanceTo(lray.origin) < dist - BUD_MARGIN;
}
function keepBudsInView(dt) {
  const inv = laptopCollider.inverse, M = laptop.matrixWorld;
  // which way the camera looks at the laptop, in the laptop's frame (only the desk-plane part matters)
  const camL = photoCam.position.clone().applyMatrix4(inv);
  const c = allBox.getCenter(new THREE.Vector3());
  const toCam = new THREE.Vector2(camL.x - c.x, camL.z - c.z).normalize();
  const bx0 = allBox.min.x - BUD_MARGIN, bx1 = allBox.max.x + BUD_MARGIN;
  const bz0 = allBox.min.z - BUD_MARGIN, bz1 = allBox.max.z + BUD_MARGIN;
  for (const b of buds) {
    if (b.snapped || sim.pin[b.H]) continue;
    for (const i of [b.H, b.P]) {
      lcl.copy(sim.pos[i]).applyMatrix4(inv);
      if (lcl.x > bx0 && lcl.x < bx1 && lcl.z > bz0 && lcl.z < bz1 && lcl.y < allBox.max.y + BUD_MARGIN) {
        // inside the laptop's footprint: step out through the nearest side the camera can see
        const exits = [
          { d: lcl.x - bx0, n: [-1, 0], set: () => { lcl.x = bx0; } },
          { d: bx1 - lcl.x, n: [1, 0], set: () => { lcl.x = bx1; } },
          { d: lcl.z - bz0, n: [0, -1], set: () => { lcl.z = bz0; } },
          { d: bz1 - lcl.z, n: [0, 1], set: () => { lcl.z = bz1; } },
        ].map(e => ({ ...e, cost: e.d + (e.n[0] * toCam.x + e.n[1] * toCam.y < 0.15 ? 10 : 0) }))
         .sort((a, z) => a.cost - z.cost);
        exits[0].set();
        moveNode(i, lcl.clone().applyMatrix4(M));
      }
    }
    // hidden behind the lid: slide round to the camera's side of the laptop
    if (budHidden(b)) {
      lcl.copy(sim.pos[b.H]).applyMatrix4(inv);
      const goal = new THREE.Vector3(c.x + toCam.x * (allBox.max.x - c.x + BUD_MARGIN * 3), lcl.y, c.z + toCam.y * (allBox.max.z - c.z + BUD_MARGIN * 3));
      lcl.lerp(goal, 1 - Math.pow(0.004, dt));    // ~1 s to slide back into view, at any frame rate
      moveNode(b.H, lcl.clone().applyMatrix4(M));
    }
    // stay on the desk top
    const p = sim.pos[b.H].clone();
    p.x = Math.min(DESK.right - 0.09, Math.max(DESK.left + 0.04, p.x));
    p.z = Math.min(DESK.front - 0.03, Math.max(DESK.back + 0.04, p.z));
    if (!p.equals(sim.pos[b.H])) moveNode(b.H, p);
  }
}
for (let i = 0; i < 240; i++) sim.step(SIM_DT);    // let the cable settle before the reveal

function syncCables(dragK) {
  const slot = slotPose();
  for (const b of buds) {
    let q = freeQuat(b);
    if (b.snapped) q = b.hold ? b.hold.q : slot.quat;
    else if (drag?.bud === b) q.slerp(slot.quat, dragK);
    b.group.position.copy(sim.pos[b.H]);
    b.group.quaternion.copy(q);
    b.group.scale.set(BUD_SCALE, BUD_SCALE, BUD_SCALE * b.squash);
    b.tube.update(b.chain.map(i => sim.pos[i]));
  }
  mainTube.update(mainChain.map(i => sim.pos[i]));
  bead.position.copy(sim.pos[splitNode]);
  const along = sim.pos[mainChain[mainChain.length - 2]].clone().sub(sim.pos[splitNode]);
  if (along.lengthSq() > 1e-10) bead.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
}

/* ================================================================== camera framing */
// Each layout frames a box around the laptop + earbuds; the camera backs off until it fits.
const FRAMES = {
  landscape: { target: new THREE.Vector3(0.0, 0.83, 0.07), dir: new THREE.Vector3(0.30, 0.33, 1), w: 0.80, h: 0.44, fov: 30 },
  portrait: { target: new THREE.Vector3(-0.05, 0.80, 0.11), dir: new THREE.Vector3(0.15, 0.85, 1), w: 0.50, h: 0.4, fov: 40 },
};
const photoCam = new THREE.PerspectiveCamera(30, 1, 0.02, 30);
let activeCam = photoCam;
function fitPhotoCam() {
  const f = view.w / view.h < 0.9 ? FRAMES.portrait : FRAMES.landscape;
  photoCam.fov = f.fov;
  photoCam.aspect = view.w / view.h;
  const t = Math.tan(THREE.MathUtils.degToRad(f.fov / 2));
  const d = Math.max(f.h / 2 / t, f.w / 2 / (t * photoCam.aspect));
  photoCam.position.copy(f.target).addScaledVector(f.dir.clone().normalize(), d);
  photoCam.lookAt(f.target);
  photoCam.updateProjectionMatrix();
}

/* ================================================================== puzzle reveal */
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const puzzleScene = new THREE.Scene();
const puzzleCam = new THREE.PerspectiveCamera(30, 1, 1, 10000);
const frontMat = new THREE.MeshBasicMaterial({ map: rt.texture });
const sideMat = new THREE.MeshBasicMaterial({ map: rt.texture, color: 0x555a62 });
const backMat = new THREE.MeshBasicMaterial({ color: 0x15171b });
const SEAM_DARK = 0.3, SEAM_LIGHT = 0.1;
const seamDark = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: SEAM_DARK });
const seamLight = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: SEAM_LIGHT });
const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: rt.texture }));
backdrop.visible = false;
puzzleScene.add(backdrop);

let pieces = [];
let puzzleActive = true;
let puzzleSolvedAt = null;      // the puzzle stays in pieces until an earbud fills the hole
let puzzleT0 = 0;

function fitPuzzle() {
  const dist = (view.h / 2) / Math.tan(THREE.MathUtils.degToRad(puzzleCam.fov / 2));
  puzzleCam.aspect = view.w / view.h;
  puzzleCam.position.set(view.w / 2, -view.h / 2, dist);
  puzzleCam.near = dist / 10; puzzleCam.far = dist * 10;
  puzzleCam.updateProjectionMatrix();
  const Z = -20, k = (dist - Z) / dist;
  backdrop.scale.set(view.w * k, view.h * k, 1);
  backdrop.position.set(view.w / 2, -view.h / 2, Z);
}

function buildPuzzle(animate) {
  for (const p of pieces) { p.pivot.traverse(o => o.geometry?.dispose()); puzzleScene.remove(p.pivot); }
  pieces = [];
  const target = Math.max(40, Math.min(view.w, view.h) / 13);   // small pieces: ~20 x 12 on a desktop
  const cols = Math.max(3, Math.round(view.w / target));
  const rows = Math.max(3, Math.round(view.h / target));
  const pw = view.w / cols, ph = view.h / rows;
  const thick = Math.max(4, Math.min(pw, ph) * 0.07);
  const rnd = () => (Math.random() < 0.5 ? 1 : -1);
  const vEdge = [...Array(rows)].map(() => [...Array(cols - 1)].map(rnd));
  const hEdge = [...Array(rows - 1)].map(() => [...Array(cols)].map(rnd));

  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const edges = [
      r === 0 ? 0 : -hEdge[r - 1][c],
      c === cols - 1 ? 0 : vEdge[r][c],
      r === rows - 1 ? 0 : hEdge[r][c],
      c === 0 ? 0 : -vEdge[r][c - 1],
    ];
    const s = jigsawShape(pw, ph, edges);
    const geo = extrudePiece(s, { depth: thick, curveSegments: 10, bevelEnabled: true, bevelThickness: thick * 0.35, bevelSize: 0, bevelSegments: 2 });
    const x0 = c * pw, y0 = r * ph;
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (x0 + pos.getX(i)) / view.w, 1 - (y0 - pos.getY(i)) / view.h);
    const mesh = new THREE.Mesh(geo, [backMat, sideMat, frontMat]);
    mesh.position.z = -thick * 1.35;
    const pivot = new THREE.Group();
    pivot.position.set(x0, -y0, 0);
    const outline = new THREE.BufferGeometry().setFromPoints(s.getPoints(10));
    const dark = new THREE.LineLoop(outline, seamDark); dark.position.z = 0.5;
    const light = new THREE.LineLoop(outline, seamLight); light.position.set(0.75, -0.75, 0.4);
    pivot.add(mesh, dark, light);
    puzzleScene.add(pivot);
    const d = (c / Math.max(1, cols - 1) + r / Math.max(1, rows - 1)) / 2;
    pieces.push({ pivot, delay: d * WAVE_SPREAD + Math.random() * JITTER, settled: !animate });
  }
}

const HINGE = new THREE.Vector3(1, 1, 0).normalize();
function updatePuzzle(now) {
  const t = now - puzzleT0;
  let all = true;
  for (const p of pieces) {
    if (p.settled) continue;
    all = false;
    const k = clamp01((t - p.delay) / FLIP_TIME);
    p.pivot.visible = k > 0;
    p.pivot.quaternion.setFromAxisAngle(HINGE, -Math.PI * (1 - ease.outBack(k, 0.9)));
    if (k >= 1) { p.pivot.quaternion.identity(); p.settled = true; }
  }
  if (!all) return;
  backdrop.visible = true;
  if (!revealed) onRevealed();                 // pieces are down: the desk is playable while still puzzled
  if (puzzleSolvedAt === null) return;
  const f = clamp01((now - puzzleSolvedAt) / SEAM_FADE);
  seamDark.opacity = SEAM_DARK * (1 - f);
  seamLight.opacity = SEAM_LIGHT * (1 - f);
  if (f >= 1) puzzleActive = false;
}

/* ================================================================== interaction */
let mode = 'desk';           // desk → placed → zooming → model → zooming (back) → desk
let revealed = false;
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pointer = { x: 0, y: 0 };
let drag = null;             // carrying an earbud
let spin = null;             // turning the laptop
// the cable is plugged into the laptop, so it turns up to 120° either way rather than winding the cable round itself
const YAW_RANGE = 2.1;
function clampYaw(y) {
  const c = Math.min(LAPTOP_YAW + YAW_RANGE, Math.max(LAPTOP_YAW - YAW_RANGE, y));
  if (c !== y) yawVel = 0;
  return c;
}
let yawVel = 0;

function onRevealed() { revealed = true; hintEl.classList.add('show'); }

function toScreen(v, cam = activeCam) {
  const p = v.clone().project(cam);
  return { x: (p.x + 1) / 2 * view.w, y: (1 - p.y) / 2 * view.h };
}
function setRay(e) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = e.clientX - rect.left; pointer.y = e.clientY - rect.top;
  ndc.set(pointer.x / view.w * 2 - 1, -(pointer.y / view.h) * 2 + 1);
  raycaster.setFromCamera(ndc, activeCam);
}
function budUnderPointer() {
  const hit = raycaster.intersectObjects(buds.map(b => b.group.userData.hit), false)[0];
  return hit && buds.find(b => b.group.userData.hit === hit.object && !b.snapped);
}
const liftPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(deskTop + 0.045));

canvas.addEventListener('pointerdown', e => {
  if (!revealed || mode !== 'desk') return;
  setRay(e);
  canvas.setPointerCapture(e.pointerId);
  const bud = budUnderPointer();
  if (bud) {
    const s = toScreen(sim.pos[bud.H]), goal = toScreen(slotPose().pos);
    drag = { bud, d0: Math.max(60, Math.hypot(goal.x - s.x, goal.y - s.y)), k: 0 };
    sim.pin[bud.H] = true;
    yawVel = 0;
    hintEl.classList.remove('show');
  } else {
    spin = { last: e.clientX };
    yawVel = 0;
  }
  canvas.style.cursor = 'grabbing';
});

canvas.addEventListener('pointermove', e => {
  setRay(e);
  if (spin) {
    yawVel = (e.clientX - spin.last) * 0.0065;
    spin.last = e.clientX;
    laptop.rotation.y = clampYaw(laptop.rotation.y + yawVel);
    return;
  }
  if (!drag) {
    if (mode === 'desk' && revealed) canvas.style.cursor = budUnderPointer() ? 'grab' : '';
    return;
  }
  // The bud stays under the cursor: carried just above the desk, and as it nears the hole
  // it moves onto a plane in front of the screen and turns to match the cut-out.
  const slot = slotPose(), goal = toScreen(slot.pos);
  const near = holeFilled ? 0 : 1 - clamp01(Math.hypot(pointer.x - goal.x, pointer.y - goal.y) / drag.d0);
  const k = ease.inOutCubic(near);
  const front = new THREE.Plane().setFromNormalAndCoplanarPoint(slot.normal, slot.pos.clone().addScaledVector(slot.normal, 0.012));
  const a0 = raycaster.ray.intersectPlane(liftPlane, new THREE.Vector3());
  const b0 = raycaster.ray.intersectPlane(front, new THREE.Vector3());
  const a = a0 ?? b0, b = b0 ?? a0;
  if (!a) return;
  sim.pos[drag.bud.H].lerpVectors(a, b, k);
  drag.k = k;
});

function endPointer() {
  canvas.style.cursor = '';
  if (spin) { spin = null; return; }
  if (!drag) return;
  const { bud } = drag;
  const slot = slotPose();
  const s = toScreen(sim.pos[bud.H]), goal = toScreen(slot.pos);
  if (!holeFilled && Math.hypot(s.x - goal.x, s.y - goal.y) < Math.max(26, drag.d0 * 0.16)) {
    plugIn(bud, drag.k);
  } else {
    sim.pin[bud.H] = false;                 // let go: it drops back to the desk
    setTimeout(() => { if (!holeFilled && mode === 'desk') hintEl.classList.add('show'); }, 1500);
  }
  drag = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

function plugIn(bud, k) {
  mode = 'placed';
  holeFilled = true;
  bud.snapped = true;
  const p0 = sim.pos[bud.H].clone();
  const q0 = freeQuat(bud).slerp(slotPose().quat, k);
  bud.hold = { q: q0.clone() };
  tween(0.45, t => {
    const e = ease.outCubic(t), slot = slotPose();
    sim.pos[bud.H].lerpVectors(p0, slot.pos, e);
    bud.hold.q.slerpQuaternions(q0, slot.quat, e);
    bud.squash = 1 - (1 - SNAP_SQUASH) * ease.inOutCubic(clamp01((t - 0.4) / 0.6));
  }, () => {
    bud.hold = null;
    hole.visible = false;
    flashScreen();
    puzzleSolvedAt = performance.now() / 1000;   // seams melt away, then we fly in
    setTimeout(zoomIn, (SEAM_FADE + 0.3) * 1000);
  });
}

function flashScreen() {
  const m = screenPlane.material, base = m.color.r;
  tween(0.6, k => m.color.setScalar(base * (1 + 0.3 * Math.sin(k * Math.PI))), () => m.color.setScalar(base));
}

/* ---------- zoom into the screen, then a free 3D model ---------- */
const flyCam = new THREE.PerspectiveCamera();
let controls = null;
let screenCentre = new THREE.Vector3();

function screenFillPose(cam) {
  const slot = slotPose();
  screenCentre = screenPlane.getWorldPosition(new THREE.Vector3());
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(slot.quat);
  const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const dist = Math.max(SH / 2 / t, SW / 2 / (t * cam.aspect)) * 1.06;
  const pos = screenCentre.clone().addScaledVector(slot.normal, dist);
  const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, screenCentre, up));
  return { pos, quat, dist };
}

function fly(toPos, toQuat, dur, done) {
  const p0 = flyCam.position.clone(), q0 = flyCam.quaternion.clone();
  tween(dur, k => {
    const e = ease.inOutCubic(k);
    flyCam.position.lerpVectors(p0, toPos, e);
    flyCam.quaternion.slerpQuaternions(q0, toQuat, e);
  }, done);
}

function zoomIn() {
  mode = 'zooming';
  yawVel = 0;
  flyCam.copy(photoCam);
  activeCam = flyCam;
  const end = screenFillPose(flyCam);
  fly(end.pos, end.quat, 2.2, () => {
    mode = 'model';
    controls = new OrbitControls(flyCam, canvas);
    controls.target.copy(screenCentre);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = end.dist * 0.6;
    controls.maxDistance = end.dist * 5;
    controls.update();
    backBtn.classList.add('show');
  });
}

backBtn.addEventListener('click', () => {
  if (mode !== 'model') return;
  mode = 'zooming';
  backBtn.classList.remove('show');
  controls.dispose(); controls = null;
  fly(photoCam.position, photoCam.quaternion, 1.8, () => { mode = 'desk'; activeCam = photoCam; });
});

// read-only hook for automated tests
window.__desk = {
  state: () => ({
    mode, revealed, holeFilled, puzzleActive, pieces: pieces.length, yaw: laptop.rotation.y,
    buds: buds.map(b => toScreen(sim.pos[b.H])), budsVisible: buds.map(b => !budHidden(b)),
    piece: toScreen(sim.pos[buds[1].H]), slot: toScreen(slotPose().pos),
  }),
};

/* ================================================================== resize + loop */
function resize() {
  const rect = canvas.getBoundingClientRect();
  view.w = rect.width; view.h = rect.height;
  const dpr = renderer.getPixelRatio();
  renderer.setSize(view.w, view.h, false);
  rt.setSize(Math.round(view.w * dpr), Math.round(view.h * dpr));
  bgMat.uniforms.uRes.value.set(view.w * dpr, view.h * dpr);
  fitPhotoCam();
  if (activeCam === flyCam) { flyCam.aspect = view.w / view.h; flyCam.updateProjectionMatrix(); }
  fitPuzzle();
}
let resizeTimer;
window.addEventListener('resize', () => {
  resize();
  clearTimeout(resizeTimer);
  if (puzzleActive) resizeTimer = setTimeout(() => buildPuzzle(false), 120);
});

resize();
buildPuzzle(true);
document.getElementById('loader').classList.add('done');
puzzleT0 = performance.now() / 1000;

let last = performance.now() / 1000;
renderer.setAnimationLoop(() => {
  const now = performance.now() / 1000;
  const raw = now - last; last = now;
  runTweens(now);
  screen.update(Math.min(0.5, raw), !reduceMotion);
  bgMat.uniforms.uTime.value = now;

  if (!spin && Math.abs(yawVel) > 1e-5) {                     // spin inertia (frame-rate independent)
    const f = Math.min(raw, 0.1) * 60;
    laptop.rotation.y = clampYaw(laptop.rotation.y + yawVel * f);
    yawVel *= Math.pow(0.92, f);
  }
  laptop.updateMatrixWorld(true);
  stepPhysics(Math.min(raw, 1 / 20));
  syncCables(drag?.k ?? 0);
  if (!holeFilled) holeEdgeMat.color.setHSL(0.62, 1, 0.38 + 0.2 * (Math.sin(now * 3) * 0.5 + 0.5));   // the hole's rim pulses blue
  controls?.update();

  const draw3d = target => {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(bgScene, bgCam);
    renderer.clearDepth();
    renderer.render(scene3d, activeCam);
  };
  if (puzzleActive) {
    updatePuzzle(now);
    draw3d(rt);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(puzzleScene, puzzleCam);
  } else {
    draw3d(null);
  }

});
