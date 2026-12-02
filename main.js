import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { jigsawShape, extrudePiece } from './jigsaw.js';
import { createScreen, CW } from './screen.js';
import { createOS } from './os.js';
import { createCloud } from './cloud.js';
import { createDetail } from './detail.js';
import { PROFILE, SECTIONS } from './content.js';

// The jigsaw is switched off for now: the laptop shows the navigation straight away. Set this to true
// to bring back the pieces, the flip and the decode.
const PUZZLE = false;

/* ================================================================== setup */
const canvas = document.getElementById('stage');
const hintEl = document.getElementById('hint');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;   // the screen's colours come through exactly as drawn
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;        // re-rendered only on frames where something moves
renderer.autoClear = false;
renderer.setClearColor(0x0b0c0e, 0);           // alpha 0 so the desk reflection only shows real objects

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const clamp01 = v => Math.min(1, Math.max(0, v));
const ease = {
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuart: t => 1 - Math.pow(1 - t, 4),
  inOutSine: t => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t, s = 1.2) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
};

const tweens = [];
const SPEED = +new URLSearchParams(location.search).get('speed') || 1;   // ?speed=0.25 for slow motion
function tween(dur, onUpdate, onDone, delay = 0) {
  tweens.push({ t0: performance.now() / 1000 + delay / SPEED, dur: reduceMotion ? 0.01 : dur / SPEED, onUpdate, onDone });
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
  document.fonts.load('600 60px "Inter Tight"').catch(() => null),
  document.fonts.load('400 30px "Inter Tight"').catch(() => null),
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

// mirror-like reflection of the laptop and pieces on the desk top, blended in softly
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
  textureWidth: 512, textureHeight: 512, clipBias: 0.002, color: 0xffffff, shader: FadeReflectorShader,
});
reflector.material.transparent = true;
reflector.material.depthWrite = false;
reflector.material.uniforms.opacity.value = 0.32;
reflector.rotation.x = -Math.PI / 2;
reflector.position.set((DESK.left + DESK.right - DESK.r) / 2, DESK_Y + 0.0035, (DESK.front + DESK.back) / 2);
scene3d.add(reflector);

/* ---------- the MacBook ---------- */
const laptop = gltf.scene;
// the whole laptop (base + lid) in its own frame: used to keep the pieces in view and to seat it on the desk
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
const SCREEN_BASE = screenPlane.material.color.r;

/* ---------- the screen as a jigsaw: ~130 black pieces float in and build it, 2 land on the desk ---------- */
// The screen is cut into a 16 x 8 jigsaw. Every piece's face shows its part of the live screen.
const GC = 16, GR = 8;
const cellW = SW / GC, cellH = SH / GR;
const PIECE_T = 0.003, PIECE_BEVEL = 0.0005;
const deskTop = DESK_Y + 0.0035;
const MISSING = !PUZZLE ? [] : [
  { cell: [3, 2], desk: [-0.30, 0.10, 0.6] },
  { cell: [11, 5], desk: [-0.21, 0.24, -0.4] },
];
// all-black pieces: just enough sheen on the edges and faces to read their shape in flight
const pieceSide = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.35, metalness: 0.5, envMapIntensity: 0.6 });
const pieceBack = new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.5, metalness: 0.2, envMapIntensity: 0.25 });
const pieceFront = new THREE.MeshBasicMaterial({ color: 0x07080a });   // unlit, so it stays black like the screen glass
const pieceLit = new THREE.MeshBasicMaterial({ map: screen.texture, color: new THREE.Color().setScalar(SCREEN_BASE) });   // its part of the page
// the two gaps glow blue so they stand out on the black screen
const holeFill = new THREE.MeshBasicMaterial({ color: 0x0c2358 });
const holeRim = new THREE.MeshBasicMaterial({ color: 0x4d86ff, side: THREE.DoubleSide });
/** A band of width `w` just inside a closed outline (lines can't be drawn thicker than a pixel). */
function rimGeometry(shape, w) {
  let pts = shape.getPoints(10);
  pts = pts.filter((p, i) => p.distanceTo(pts[(i + 1) % pts.length]) > 1e-7);
  const inward = THREE.ShapeUtils.isClockWise(pts) ? -1 : 1;
  const n = pts.length, pos = [], idx = [];
  pts.forEach((p, i) => {
    const t = pts[(i + 1) % n].clone().sub(pts[(i + n - 1) % n]).normalize();
    pos.push(p.x, p.y, 0, p.x - t.y * w * inward, p.y + t.x * w * inward, 0);
    const a = i * 2, b = ((i + 1) % n) * 2;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  });
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(idx);
}

// tab directions shared by neighbouring pieces (seeded, so the cut is the same on every visit)
let seed = 20261201;
const coin = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 < 0.5 ? 1 : -1; };
const vEdge = [...Array(GR)].map(() => [...Array(GC - 1)].map(coin));
const hEdge = [...Array(GR - 1)].map(() => [...Array(GC)].map(coin));
const cellEdges = (c, r) => [
  r === 0 ? 0 : -hEdge[r - 1][c], c === GC - 1 ? 0 : vEdge[r][c],
  r === GR - 1 ? 0 : hEdge[r][c], c === 0 ? 0 : -vEdge[r][c - 1],
];

