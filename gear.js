import * as THREE from 'three';
import { curve, grid, canvasTexture, merge } from './kit.js';
import { createCan } from './can.js';
import { buildKeyboard, underKeyboard, SIZE } from './keyboard.js';
import { createLander } from './lander.js';
import { contact, deskStudio, filmic } from './shine.js';

/* What lands on the desk around the laptop (the can is in can.js): a SteelSeries QcK XL (900 × 300 mm of black cloth), a Logitech G703
   and (in keyboard.js) an AULA F75, and (in lander.js) a little Roadrunner
   that flies in to the back left.
   They're drawn from scratch after the makers' photos: the mouse's outline, height and seams were measured off its top and side views. */

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const noFade = m => { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; return m; };

/* ================================================================== the mouse, in millimetres
   x to its right, y up, z from the front of its buttons (0) to its heel (124). */
const LEN = 124;
const flip = list => list.map(([z, v]) => [-z, v]);                          // curve() wants z going down
const along = list => { const f = curve(flip(list)); return z => f(-z); };
const leftEdge = along([[0, -5.8], [1, -9.4], [3, -15.7], [6, -23.4], [12, -31], [18, -33], [30, -32.3], [42, -31.9], [54, -31.2], [61, -30.8], [72, -32.3], [84, -34.7], [90, -35.1], [96, -34.7], [102, -33], [108, -30.3], [114, -26], [120, -18.6], [122, -14.4], [123, -11.2], [124, -3.3]]);
const rightEdge = along([[0, 5.7], [1, 9.4], [3, 13.9], [6, 20.6], [12, 28.1], [18, 31], [24, 32.1], [36, 32.1], [54, 31], [66, 30.6], [78, 30.2], [84, 29.8], [90, 29.2], [96, 28.1], [102, 26.4], [108, 23.8], [114, 19.5], [120, 12.1], [122, 7.9], [123, 4.8], [124, -3.3]]);
const crown = along([[0, 17.8], [6, 21.4], [12, 25], [18, 28.2], [24, 31], [30, 33.6], [36, 36.1], [42, 38.6], [48, 40.6], [54, 41.9], [60, 42.6], [66, 42.8], [72, 42.5], [78, 41.8], [84, 40.8], [90, 39.2], [96, 36.8], [102, 33.8], [108, 29.8], [114, 24.3], [120, 16.6], [124, 9.5]]);
const rim = along([[0, 16.8], [10, 15.5], [30, 14], [70, 12], [100, 9.5], [124, 8.8]]);          // the height at which it's widest
const boxy = along([[0, 8], [25, 5.5], [50, 3.6], [80, 2.8], [124, 2.2]]);                        // how flat it is across
const bow = z => 0.5 + 0.05 * smoothstep(z, 60, 110);

/** How high the shell is at (x, z). */
function shellY(x, z) {
  const l = leftEdge(z), r = rightEdge(z), u = clamp(Math.abs((x - (l + r) / 2) / Math.max((r - l) / 2, 0.01)), 0, 1);
  return rim(z) + (crown(z) - rim(z)) * Math.pow(1 - Math.pow(u, boxy(z)), bow(z));
}
/** Where its left side is at height y. */
function leftSide(y, z) {
  const l = leftEdge(z), r = rightEdge(z), k = clamp((y - rim(z)) / (crown(z) - rim(z)), 0, 1);
  return (l + r) / 2 - (r - l) / 2 * Math.pow(1 - Math.pow(k, 1 / bow(z)), 1 / boxy(z));
}