/** A piece for cell (c, r): front face at z = 0, centred on its cell, uv'd onto its part of the screen. */
function makePiece(c, r) {
  const shape = jigsawShape(cellW, cellH, cellEdges(c, r));
  const slotLocal = new THREE.Vector3(-SW / 2 + (c + 0.5) * cellW, SH / 2 - (r + 0.5) * cellH, 0);
  const geo = extrudePiece(shape, { depth: PIECE_T, curveSegments: 7, bevelEnabled: true, bevelThickness: PIECE_BEVEL, bevelSize: 0.00025, bevelSegments: 1 });
  geo.translate(-cellW / 2, cellH / 2, -(PIECE_T + PIECE_BEVEL));
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (slotLocal.x + pos.getX(i)) / SW + 0.5, (slotLocal.y + pos.getY(i)) / SH + 0.5);
  const mesh = new THREE.Mesh(geo, [pieceBack, pieceSide, pieceFront]);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.visible = false;
  return { mesh, shape, slotLocal };
}

// world frame on the desk, turned with the laptop's resting angle (x right, z towards the viewer)
const deskFrame = new THREE.Object3D();
deskFrame.position.set(0, deskTop, 0);
deskFrame.rotation.y = LAPTOP_YAW;
deskFrame.updateMatrixWorld(true);
const FACE_UP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const deskQuat = yaw => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(FACE_UP);
const LIE_Y = deskTop + PIECE_T + PIECE_BEVEL * 2;   // the piece's face height when lying face-up

// the pieces that assemble the screen (children of the screen, so they line up exactly)
const isMissing = (c, r) => MISSING.some(m => m.cell[0] === c && m.cell[1] === r);
const assembly = [];
if (PUZZLE) for (let r = 0; r < GR; r++) for (let c = 0; c < GC; c++) {
  if (isMissing(c, r)) continue;
  const p = makePiece(c, r);
  screenPlane.add(p.mesh);
  assembly.push({ ...p, c, r });
}

// the two that fall: their holes stay in the screen, and they end up on the desk for you to place
const tiles = MISSING.map(({ cell: [c, r], desk }, idx) => {
  const { mesh, shape, slotLocal } = makePiece(c, r);
  const hole = new THREE.Group();
  hole.position.set(slotLocal.x - cellW / 2, slotLocal.y + cellH / 2, 0.00005);
  hole.add(new THREE.Mesh(new THREE.ShapeGeometry(shape, 8), holeFill));
  const rimMesh = new THREE.Mesh(rimGeometry(shape, 0.0007), holeRim);
  rimMesh.position.z = 0.00015;               // just above the neighbouring pieces' faces
  hole.add(rimMesh);
  hole.visible = false;                       // shown once the rest of the screen is built
  screenPlane.add(hole);
  scene3d.add(mesh);
  const yaw = LAPTOP_YAW + desk[2];
  const deskPos = deskFrame.localToWorld(new THREE.Vector3(desk[0], 0, desk[1])).setY(LIE_Y);
  return { idx, c, r, mesh, hole, slotLocal, yaw, deskPos, state: 'intro' };
});
let placedCount = 0;

// the jigsaw's cut lines stay on the screen once it's built
const seams = new THREE.Group();
if (PUZZLE) {
  const dark = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6 });
  const light = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 });
  for (let r = 0; r < GR; r++) for (let c = 0; c < GC; c++) {
    const g = new THREE.BufferGeometry().setFromPoints(jigsawShape(cellW, cellH, cellEdges(c, r)).getPoints(8));
    const x = -SW / 2 + c * cellW, y = SH / 2 - r * cellH;
    const a = new THREE.LineLoop(g, dark); a.position.set(x, y, 0.00016);
    const b = new THREE.LineLoop(g, light); b.position.set(x + 0.0003, y - 0.0003, 0.00015);
    seams.add(a, b);
  }
  seams.visible = false;
  screenPlane.add(seams);
}

// the display is dark until the pieces have built it
screenPlane.material.map = null;
screenPlane.material.color.setHex(0x050607);
screenPlane.material.needsUpdate = true;

function slotPose(t) {
  screenPlane.updateWorldMatrix(true, false);
  const quat = screenPlane.getWorldQuaternion(new THREE.Quaternion());
  const pos = screenPlane.localToWorld(t.slotLocal.clone().setZ(0.0001));
  return { pos, quat, normal: new THREE.Vector3(0, 0, 1).applyQuaternion(quat) };
}

/* ---------- pieces on the desk never end up under, inside or behind the laptop, or off the desk ---------- */
const allInv = new THREE.Matrix4();
const PIECE_MARGIN = Math.hypot(cellW, cellH) * 0.62;
const lcl = new THREE.Vector3(), lray = new THREE.Ray(), hitV = new THREE.Vector3();
function hiddenByLaptop(p) {
  lray.origin.copy(photoCam.position).applyMatrix4(allInv);
  lcl.copy(p).applyMatrix4(allInv);
  lray.direction.copy(lcl).sub(lray.origin);
  const dist = lray.direction.length();
  lray.direction.normalize();
  const hit = lray.intersectBox(allBox, hitV);
  return !!hit && hit.distanceTo(lray.origin) < dist - 0.01;
}
/** Moves a desk-level point out of the laptop's footprint, through the nearest side the camera can see. */
function pushOutOfFootprint(p) {
  allInv.copy(laptop.matrixWorld).invert();
  const camL = photoCam.position.clone().applyMatrix4(allInv);
  const c = allBox.getCenter(new THREE.Vector3());
  const toCam = new THREE.Vector2(camL.x - c.x, camL.z - c.z).normalize();
  const bx0 = allBox.min.x - PIECE_MARGIN, bx1 = allBox.max.x + PIECE_MARGIN;
  const bz0 = allBox.min.z - PIECE_MARGIN, bz1 = allBox.max.z + PIECE_MARGIN;
  lcl.copy(p).applyMatrix4(allInv);
  if (lcl.x > bx0 && lcl.x < bx1 && lcl.z > bz0 && lcl.z < bz1) {
    const exits = [
      { d: lcl.x - bx0, n: [-1, 0], set: () => { lcl.x = bx0; } },
      { d: bx1 - lcl.x, n: [1, 0], set: () => { lcl.x = bx1; } },
      { d: lcl.z - bz0, n: [0, -1], set: () => { lcl.z = bz0; } },
      { d: bz1 - lcl.z, n: [0, 1], set: () => { lcl.z = bz1; } },
    ].map(e => ({ ...e, cost: e.d + (e.n[0] * toCam.x + e.n[1] * toCam.y < 0.15 ? 10 : 0) }))
     .sort((a, z) => a.cost - z.cost);
    exits[0].set();
    p.copy(lcl.applyMatrix4(laptop.matrixWorld));
  }
  p.x = Math.min(DESK.right - 0.1, Math.max(DESK.left + 0.05, p.x));
  p.z = Math.min(DESK.front - 0.04, Math.max(DESK.back + 0.05, p.z));
  return p;
}

/** Moves a desk-level point away from the viewer until a piece there isn't covered by the big name. */
const nameEl = document.querySelector('#nameplate h1');
function clearOfName(p) {
  const r = nameEl.getBoundingClientRect(), away = photoCam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
  const top = r.top, pad = view.h * 0.035;
  for (let i = 0; i < 60; i++) {
    const s = toScreen(p, photoCam);
    if (s.y + pad < top || s.x - pad > r.right) break;
    p.addScaledVector(away, 0.008);
  }
  return p;
}

function keepPiecesInView(dt) {
  allInv.copy(laptop.matrixWorld).invert();
  const M = laptop.matrixWorld;
  const camL = photoCam.position.clone().applyMatrix4(allInv);
  const c = allBox.getCenter(new THREE.Vector3());
  const toCam = new THREE.Vector2(camL.x - c.x, camL.z - c.z).normalize();
  for (const t of tiles) {
    if (t.state !== 'desk') continue;
    const p = t.mesh.position;
    pushOutOfFootprint(p).setY(LIE_Y);
    if (hiddenByLaptop(p)) {                  // behind the lid: slide round to the camera's side
      lcl.copy(p).applyMatrix4(allInv);
      const goal = new THREE.Vector3(c.x + toCam.x * (allBox.max.x - c.x + PIECE_MARGIN * 2), lcl.y, c.z + toCam.y * (allBox.max.z - c.z + PIECE_MARGIN * 2));
      lcl.lerp(goal, 1 - Math.pow(0.004, dt));
      p.copy(lcl.applyMatrix4(M)).setY(LIE_Y);
    }
  }
}

/* ================================================================== camera framing */
// Each layout frames a box around the laptop + pieces; the camera backs off until it fits.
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

/* ================================================================== intro */
// The laptop spins in and settles facing forward; then plain black pieces float in from every
// direction and lock together into a blank screen. Two drift down onto the desk instead.
const INTRO = { spin: 3.6, turns: 1.25, fly: 2.6, spread: 2.2 };
const randQuat = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3));
const floatEase = k => 1 - Math.pow(1 - k, 2.4);     // already moving off-screen, drifting softly to a stop

function startIntro() {
  for (const t of tiles) clearOfName(t.deskPos);
  if (reduceMotion) { finishScreen(); for (const t of tiles) landTile(t); onRevealed(); return; }
  const y1 = LAPTOP_YAW, y0 = LAPTOP_YAW - Math.PI * 2 * INTRO.turns;
  laptop.rotation.y = y0;
  tween(INTRO.spin, k => { laptop.rotation.y = y0 + (y1 - y0) * ease.outQuart(k); }, PUZZLE ? startAssembly : onRevealed);
}