// what's drawn on the shell, seen from above
const PX = 10, X0 = -38, Z0 = -2, W = 76, D = 128;
const seams = [
  [[-30.6, 9], [-30.3, 11.7], [-29.8, 30.5], [-26.6, 55.7], [-24.5, 71], [-23, 82], [-23, 87], [-25, 92], [-33, 108]],
  [[28.9, 9], [28.7, 13], [29.6, 23.6], [25, 55.7], [21.6, 68.2], [17.6, 82], [17.3, 87], [18.6, 92], [26, 112]],
];
const splits = [[[-26.6, 55.7], [-5.6, 46.3]], [[5.9, 46.3], [25, 55.7]]];
function paint(g, w, h, base, grip, seam, slot, soft) {
  if (soft) g.filter = `blur(${soft}px)`;
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  g.setTransform(PX, 0, 0, PX, -X0 * PX, -Z0 * PX);
  g.lineJoin = g.lineCap = 'round';
  const line = p => { g.beginPath(); g.moveTo(...p[0]); for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); g.lineTo(...p[p.length - 1]); };
  seams.forEach((p, i) => { const out = i ? 60 : -60; line(p); g.lineTo(out, p[p.length - 1][1]); g.lineTo(out, p[0][1]); g.closePath(); g.fillStyle = grip; g.fill(); });
  g.strokeStyle = seam;
  for (const p of seams) { line(p); g.lineWidth = 0.55; g.stroke(); }
  for (const p of splits) { line(p); g.lineWidth = 0.4; g.stroke(); }
  g.fillStyle = slot; g.beginPath(); g.roundRect(-5.8, -4, 11.6, 59.6, [0, 0, 5.8, 5.8]); g.fill();
}
const shellMap = (colours, color) => canvasTexture(W * PX, D * PX, (g, w, h) => paint(g, w, h, ...colours), color);

function shell() {
  // rings round the crown, out to where it's widest, then down and in to the base
  const top = 46, wall = 14, around = 168, mid = [0, 62];
  const edge = a => {                                                         // the outline in the direction a, by bisection
    const dx = -Math.sin(a), dz = -Math.cos(a);
    let lo = 0, hi = 80;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, z = mid[1] + dz * m, x = mid[0] + dx * m; if (z > 0 && z < LEN && x > leftEdge(z) && x < rightEdge(z)) lo = m; else hi = m; }
    return [mid[0] + dx * lo, mid[1] + dz * lo];
  };
  const outline = Array.from({ length: around + 1 }, (_, i) => edge((i % around) / around * Math.PI * 2));
  const g = grid(around, top + wall, (u, v) => {
    const [ex, ez] = outline[Math.round(u * around)], k = Math.round(v * (top + wall));
    if (k <= top) {
      const q = Math.sin(k / top * Math.PI / 2), x = mid[0] + (ex - mid[0]) * q, z = mid[1] + (ez - mid[1]) * q;
      return [x, k === top ? rim(ez) : shellY(x, z), z];
    }
    const t = (k - top) / wall, dz = (ez - mid[1]) / 62, inset = 1 - (dz < 0 ? 0.17 * dz * dz * dz * dz : 0.11 * dz * dz) * Math.pow(t, 1.3) - 0.09 * (1 - dz * dz) * t * t;
    return [mid[0] + (ex - mid[0]) * inset, rim(ez) * (1 - t), mid[1] + (ez - mid[1]) * inset];
  });
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - X0) / W, 1 - (p.getZ(i) - Z0) / D);
  // the first and last column are the same points, so give them the same normal
  const n = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j <= top + wall; j++) { const i = j * (around + 1), o = i + around; a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, o)).normalize(); n.setXYZ(i, a.x, a.y, a.z); n.setXYZ(o, a.x, a.y, a.z); }
  for (let i = 0; i <= around; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

/** Something lying on the shell, `up` proud of it and sinking into it round its edge. */
const onTop = (x0, x1, z0, z1, up, round = 0) => grid(16, 24, (u, v) => {
  const z = lerp(z0, z1, v), tail = round ? Math.sqrt(Math.max(0, 1 - Math.pow(clamp((z - (z1 - round)) / round, 0, 1), 2))) : 1;
  const x = (x0 + x1) / 2 + (x1 - x0) / 2 * (u * 2 - 1) * Math.max(tail, 0.02), e = Math.min(u, 1 - u, v, 1 - v);
  return [x, shellY(0, z) - 0.25 * Math.pow((u * 2 - 1), 2) + up * smoothstep(e, 0, 0.16) - 0.3 * (e === 0), z];
});
const flat = (at, nu = 24, nv = 4) => grid(nu, nv, (u, v) => { const [x, z] = at(u, v); return [x, shellY(x, z) + 0.16, z]; });

/** One of the two thumb buttons, between an upper and a lower edge (heights along z). */
function thumb(z0, z1, upper, lower, lean, proud, grow = 0) {
  return grid(30, 12, (u, v) => {
    const y0 = lerp(z0, z1, u), hi = upper(y0) + grow, lo = lower(y0) - grow, y = lerp(hi, lo, v), z = y0 + lean * (v - 0.5);
    const e = Math.min(Math.min(u, 1 - u) * (z1 - z0), Math.min(v, 1 - v) * Math.max(hi - lo, 0.1));
    return [leftSide(y, z) - proud * smoothstep(e, 0, 1.3) + 0.3 * (e < 0.01), y, z];
  });
}

/** The light from the logo and the wheel, spilling onto the shell around them. */
const spill = () => canvasTexture(W * PX / 2, D * PX / 2, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.setTransform(PX / 2, 0, 0, PX / 2, -X0 * PX / 2, -Z0 * PX / 2);
  g.globalCompositeOperation = 'lighter';
  for (const [blur, color] of [[26, '#0b3550'], [8, '#1a6a94']]) {
    g.filter = `blur(${blur}px)`;
    g.strokeStyle = g.fillStyle = color; g.lineWidth = 3.4;
    g.beginPath(); g.arc(-1.9, 88, 5.8, Math.PI / 2, Math.PI * 1.5); g.stroke();
    g.fillRect(-1.9, 86.5, 7.1, 3.5); g.fillRect(1.7, 90, 3.5, 3.6); g.fillRect(-0.6, 14, 1.2, 25);
  }
}, true);