function floatFrame() {
  const cam = photoCam;
  const ty = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), tx = ty * cam.aspect;
  const centre = screenPlane.getWorldPosition(new THREE.Vector3());
  const d = cam.position.distanceTo(centre);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(screenPlane.getWorldQuaternion(new THREE.Quaternion()));
  return { centre, right, up, normal, tx: tx * d, ty: ty * d };
}

/** A route (world space) from a random point just outside the view, all round the screen, into a slot. */
function floatRoute(F, slotPos, slotNormal) {
  const a = Math.random() * Math.PI * 2, s = 1.15 + Math.random() * 0.4;
  const p0 = F.centre.clone()
    .addScaledVector(F.right, Math.cos(a) * F.tx * s)
    .addScaledVector(F.up, Math.sin(a) * F.ty * s)
    .addScaledVector(F.normal, -0.25 + Math.random() * 0.55);   // some from behind the screen's plane, some from nearer the viewer
  // a lazy curve: the first control point drifts sideways across the direct line
  const side = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0);
  const p1 = p0.clone().lerp(slotPos, 0.45)
    .addScaledVector(F.right, side.x * (Math.random() - 0.5) * 0.25)
    .addScaledVector(F.up, side.y * (Math.random() - 0.5) * 0.25)
    .addScaledVector(slotNormal, 0.08);
  return { p0, p1, p2: slotPos.clone().addScaledVector(slotNormal, 0.07), p3: slotPos, q0: randQuat() };
}
function routePos(P, k, out) {
  const u = 1 - k;
  return out.copy(P.p0).multiplyScalar(u * u * u).addScaledVector(P.p1, 3 * u * u * k).addScaledVector(P.p2, 3 * u * k * k).addScaledVector(P.p3, k * k * k);
}

function startAssembly() {
  laptop.updateMatrixWorld(true);
  screenPlane.updateMatrixWorld(true);
  const F = floatFrame();
  const inv = screenPlane.matrixWorld.clone().invert();
  const invQ = screenPlane.getWorldQuaternion(new THREE.Quaternion()).invert();
  const ident = new THREE.Quaternion(), w = new THREE.Vector3();
  let landed = 0;
  for (const p of assembly) {
    const P = floatRoute(F, screenPlane.localToWorld(p.slotLocal.clone().setZ(0.0001)), F.normal);
    const q0 = invQ.clone().multiply(P.q0);   // its start tumble, in the screen's frame
    const p3 = p.slotLocal.clone().setZ(0.0001);
    tween(INTRO.fly, k => {
      p.mesh.visible = k > 0;
      const e = floatEase(k);
      p.mesh.position.copy(routePos(P, e, w).applyMatrix4(inv));
      p.mesh.quaternion.slerpQuaternions(q0, ident, ease.inOutCubic(e));
    }, () => {
      p.mesh.position.copy(p3); p.mesh.quaternion.identity();
      if (++landed === assembly.length) finishScreen();
    }, Math.random() * INTRO.spread);
  }
  tiles.forEach((t, i) => floatToDesk(t, F, INTRO.spread * (0.35 + i * 0.3)));
}

// a missing piece floats in with the rest, then peels away and drifts down onto the desk
function floatToDesk(t, F, delay) {
  const slot = slotPose(t);
  const P = floatRoute(F, slot.pos, slot.normal);
  const PEEL = 0.5, w = new THREE.Vector3();
  tween(INTRO.fly * 0.55, k => {
    t.mesh.visible = k > 0;
    const e = floatEase(k) * PEEL;
    t.mesh.position.copy(routePos(P, e, w));
    t.mesh.quaternion.slerpQuaternions(P.q0, slot.quat, ease.inOutCubic(e));
  }, () => {
    const a = t.mesh.position.clone(), qa = t.mesh.quaternion.clone(), qb = deskQuat(t.yaw);
    tween(1.3, k => {
      const h = ease.inOutSine(k), y = ease.inOutCubic(k);
      t.mesh.position.set(a.x + (t.deskPos.x - a.x) * h, a.y + (LIE_Y - a.y) * y, a.z + (t.deskPos.z - a.z) * h);
      t.mesh.quaternion.slerpQuaternions(qa, qb, ease.inOutCubic(k));
    }, () => {
      landTile(t);
      if (tiles.every(x => x.state === 'desk') && screenBuilt) onRevealed();
    });
  }, delay);
}

function landTile(t) {
  t.mesh.visible = true;
  t.mesh.position.copy(t.deskPos);
  t.mesh.quaternion.copy(deskQuat(t.yaw));
  t.state = 'desk';
}

let screenBuilt = false, solved = !PUZZLE;
function finishScreen() {
  // the black pieces stay where they are; the two gaps open up
  for (const p of assembly) { p.mesh.visible = true; p.mesh.position.copy(p.slotLocal).setZ(0.0001); p.mesh.quaternion.identity(); }
  for (const t of tiles) t.hole.visible = true;
  screenBuilt = true;
  if (tiles.every(x => x.state === 'desk')) onRevealed();
}

/* Every piece is in: they all flip and spin at speed, rippling out from the last one placed, and come
   to rest showing the hero page. A seamless sheet of the page then fades in over them. */
const FLIP = { dur: 1.9, ripple: 0.6, settle: 0.35, zoomAt: 1.0 };
const sheet = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH),
  new THREE.MeshBasicMaterial({ map: screen.texture, color: pieceLit.color, transparent: true, opacity: 0, depthWrite: false }));
sheet.position.z = 0.0004;
sheet.visible = false;
screenPlane.add(sheet);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

function revealScreen(lastPlaced) {
  solved = true;
  mode = 'solving';                           // no dragging while it resolves
  if (reduceMotion) { settleScreen(); zoomIn(); return; }
  const all = [...assembly, ...tiles], spinQ = new THREE.Quaternion();
  let resting = 0;
  for (const p of all) {
    const a = Math.random() * Math.PI * 2, axis = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
    const flips = 4 + (Math.random() * 3 | 0), spins = (Math.random() < 0.5 ? -1 : 1) * (1 + (Math.random() * 2 | 0));
    const delay = p.slotLocal.distanceTo(lastPlaced.slotLocal) / SW * FLIP.ripple + Math.random() * 0.1;
    let lit = false;
    tween(FLIP.dur, k => {
      const e = 1 - Math.pow(1 - k, 2.6), angle = e * flips * Math.PI * 2;
      // clear of the display while it turns, flush again for the last quarter turn
      const near = Math.min(1, e * flips * 4, (1 - e) * flips * 4);
      p.mesh.position.copy(p.slotLocal).setZ(0.0001 + 0.02 * near * (2 - near));
      p.mesh.quaternion.setFromAxisAngle(axis, angle).multiply(spinQ.setFromAxisAngle(Z_AXIS, e * spins * Math.PI * 2));
      // the face changes from black to the page while it's turned away
      if (!lit && ((k > 0.15 && Math.cos(angle) < 0) || k > 0.6)) { lit = true; p.mesh.material = [pieceBack, pieceSide, pieceLit]; }
    }, () => {
      p.mesh.position.copy(p.slotLocal).setZ(0.0001);
      p.mesh.quaternion.identity();
      if (++resting < all.length || settled) return;
      sheet.visible = true;
      tween(FLIP.settle, k => { sheet.material.opacity = ease.inOutSine(k); }, settleScreen);
    }, delay);
  }
  tween(0.01, () => {}, zoomIn, FLIP.zoomAt); // zoom in as the pieces slow down
}

let settled = false;
/** Swaps the pieces for the single smooth screen they now match. */
function settleScreen() {
  if (settled) return;
  settled = true;
  for (const p of [...assembly, ...tiles]) p.mesh.visible = false;
  sheet.visible = false;
  screenPlane.material.map = screen.texture;
  screenPlane.material.color.setScalar(SCREEN_BASE);
  screenPlane.material.needsUpdate = true;
}

/* ================================================================== interaction */
let mode = 'desk';           // desk → solving (pieces flip) → zooming → os → zooming (back) → desk
let revealed = false;
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pointer = { x: 0, y: 0 };
let drag = null;             // carrying a piece
let spin = null;             // turning the laptop
// Spinning works like grabbing a turntable: the point under the cursor on the desk turns around the
// laptop's centre, so circling the mouse keeps it spinning. No limit on how far it turns.
const spinPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -deskTop);
const spinHit = new THREE.Vector3();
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
let yawVel = 0;

function onRevealed() { if (revealed) return; revealed = true; hintEl.classList.add('show'); }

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
function pieceUnderPointer() {
  const free = tiles.filter(t => t.state === 'desk');
  const hit = raycaster.intersectObjects(free.map(t => t.mesh), false)[0];
  return hit && free.find(t => t.mesh === hit.object);
}
function screenUnderPointer() {
  const hit = raycaster.intersectObject(screenPlane, false)[0];
  return hit ? { px: hit.uv.x * CW, py: (1 - hit.uv.y) * CH } : null;
}
const liftPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(deskTop + 0.04));

canvas.addEventListener('pointerdown', e => {
  setRay(e);
  if (mode === 'os') {
    const s = screenUnderPointer();
    os.pointer(s?.px, s?.py, 'click');
    return;
  }
  if (!revealed || mode !== 'desk') return;
  canvas.setPointerCapture(e.pointerId);
  const t = pieceUnderPointer();
  if (t) {
    const s = toScreen(t.mesh.position), goal = toScreen(slotPose(t).pos);
    drag = { t, d0: Math.max(60, Math.hypot(goal.x - s.x, goal.y - s.y)), k: 0, q0: t.mesh.quaternion.clone() };
    t.state = 'drag';
    yawVel = 0;
    hintEl.classList.remove('show');
  } else {                                    // a drag spins the laptop; a click on the screen (see endPointer) opens it
    spin = { lastX: e.clientX, ang: null, x0: e.clientX, y0: e.clientY, onScreen: placedCount === tiles.length && !!screenUnderPointer(), moved: false };
    spinDelta(e);
    yawVel = 0;
  }
  canvas.style.cursor = 'grabbing';
});