export function buildMouse(envMap) {
  const satin = new THREE.MeshPhysicalMaterial({
    map: shellMap(['#0d0e10', '#0b0c0d', '#010101', '#030304'], true), roughnessMap: shellMap(['#005600', '#008000', '#00ff00', '#009000']),
    bumpMap: shellMap(['#fff', '#fff', '#000', '#888', 2.5]), bumpScale: 1.1, roughness: 1, envMap, envMapIntensity: 0.85,
    sheen: 0.1, sheenRoughness: 0.5, sheenColor: 0x8fa0b8, emissive: 0xffffff, emissiveMap: spill(), emissiveIntensity: 0.9,
  });
  const gloss = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMap, envMapIntensity: 1.1, side: THREE.DoubleSide });
  const matt = new THREE.MeshStandardMaterial({ color: 0x0f1011, roughness: 0.42, envMap, envMapIntensity: 1, side: THREE.DoubleSide });
  const black = new THREE.MeshStandardMaterial({ color: 0x010101, roughness: 1, envMapIntensity: 0.2, side: THREE.DoubleSide });
  const light = new THREE.MeshBasicMaterial({ color: 0x57c4f7, side: THREE.DoubleSide });

  const upper = along([[32, 25], [36, 28.6], [42, 30.6], [52, 32.7], [62, 33.4], [74, 32.6], [85, 30.6]]);
  const lower = along([[32, 24], [36, 20.2], [40, 19.7], [50, 21.6], [62, 22.7], [72, 22.5], [79, 22.6], [85, 28.4]]);
  const wheelAt = [0, 25.2, 26.5], ribs = 64;
  const tyre = grid(ribs * 4, 8, (u, v) => {
    const a = u * Math.PI * 2, s = v * 2 - 1, r = 11.5 - 0.9 * Math.pow(Math.abs(s), 3) - 0.35 * (Math.round(u * ribs * 4) % 4 > 1) * (Math.abs(s) > 0.2);
    return [s * 3.3, r * Math.cos(a), r * Math.sin(a)];
  }).translate(...wheelAt);
  const glow = grid(96, 1, (u, v) => [(v - 0.5) * 1.15, 11.62 * Math.cos(u * 6.2832), 11.62 * Math.sin(u * 6.2832)]).translate(...wheelAt);
  const ring = flat((u, v) => { const a = Math.PI / 2 * (1 + 2 * u), r = lerp(4.1, 7.5, v); return [-1.9 + r * Math.cos(a), 88 - r * Math.sin(a)]; }, 32);
  const box = (x0, x1, z0, z1) => flat((u, v) => [lerp(x0, x1, u), lerp(z0, z1, v)], 6, 4);

  for (const m of [satin, gloss, matt]) filmic(m);
  const inner = new THREE.Group();
  inner.add(
    merge([shell()], satin),
    merge([onTop(-5, 5, 1.4, 14.3, 0.45), onTop(-5.1, 5.1, 37.6, 54.8, 0.4, 5)], matt),
    merge([onTop(-2.7, 2.7, 43, 52.4, 1.1, 2.6), thumb(32.8, 57.3, upper, lower, 4, 1.1), thumb(59.6, 84.6, upper, lower, 4, 1.1)], gloss),
    merge([thumb(31.6, 85.6, upper, lower, 4, 0.22, 0.7)], black),
    merge([tyre], new THREE.MeshStandardMaterial({ color: 0x101112, roughness: 0.62, envMap, envMapIntensity: 1, side: THREE.DoubleSide })),
    merge([glow, ring, box(-1.9, 5.2, 86.5, 90), box(1.7, 5.2, 90, 93.6)], light),
  );
  inner.children.forEach(noFade);
  inner.position.set(0, 0, -LEN / 2 / 1000);
  inner.scale.setScalar(0.001);
  return new THREE.Group().add(inner);
}