canvas.addEventListener('pointermove', e => {
  setRay(e);
  if (mode === 'os') {
    const s = screenUnderPointer();
    canvas.style.cursor = os.pointer(s?.px, s?.py, 'move') ? 'pointer' : '';
    return;
  }
  if (spin) {
    if (!spin.moved && spin.onScreen && Math.hypot(e.clientX - spin.x0, e.clientY - spin.y0) < 6) return;
    spin.moved = true;
    yawVel = spinDelta(e);
    laptop.rotation.y += yawVel;
    return;
  }
  if (!drag) {
    if (mode === 'desk' && revealed) {
      const s = placedCount === tiles.length && screenUnderPointer();
      canvas.style.cursor = pieceUnderPointer() ? 'grab' : s ? 'pointer' : 'grab';
    }
    return;
  }
  // The piece stays under the cursor: carried above the desk, and as it nears its hole it moves
  // onto a plane just in front of the screen and turns to face out of it.
  const { t } = drag;
  const slot = slotPose(t), goal = toScreen(slot.pos);
  const k = ease.inOutCubic(1 - clamp01(Math.hypot(pointer.x - goal.x, pointer.y - goal.y) / drag.d0));
  const front = new THREE.Plane().setFromNormalAndCoplanarPoint(slot.normal, slot.pos.clone().addScaledVector(slot.normal, 0.012));
  const a0 = raycaster.ray.intersectPlane(liftPlane, new THREE.Vector3());
  const b0 = raycaster.ray.intersectPlane(front, new THREE.Vector3());
  const a = a0 ?? b0, b = b0 ?? a0;
  if (!a) return;
  // Over the laptop the desk-height point falls behind the screen, so ride the plane in front of it
  // instead (the two meet where the planes cross, so the switch is seamless).
  const inFront = front.distanceToPoint(a) >= 0;
  if (inFront) t.mesh.position.lerpVectors(a, b, k); else t.mesh.position.copy(b);
  t.mesh.quaternion.slerpQuaternions(drag.q0, slot.quat, k);
  drag.k = k;
});

let wheelAcc = 0;
canvas.addEventListener('wheel', e => {
  if (mode !== 'os') return;
  e.preventDefault();
  wheelAcc += e.deltaY;
  while (Math.abs(wheelAcc) >= 80) { os.wheel(Math.sign(wheelAcc)); wheelAcc -= Math.sign(wheelAcc) * 80; }
}, { passive: false });

window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (mode === 'desk' && revealed && placedCount === tiles.length && (e.key === 'Enter' || e.key === ' ') && !e.target.closest?.('a')) { e.preventDefault(); zoomIn(); }
  else if (mode === 'os') { if (os.key(e)) e.preventDefault(); }
  else if ((mode === 'detail' || (mode === 'opening' && wantDetail)) && ['Escape', 'Backspace', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); if (!e.repeat) leaveDetail(); }
});

function endPointer(e) {
  if (mode === 'os') return;
  canvas.style.cursor = '';
  if (spin) {
    const click = spin.onScreen && !spin.moved && e.type === 'pointerup';
    spin = null;
    if (click) {
      zoomIn();                               // only moves closer: nothing on the screen is chosen
    }
    return;
  }
  if (!drag) return;
  const { t } = drag;
  const s = toScreen(t.mesh.position), goal = toScreen(slotPose(t).pos);
  if (Math.hypot(s.x - goal.x, s.y - goal.y) < Math.max(40, drag.d0 * 0.22)) placePiece(t);
  else dropPiece(t);
  drag = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

function dropPiece(t) {
  t.state = 'falling';
  const p0 = t.mesh.position.clone(), q0 = t.mesh.quaternion.clone();
  const p1 = pushOutOfFootprint(clearOfName(pushOutOfFootprint(p0.clone()).setY(LIE_Y))).setY(LIE_Y), q1 = deskQuat(t.yaw);   // never lands on or behind the laptop
  tween(0.35, k => {
    const e = ease.outCubic(k);
    t.mesh.position.lerpVectors(p0, p1, e);
    t.mesh.quaternion.slerpQuaternions(q0, q1, e);
  }, () => {
    t.state = 'desk';
    setTimeout(() => { if (placedCount < tiles.length && mode === 'desk' && !drag) hintEl.classList.add('show'); }, 1500);
  });
}

function placePiece(t) {
  t.state = 'snapping';
  const p0 = t.mesh.position.clone(), q0 = t.mesh.quaternion.clone();
  tween(0.4, k => {
    const e = ease.outCubic(k), slot = slotPose(t);
    t.mesh.position.lerpVectors(p0, slot.pos, e);
    t.mesh.quaternion.slerpQuaternions(q0, slot.quat, e);
  }, () => {
    t.state = 'placed';
    screenPlane.attach(t.mesh);               // from now on it turns with the laptop
    t.mesh.position.copy(t.slotLocal).setZ(0.0001);
    t.mesh.quaternion.identity();
    t.hole.visible = false;
    placedCount++;
    if (placedCount === tiles.length) revealScreen(t); else setTimeout(() => { if (mode === 'desk' && !drag) hintEl.classList.add('show'); }, 1200);
  });
}


/* ---------- zoom into the screen, which decodes into the portfolio ---------- */
const flyCam = new THREE.PerspectiveCamera();

const os = createOS(CW, CH, PROFILE, SECTIONS, { onExit: () => leaveScreen(), onDetail: (item, i) => openDetail(item, i) });

// the idle screen's points, lying just over the display
const cloud = createCloud({ SW, SH, CW, CH });
if (!PUZZLE) screenPlane.add(cloud.points);
const detail = createDetail(renderer, { reduceMotion, onBack: () => leaveDetail() });

function showNavigation() {
  cloud.setText(os.menuLines());
  os.fade(0);
  os.start(null, { instant: true });
  setScreenMode(true);
}

function screenFillPose(cam) {
  screenPlane.updateWorldMatrix(true, false);
  const quat = screenPlane.getWorldQuaternion(new THREE.Quaternion());
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
  const centre = screenPlane.getWorldPosition(new THREE.Vector3());
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
  const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const dist = Math.max(SH / 2 / t, SW / 2 / (t * cam.aspect)) * 1.04;
  const pos = centre.clone().addScaledVector(normal, dist);
  return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, centre, up)) };
}

function fly(toPos, toQuat, dur, done) {
  const p0 = flyCam.position.clone(), q0 = flyCam.quaternion.clone();
  tween(dur, k => {
    const e = ease.inOutCubic(k);
    flyCam.position.lerpVectors(p0, toPos, e);
    flyCam.quaternion.slerpQuaternions(q0, toQuat, e);
  }, done);
}

function setScreenMode(osOn) {
  settleScreen();                             // in case the flip was cut short (e.g. a background tab)
  screenPlane.material.map = osOn ? os.texture : screen.texture;
  screenPlane.material.needsUpdate = true;
}

function zoomIn() {
  if (mode !== 'desk' && mode !== 'solving') return;
  mode = 'zooming';
  document.body.classList.add('zoomed');
  yawVel = 0;
  hintEl.classList.remove('show');
  canvas.style.cursor = '';
  flyCam.copy(photoCam);
  activeCam = flyCam;
  const end = screenFillPose(flyCam);
  if (!PUZZLE) {
    // the points unroll into the menu as the screen comes closer, then the crisp menu takes over
    fly(end.pos, end.quat, 1.9);
    tween(2.3, k => { cloud.morph = k; }, () => {
      tween(0.4, k => { os.fade(k); cloud.alpha = 1 - k; }, () => { mode = 'os'; setTimeout(detail.prepare, 200); });
    });
    return;
  }
  // the hero page fills the view, then a band of digits sweeps down it, turning it into the navigable screen
  fly(end.pos, end.quat, 2.2, () => {
    mode = 'os';
    os.start(screen.canvas);
    setScreenMode(true);
  });
}

function leaveScreen() {
  if (mode !== 'os') return;
  mode = 'zooming';
  document.body.classList.remove('zoomed');
  canvas.style.cursor = '';
  const landed = () => { mode = 'desk'; activeCam = photoCam; };
  if (PUZZLE) { os.stop(); setScreenMode(false); fly(photoCam.position, photoCam.quaternion, 1.6, landed); return; }
  cloud.morph = 1;
  tween(0.3, k => { os.fade(1 - k); cloud.alpha = k; }, () => {
    os.home();
    tween(1.9, k => { cloud.morph = 1 - k; });
    fly(photoCam.position, photoCam.quaternion, 1.9, landed);
  });
}

/* ---------- a company's own page ---------- */
// The camera pushes through the laptop's screen while everything on the desk goes dark; the title makes
// its own way to the page's corner (see detail.js). Back runs it all in reverse.
const dark = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x07080a, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
dark.position.z = -0.5;
const darkScene = new THREE.Scene().add(dark);
let detailItem = null, wantDetail = false;

/** A point on the screen's canvas, in page pixels, when the camera is at rest in front of the screen. */
function titleOnPage(i) {
  const t = os.titleAt(i), cam = flyCam.clone(), pose = screenFillPose(cam);
  cam.position.copy(pose.pos); cam.quaternion.copy(pose.quat); cam.updateMatrixWorld(true);
  const at = (x, y) => toScreen(screenPlane.localToWorld(pxToPlane(x, y)), cam);
  const a = at(t.x, t.y), b = at(t.x + 100, t.y);
  return { x: a.x, y: a.y, size: t.size * (b.x - a.x) / 100 };
}
function pushThrough(from, to, dur, done) {
  const pose = screenFillPose(flyCam), normal = new THREE.Vector3(0, 0, 1).applyQuaternion(pose.quat);
  const near = pose.pos.distanceTo(screenPlane.getWorldPosition(new THREE.Vector3())) * 0.45;
  tween(dur, k => {
    const e = from + (to - from) * ease.inOutCubic(k);
    flyCam.position.copy(pose.pos).addScaledVector(normal, -near * e);
    dark.material.opacity = clamp01(e * 1.25);
  }, done);
}