/* ================================================================== the pad */
export const PAD = { w: 0.9, d: 0.3, t: 0.003, r: 0.014 };

function cloth(g, w, h) {
  g.fillStyle = '#111214'; g.fillRect(0, 0, w, h);
  const d = g.getImageData(0, 0, w, h);                                        // the weave
  for (let i = 0; i < d.data.length; i += 4) { const x = i / 4 % w, y = Math.floor(i / 4 / w), n = ((x + y) % 2 ? 2 : -2) + (Math.random() - 0.5) * 7; for (let k = 0; k < 3; k++) d.data[i + k] += n; }
  g.putImageData(d, 0, 0);
  // SteelSeries' mark, in the corner nearest the right hand
  const s = h / 0.3, disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x * 1e-3, y * 1e-3, r * 1e-3, 0, 7); g.fill(); };
  const white = '#f2f3f4', dark = '#111214';
  g.setTransform(s, 0, 0, s, w - 0.031 * s, h - 0.031 * s);
  for (const a of [Math.PI, -Math.PI / 2]) { g.strokeStyle = white; g.lineCap = 'round'; g.lineWidth = 0.005; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 0.0155, Math.sin(a) * 0.0155); g.stroke(); }
  disc(0, 0, 13, white); disc(0, 0, 7.8, dark); disc(0, 0, 5.2, white); disc(0, 0, 1.5, dark); disc(-12.3, -12.3, 2.7, white);
}

export function buildPad() {
  const { w, d, t, r } = PAD, NX = 72, NZ = 14;
  // columns are closer together at the ends, where the corners are round
  const X = Array.from({ length: NX + 1 }, (_, i) => { const u = i / NX * 2 - 1, k = Math.abs(u); return Math.sign(u) * (k < 0.8 ? k / 0.8 * (w / 2 - r) : w / 2 - r + r * Math.sin((k - 0.8) / 0.2 * Math.PI / 2)); });
  const half = x => { const k = Math.max(0, Math.abs(x) - (w / 2 - r)); return d / 2 - r + Math.sqrt(Math.max(0, r * r - k * k)); };
  const top = grid(NX, NZ, (u, v) => { const x = X[Math.round(u * NX)]; return [x, t, (v * 2 - 1) * half(x)]; });
  const p = top.attributes.position, uv = top.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, 0.5 - p.getZ(i) / d);
  const rimPts = [];
  for (let i = 0; i <= NX; i++) rimPts.push([X[i], half(X[i])]);
  for (let i = NX; i >= 0; i--) rimPts.push([X[i], -half(X[i])]);
  rimPts.push(rimPts[0]);
  const side = grid(rimPts.length - 1, 1, (u, v) => { const [x, z] = rimPts[Math.round(u * (rimPts.length - 1))]; return [x, t * (1 - v), z]; });

  const map = canvasTexture(2700, 900, cloth, true);
  const faces = [[top, new THREE.MeshPhysicalMaterial({ map, roughness: 0.95, specularIntensity: 0.68, envMapIntensity: 0.8, side: THREE.DoubleSide })],
                 [side, new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 1, envMapIntensity: 0.9, side: THREE.DoubleSide })]];
  const pad = new THREE.Group();
  for (const [g, m] of faces) { g.userData.flat = g.attributes.position.array.slice(); pad.add(noFade(new THREE.Mesh(g, m))); }
  /** Bends it: `lift(x, z)` is how far above the desk each point is. */
  pad.bend = lift => {
    for (const [g] of faces) {
      const at = g.attributes.position, f = g.userData.flat;
      for (let i = 0; i < at.count; i++) at.setY(i, f[i * 3 + 1] + lift(f[i * 3], f[i * 3 + 2]));
      at.needsUpdate = true; g.computeVertexNormals();
    }
  };
  return pad;
}

/* ================================================================== falling onto the desk */
const G = 9.81;