function openDetail(item, i) {
  if (mode !== 'os') return;
  detailItem = { item, i };
  history.pushState({ detail: true }, '');                // so the browser's Back button closes it, too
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
  detail.close(titleOnPage(detailItem.i), () => {
    os.lift(-1); os.update(0);
    mode = 'os';
    if (wantDetail) showDetail();
  });
  pushThrough(1, 0, 0.8);
}
function leaveDetail() { if (wantDetail) { wantDetail = false; history.back(); } }   // → popstate
if (history.state?.detail) history.replaceState(null, '');                                 // reloaded while reading
window.addEventListener('popstate', e => {
  wantDetail = !!e.state?.detail;
  if (!wantDetail && mode === 'detail') hideDetail();
  else if (wantDetail && mode === 'os' && detailItem) showDetail();
  // mid-flight, the transition checks wantDetail when it finishes
});

// read-only hook for automated tests
window.__desk = {
  state: () => ({
    mode, revealed, placed: placedCount, screenBuilt, yaw: laptop.rotation.y, os: os.state,
    morph: cloud.morph, pieces: tiles.map(t => ({ state: t.state, at: toScreen(t.mesh.getWorldPosition(new THREE.Vector3())), slot: toScreen(slotPose(t).pos), hidden: t.state === 'desk' && hiddenByLaptop(t.mesh.position) })),
  }),
};

/* ================================================================== resize + loop */
function resize() {
  const rect = canvas.getBoundingClientRect();
  view.w = rect.width; view.h = rect.height;
  const dpr = renderer.getPixelRatio();
  renderer.setSize(view.w, view.h, false);
  bgMat.uniforms.uRes.value.set(view.w * dpr, view.h * dpr);
  fitPhotoCam();
  if (activeCam === flyCam) { flyCam.aspect = view.w / view.h; flyCam.updateProjectionMatrix(); }
  if (mode === 'os') { const p = screenFillPose(flyCam); flyCam.position.copy(p.pos); flyCam.quaternion.copy(p.quat); }
  detail.resize(view.w, view.h);
}
window.addEventListener('resize', resize);

resize();
if (!PUZZLE) showNavigation();
document.getElementById('loader').classList.add('done');
startIntro();

let last = performance.now() / 1000, firstFrames = 3;
const screenNormalW = new THREE.Vector3(), screenQuatW = new THREE.Quaternion(), screenPosW = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const now = performance.now() / 1000;
  const raw = now - last; last = now;
  runTweens(now);
  if (PUZZLE && solved && mode !== 'os') screen.update(Math.min(0.5, raw), !reduceMotion);
  bgMat.uniforms.uTime.value = now;

  if (!spin && Math.abs(yawVel) > 1e-5) {                     // spin inertia (frame-rate independent)
    const f = Math.min(raw, 0.1) * 60;
    laptop.rotation.y += yawVel * f;
    yawVel *= Math.pow(0.92, f);
  }
  laptop.updateMatrixWorld(true);
  // lines draw from both sides, so the screen's outlines are hidden when it faces away from the camera
  const facing = screenNormalW.set(0, 0, 1).applyQuaternion(screenPlane.getWorldQuaternion(screenQuatW))
    .dot(activeCam.position.clone().sub(screenPlane.getWorldPosition(screenPosW))) > 0;
  seams.visible = facing && screenBuilt && !solved;
  keepPiecesInView(Math.min(raw, 1 / 20));
  if (!solved) {                                              // the gaps pulse gently
    const p = reduceMotion ? 0.7 : 0.5 + 0.5 * Math.sin(now * 2.6);
    holeFill.color.setRGB(0.012 + 0.012 * p, 0.04 + 0.06 * p, 0.17 + 0.25 * p);
    holeRim.color.setRGB(0.1 + 0.15 * p, 0.28 + 0.25 * p, 1);
  }
  if (mode === 'detail') {                                    // the desk is out of sight: only the page's figure is drawn
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(darkScene, bgCam);
    detail.update(Math.min(0.1, raw));
    detail.render();
    return;
  }
  os.update(Math.min(0.1, raw));
  if (!reduceMotion) cloud.update(Math.min(0.1, raw));

  renderer.shadowMap.needsUpdate = tweens.length > 0 || !!drag || !!spin || Math.abs(yawVel) > 1e-5 || firstFrames-- > 0;
  renderer.clear();
  renderer.render(bgScene, bgCam);
  renderer.clearDepth();
  renderer.render(scene3d, activeCam);
  if (dark.material.opacity > 0) {
    renderer.render(darkScene, bgCam);
    detail.update(Math.min(0.1, raw));
    detail.render();
  }
});