/** The pad, the mouse, the keyboard and the can where they end up. fall(t) puts them where they are t seconds after being let go. */
export function createGear(renderer, deskY) {
  const env = deskStudio(renderer), pad = buildPad(), mouse = buildMouse(env), can = createCan(env, deskY, { x: 0.302, z: -0.262, roll: 0.5 }), keys = buildKeyboard(env), group = new THREE.Group().add(pad, mouse, can, keys);
  const PERCH = { wide: { x: -0.435, z: -0.27, yaw: 0.5 }, tall: { x: -0.345, z: -0.31, yaw: 0.45 } };
  const lander = createLander(env, deskY, PERCH.wide);
  group.add(lander.group);
  pad.position.set(-0.075, deskY, 0.02);
  const rest = { x: 0.292, z: -0.018, yaw: -0.1 }, top = deskY + PAD.t;

  // the pad comes down left end first, and the rest of it slaps flat after it, on a cushion of air
  const PAD_LANDS = 0.5, PAD_FLAT = 0.62;
  const lift = t => (x, z) => {
    const u = x / PAD.w + 0.5, v = z / PAD.d;
    const lands = PAD_LANDS + 0.15 * u + 0.02 * v;                               // when this point gets there
    const left = Math.max(0, lands - t), drop = 0.5 * G * 0.55 * (left * left + left * 0.35);
    const after = t - lands, flutter = after > 0 && after < 0.3 ? 0.011 * u * u * Math.pow(Math.sin(after / 0.3 * Math.PI), 2) : 0;
    return drop + flutter + 0.012 * Math.sin(u * 7 + t * 9) ** 2 * Math.min(1, left * 5);
  };

  // the mouse: a drop, then two smaller and smaller hops, rocking from one edge to another until it's flat
  const MOUSE_AT = 1.75, hops = [0.34, 0.16, 0.075], tilt = [[0.42, -0.5], [-0.13, 0.17], [0.05, -0.05], [0, 0]], FIRST = 0.36;
  const corners = [];
  for (const z of [2, 62, 114]) for (const x of [-27, 27]) corners.push(new THREE.Vector3(x / 1000, z === 2 ? 0.014 : 0, (z - LEN / 2) / 1000));
  for (const x of [-32, 30]) corners.push(new THREE.Vector3(x / 1000, 0.012, 0.028));
  const v = new THREE.Vector3(), m = new THREE.Matrix4();
  mouse.rotation.order = 'YXZ';
  function mouseAt(t) {
    let hop = 0, k = 0, up = 0, rolled = 1;
    if (t < FIRST) { k = Math.max(0, t) / FIRST; up = 0.5 * G * (FIRST * FIRST - Math.max(0, t) ** 2); }
    else {
      t -= FIRST;
      for (hop = 1; hop <= hops.length && t > hops[hop - 1]; hop++) t -= hops[hop - 1];
      if (hop > hops.length) { hop = hops.length; k = 1; } else { k = t / hops[hop - 1]; up = 0.5 * G * t * (hops[hop - 1] - t) * 0.8; }
    }
    const a = hop ? tilt[hop - 1] : [0.75, -0.9], b = hop ? tilt[hop] : tilt[0];
    const total = hops.reduce((s, x) => s + x, 0), done = hop ? (hops.slice(0, hop - 1).reduce((s, x) => s + x, 0) + k * hops[hop - 1]) / total : 0;
    rolled = 1 - (hop ? 0.25 + 0.75 * (1 - (1 - done) ** 2) : 0.25 * k);         // how far it still has to travel
    mouse.rotation.set(lerp(a[0], b[0], k), rest.yaw + 0.55 * rolled, lerp(a[1], b[1], k));
    m.makeRotationFromEuler(mouse.rotation);
    let low = Infinity;
    for (const c of corners) low = Math.min(low, v.copy(c).applyMatrix4(m).y);
    mouse.position.set(rest.x + 0.045 * rolled, top - low + up, rest.z - 0.02 * rolled);
  }

  // the keyboard: over on the left, set down askew. It lands on its front edge, claps flat and gives one small hop.
  const KEYS_AT = 0.85, KEYS_FALL = 0.34, KEYS_HOP = 0.17, WIDE = { x: -0.408, z: 0.012, yaw: -0.43 }, TALL = { x: -0.312, z: 0, yaw: -1.27 };
  let KEYS = WIDE, keysT = 99;                                                // tall screens have less room beside the laptop
  keys.rotation.order = 'YXZ';
  function keysAt(t) {
    keysT = t;
    const k = clamp(t / KEYS_FALL, 0, 1), h = clamp((t - KEYS_FALL) / KEYS_HOP, 0, 1), left = 1 - k;
    const up = 0.5 * G * KEYS_FALL * KEYS_FALL * (1 - k * k) + 0.007 * Math.sin(h * Math.PI);
    const tip = t < KEYS_FALL ? 0.22 * (1 - k * k * k) + 0.07 * k : 0.07 * Math.pow(1 - Math.min(1, h * 2.5), 2);
    keys.visible = t > 0;
    keys.rotation.set(tip, KEYS.yaw - 0.3 * left * left, -0.06 * left);
    keys.position.set(KEYS.x - 0.03 * left * left, top + up + Math.abs(Math.sin(tip)) * 0.07, KEYS.z);
  }

  const END = MOUSE_AT + FIRST + hops.reduce((s, x) => s + x, 0);
  // where they touch what's under them
  const underMouse = contact(0.1, 0.165, 0.85), underCan = contact(0.06, 0.175, 0.9);
  const underKeys = underKeyboard();
  group.add(underMouse, underCan, underKeys);
  underKeys.position.y = top + 0.0003;
  underMouse.position.y = top + 0.0004; underCan.position.y = deskY + 0.0006;
  function touch() {
    const up = mouse.position.y - top;
    underMouse.position.x = mouse.position.x; underMouse.position.z = mouse.position.z; underMouse.rotation.y = mouse.rotation.y;
    underMouse.material.opacity = 0.85 * Math.max(0, 1 - up / 0.03); underMouse.visible = mouse.visible;
    underCan.position.x = can.position.x; underCan.position.z = can.position.z; underCan.rotation.y = can.rotation.y;
    underCan.visible = can.visible;
    underKeys.position.x = keys.position.x; underKeys.position.z = keys.position.z; underKeys.rotation.y = keys.rotation.y;
    underKeys.material.opacity = 0.8 * Math.max(0, 1 - (keys.position.y - top) / 0.05); underKeys.visible = keys.visible;
  }

  const CAN_AT = 1.15;
  let flat = false, landed = false, now = 99;
  function fall(t) {
    now = t;
    pad.visible = t > 0;
    if (t < PAD_LANDS + PAD_FLAT) { pad.bend(lift(t)); flat = false; } else if (!flat) { pad.bend(() => 0); flat = true; }
    if (!landed) { mouse.visible = t > MOUSE_AT; mouseAt(t - MOUSE_AT); }
    landed = t >= END;                                                         // from here on it's only moved by hand
    can.roll(t - CAN_AT);
    keysAt(t - KEYS_AT);
    lander.fly(t);
    touch();
  }

  /* ---------- moving the mouse by hand ---------- */
  // It stays on the pad, and far enough to the right for the laptop to turn past it.
  const ROOM = { x0: 0.26, x1: 0.337, z0: -0.064, z1: 0.104 }, goal = new THREE.Vector2(rest.x, rest.z);
  const box = new THREE.Box3(new THREE.Vector3(-0.04, 0, -0.066), new THREE.Vector3(0.037, 0.05, 0.066)), ray = new THREE.Ray(), hit = new THREE.Vector3();

  fall(99);
  return {
    group, top, fall, END, ALL_END: Math.max(CAN_AT + can.END, lander.END),
    layout(tall) { KEYS = tall ? TALL : WIDE; keysAt(keysT); lander.place(tall ? PERCH.tall : PERCH.wide, now); touch(); },
    /** What can be chosen here (see pick.js). */
    things: {
      keyboard: { body: keys, boxes: [[keys, new THREE.Box3(new THREE.Vector3(-SIZE.w / 2, 0, -SIZE.d / 2), new THREE.Vector3(SIZE.w / 2, 0.028, SIZE.d / 2))]] },
      roadrunner: { body: lander.body, boxes: lander.boxes.map(b => [lander.body, b]) },
    },
    get keysAt() { return { x: KEYS.x, y: top, z: KEYS.z, yaw: KEYS.yaw }; },
    /** Where a ray meets the mouse, if it does. */
    mouseHit(r) {
      mouse.updateWorldMatrix(true, false);
      return ray.copy(r).applyMatrix4(m.copy(mouse.matrixWorld).invert()).intersectBox(box, hit) && hit.applyMatrix4(mouse.matrixWorld);
    },
    get mouseAt() { return mouse.position; },
    moveMouse(x, z) { goal.set(clamp(x, ROOM.x0, ROOM.x1), clamp(z, ROOM.z0, ROOM.z1)); },
    /** Slides it along; true while it's moving. */
    slide(dt) {
      if (!landed) return false;
      const dx = goal.x - mouse.position.x, dz = goal.y - mouse.position.z, k = 1 - Math.exp(-dt * 30);
      const yaw = rest.yaw - clamp(dx * 9, -0.16, 0.16), turn = (yaw - mouse.rotation.y) * (1 - Math.exp(-dt * 14));   // a hand turns it a little as it goes sideways
      if (Math.abs(dx) + Math.abs(dz) < 1e-5 && Math.abs(turn) < 1e-5) return false;
      mouse.position.x += dx * k; mouse.position.z += dz * k; mouse.rotation.y += turn;
      touch();
      return true;
    },
  };
}
