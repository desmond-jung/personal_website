import * as THREE from 'three';
import { curve, canvasTexture, merge } from './kit.js';
import { drawWordmark, WIDE } from './wordmark.js';

/* The racing car on the Oracle page: an original model built here in code, after photos of the Red Bull RB18 to RB21.
   Model space, in metres: nose towards +z, its left side towards +x, the ground at y = 0, midway between the axles. */

const { lerp, smoothstep, clamp } = THREE.MathUtils, V = (x, y, z) => new THREE.Vector3(x, y, z);
const NAVY = '#0e163c', RED = '#e3122d', YELLOW = '#f7b011', WHITE = '#eef0f3';
export const AXLE = 1.8, WHEEL_R = 0.36;

/* ---------- shapes ---------- */
function grid(nu, nv, at, uvAt) {
  const pos = [], uv = [], idx = [], w = nv + 1;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = at(i / nu, j / nv); pos.push(...p); uv.push(...(uvAt ? uvAt(p, i / nu, j / nv) : [0, 0])); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Turns a surface to face `way`, judged by its middle (`way` can depend on where that is). */
function facing(g, way) {
  const p = g.attributes.position, i = g.index.array, v = k => V(0, 0, 0).fromBufferAttribute(p, i[k]);
  let sum = 0;
  for (let t = 0; t < 9; t++) { const k = Math.floor((t + 0.5) / 9 * i.length / 3) * 3, a = v(k), n = v(k + 1).sub(a).cross(v(k + 2).sub(a)).normalize(); sum += Math.sign(n.dot(way(a))); }
  if (sum < 0) { for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; g.computeVertexNormals(); }
  return g;
}
/** A body stretched along z. Each section is a rounded box, `n` from 2 (an ellipse) up (squarer); `up` and `down` narrow its
    top and bottom. All are functions of z. The seam is underneath. */
function loft({ from, to, nz = 120, nt = 112, cx = () => 0, wide, top, low, n = () => 2.6, up = () => 1, down = () => 1, uv, ease = 1 }) {
  return facing(grid(nz, nt, (s, t) => {
    const z = lerp(from, to, Math.pow(s, ease)), a = Math.PI + t * Math.PI * 2, S = Math.sin(a), C = Math.cos(a), e = 2 / n(z);
    const X = Math.sign(S) * Math.abs(S) ** e, Y = Math.sign(C) * Math.abs(C) ** e, h = (top(z) - low(z)) / 2;
    const k = Y > 0 ? lerp(1, up(z), Y ** 1.4) : lerp(1, down(z), (-Y) ** 1.4);
    return [cx(z) + wide(z) * k * X, low(z) + h + h * Y, z];
  }, uv), p => V(p.x - cx(p.z), p.y - (top(p.z) + low(p.z)) / 2, 0));
}
/** A thin curved panel: `at(u, v)` is its middle, `thick(u, v)` how thick it is. */
function sheet(at, nu, nv, thick = () => 0.01, uv) {
  const P = (u, v) => V(...at(u, v)), e = 1e-3;
  const N = (u, v) => P(Math.min(1, u + e), v).sub(P(Math.max(0, u - e), v)).cross(P(u, Math.min(1, v + e)).sub(P(u, Math.max(0, v - e)))).normalize();
  const side = k => (u, v) => P(u, v).addScaledVector(N(u, v), k * thick(u, v) / 2).toArray();
  const a = side(1), b = side(-1), mid = P(0.5, 0.5), n = N(0.5, 0.5);
  const edge = (f, k) => { const at = P(...f(0.5)); return facing(grid(k, 1, (u, v) => (v ? b : a)(...f(u)), uv), () => at.clone().sub(mid)); };
  const skin = k => { const g = grid(nu, nv, side(k), uv); return facing(g, () => n.clone().multiplyScalar(k)); };
  return [skin(1), skin(-1), edge(u => [u, 0], nu), edge(u => [u, 1], nu), edge(v => [0, v], nv), edge(v => [1, v], nv)];
}
const tube = (pts, r, seg = 60, around = 14) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), seg, r, around);
/** A suspension arm: a flattened tube between two points. */
function arm(a, b, chord = 0.055, t = 0.02) {
  const A = V(...a), B = V(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(1, 1, d.length(), 20).scale(t / 2, 1, chord / 2);
  const y = d.clone().normalize(), x = y.clone().cross(V(0, 0, 1)).normalize(), z = x.clone().cross(y);
  return g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z)).translate(...A.add(B).multiplyScalar(0.5).toArray());
}
const mirrored = g => {                                        // the same part on the other side
  const m = g.clone().applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
  if (m.index) { const i = m.index.array; for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; return m; }
  const flat = m.attributes;
  for (const k in flat) { const { array: A, itemSize: n } = flat[k]; for (let t = 0; t < A.length; t += n * 3) for (let j = 0; j < n; j++) [A[t + j], A[t + n + j]] = [A[t + n + j], A[t + j]]; }
  return m;
};

/* ---------- paint ---------- */
// The bull, front to the left, about 860 wide and 310 tall; then the lines drawn inside it.
const BULL = [[268, 240], [320, 215], [345, 180], [358, 130], [380, 80], [410, 45], [440, 32], [560, 38], [680, 55], [800, 80], [880, 100], [900, 130], [930, 165], [975, 165], [1005, 205], [1030, 215], [1045, 190], [1085, 210], [1110, 225], [1120, 260], [1090, 280], [1040, 285], [1000, 268], [950, 262], [900, 275], [850, 270], [810, 245], [788, 214], [720, 225], [640, 235], [612, 245], [680, 255], [690, 285], [665, 315], [630, 325], [642, 300], [655, 282], [622, 280], [594, 298], [606, 330], [575, 330], [530, 315], [512, 290], [516, 260], [530, 235], [520, 215], [495, 208], [470, 205], [482, 240], [470, 285], [440, 290], [410, 270], [370, 255], [345, 235], [318, 245], [285, 262], [306, 238]];
const INSIDE = [[[510, 62], [517, 80], [513, 100]], [[506, 150], [512, 180], [528, 206], [530, 235]], [[790, 150], [802, 190], [850, 214], [940, 212]], [[398, 166], [410, 138], [432, 128]]];
function bull(g, s) {
  g.save(); g.scale(s, s); g.lineJoin = 'round'; g.lineCap = 'round';
  const smooth = (p, shut) => {
    g.beginPath(); const n = p.length, mid = i => [(p[i % n][0] + p[(i + 1) % n][0]) / 2, (p[i % n][1] + p[(i + 1) % n][1]) / 2];
    if (shut) { g.moveTo(...mid(0)); for (let i = 1; i <= n; i++) g.quadraticCurveTo(...p[i % n], ...mid(i)); g.closePath(); } else { g.moveTo(...p[0]); for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(...p[i], ...mid(i)); g.lineTo(...p[n - 1]); }
  };
  smooth(BULL, true); g.strokeStyle = YELLOW; g.lineWidth = 22; g.stroke(); g.fillStyle = RED; g.fill();
  g.lineWidth = 8; for (const l of INSIDE) { smooth(l); g.stroke(); }
  g.restore();
}
const title = (g, text, h, color, squeeze = 1) => { g.save(); g.scale(squeeze, 1); g.font = `800 ${h}px "Prompt", "Inter Tight", sans-serif`; g.fillStyle = color; g.fillText(text, 0, 0); g.restore(); };
const rivets = (g, x0, y0, x1, y1, n, r = 3.2) => {
  for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * i / (n - 1), y = y0 + (y1 - y0) * i / (n - 1);
    g.fillStyle = 'rgba(0,0,0,0.7)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = 'rgba(205,214,240,0.5)'; g.beginPath(); g.arc(x - r * 0.25, y - r * 0.3, r * 0.4, 0, 7); g.fill();
  }
};
const hazard = (g, x, y, s) => {                                // the little "mind the electrics" triangle
  g.fillStyle = YELLOW; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y + s * 0.75); g.lineTo(x - s, y + s * 0.75); g.fill();
  g.fillStyle = '#0a0a0a'; g.beginPath(); g.moveTo(x + s * 0.1, y - s * 0.45); g.lineTo(x - s * 0.25, y + s * 0.2); g.lineTo(x, y + s * 0.15); g.lineTo(x - s * 0.1, y + s * 0.6); g.lineTo(x + s * 0.3, y); g.lineTo(x + s * 0.02, y + s * 0.05); g.fill();
};
const seam = (g, pts) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = 3; g.stroke(); g.save(); g.translate(0, 2.5); g.strokeStyle = 'rgba(120,135,185,0.22)'; g.lineWidth = 2; g.stroke(); g.restore(); };

// the side of the car, seen from its left: z runs right to left, so things read the right way round
const SIDE = { z0: 0.85, z1: -2.4, y: 1.06, K: 940 };
const sideUV = ([, y, z]) => [(SIDE.z0 - z) / (SIDE.z0 - SIDE.z1), y / SIDE.y];
const sideMap = draw => canvasTexture(Math.round((SIDE.z0 - SIDE.z1) * SIDE.K), Math.round(SIDE.y * SIDE.K), (g, W, H) => {
  g.fillStyle = NAVY; g.fillRect(0, 0, W, H);
  draw(g, z => (SIDE.z0 - z) * SIDE.K, y => (SIDE.y - y) * SIDE.K, SIDE.K);
}, true);
// the nose, unrolled: across it is how far round from the top, down it is z, as you'd read it standing in front of the car
const NOSE = { d: 0.7, z0: 0.2, z1: 2.86, K: 900 };

function maps() {
  const cover = sideMap((g, X, Y, K) => {
    // yellow round the airbox, running into the bull
    g.fillStyle = YELLOW; g.beginPath(); g.moveTo(X(0.2), Y(1.1)); g.lineTo(X(-0.86), Y(1.1)); g.lineTo(X(-0.9), Y(0.78)); g.bezierCurveTo(X(-0.85), Y(0.71), X(-0.7), Y(0.7), X(-0.5), Y(0.72)); g.lineTo(X(0.2), Y(0.74)); g.fill();
    g.fillStyle = RED; g.beginPath(); g.moveTo(X(-0.72), Y(1.1)); g.lineTo(X(-1.9), Y(1.1)); g.lineTo(X(-1.55), Y(0.86)); g.lineTo(X(-0.68), Y(0.9)); g.fill();
    g.save(); g.translate(X(-0.36), Y(0.965)); bull(g, 0.00098 * K); g.restore();
    g.save(); g.translate(X(-1.78), Y(0.77)); g.transform(1, 0, -0.2, 1, 0, 0); title(g, '1', 0.12 * K, RED); g.restore();
    seam(g, [[X(-0.4), Y(0.71)], [X(-1.2), Y(0.64)], [X(-2.2), Y(0.5)]]);
    rivets(g, X(-0.42), Y(0.69), X(-1.2), Y(0.62), 12); rivets(g, X(-1.24), Y(0.615), X(-2.18), Y(0.48), 13);
    hazard(g, X(-0.34), Y(0.66), 0.022 * K);
    seam(g, [[X(-1.2), Y(0.64)], [X(-1.24), Y(0.36)]]);
    // cooling louvres
    for (let i = 0; i < 6; i++) { g.save(); g.translate(X(-0.98 - i * 0.055), Y(0.63 - i * 0.008)); g.transform(1, 0, -0.15, 1, 0, 0); g.fillStyle = '#04050a'; g.fillRect(0, 0, 0.032 * K, 0.07 * K); g.restore(); }
  });
  const pod = sideMap((g, X, Y, K) => {
    const h = 0.142;
    g.save(); g.translate(X(0.17), Y(0.53)); drawWordmark(g, h * K, WHITE); g.restore();
    g.save(); g.translate(X(0.17 - WIDE * h - 0.05), Y(0.395)); title(g, 'RedBull', 0.1 * K, RED, 0.86); g.restore();
    g.strokeStyle = RED; g.lineWidth = 0.012 * K; g.beginPath(); g.moveTo(X(0.5), Y(0.585)); g.quadraticCurveTo(X(-0.4), Y(0.6), X(-1.0), Y(0.5)); g.stroke();
    seam(g, [[X(0.3), Y(0.6)], [X(0.24), Y(0.1)]]); seam(g, [[X(-1.42), Y(0.6)], [X(-1.5), Y(0.1)]]);
    g.fillStyle = '#05070f'; g.fillRect(0, Y(0.23), 4000, 1000);                     // bare carbon low down
    rivets(g, X(0.31), Y(0.575), X(0.25), Y(0.25), 8); rivets(g, X(-1.4), Y(0.575), X(-1.48), Y(0.25), 8); rivets(g, X(0.24), Y(0.245), X(-1.4), Y(0.245), 30);
    g.strokeStyle = YELLOW; g.lineWidth = 0.004 * K; g.beginPath(); g.moveTo(X(0.5), Y(0.602)); g.quadraticCurveTo(X(-0.4), Y(0.617), X(-1.0), Y(0.517)); g.stroke();
    hazard(g, X(-1.24), Y(0.3), 0.02 * K);
  });
  const { d: D, z0, z1, K } = NOSE;
  const nose = canvasTexture(Math.round(2 * D * K), Math.round((z1 - z0) * K), (g, W, H) => {
    const X = d => (d + D) * K, Y = z => (z - z0) * K;
    g.fillStyle = NAVY; g.fillRect(0, 0, W, H);
    g.fillStyle = YELLOW; g.beginPath(); g.moveTo(0, H); g.lineTo(0, Y(2.14)); g.lineTo(X(-0.1), Y(2.02)); g.lineTo(X(0), Y(1.95)); g.lineTo(X(0.1), Y(2.02)); g.lineTo(W, Y(2.14)); g.lineTo(W, H); g.fill();
    for (const m of [-1, 1]) {                                   // a bull on each side, facing forwards
      g.save(); g.transform(0, -1, m, 0, X(m * 0.075), Y(2.42)); bull(g, 0.00078 * K); g.restore();
      g.fillStyle = RED; g.beginPath(); g.moveTo(X(m * 0.16), Y(1.42)); g.lineTo(X(m * 0.175), Y(1.42)); g.lineTo(X(m * 0.26), Y(0.72)); g.lineTo(X(m * 0.24), Y(0.72)); g.fill();
    }
    g.save(); g.translate(X(-0.075), Y(1.42)); g.transform(1, 0, -0.18, 1, 0, 0); title(g, '1', 0.26 * K, RED); g.restore();
    const h = 0.05; g.save(); g.translate(X(-WIDE * h / 2), Y(0.97)); drawWordmark(g, h * K, WHITE); g.restore();
    seam(g, [[0, Y(1.5)], [W, Y(1.5)]]); seam(g, [[0, Y(2.34)], [W, Y(2.34)]]); seam(g, [[0, Y(0.62)], [W, Y(0.62)]]);
    for (const z of [0.6, 1.48, 1.52, 2.32]) rivets(g, X(-0.5), Y(z), X(0.5), Y(z), 22);
    g.fillStyle = '#11131c'; g.beginPath(); g.ellipse(X(0), Y(2.66), 0.018 * K, 0.026 * K, 0, 0, 7); g.fill();
  }, true);
  // the front wing from above: the two words run across its elements
  const wing = canvasTexture(2048, 900, (g, W, H) => {
    const S = W / 2, X = x => (x + 1) * S, Y = z => (z - 1.98) * S;
    g.fillStyle = '#0b1026'; g.fillRect(0, 0, W, H);
    for (const [text, x] of [['Red', -0.9], ['Bull', 0.22]]) { g.save(); g.translate(X(x), Y(2.565)); g.transform(1, text === 'Red' ? -0.13 : 0.13, 0, 1, 0, text === 'Red' ? 0.02 * S : -0.1 * S); title(g, text, 0.4 * S, RED, 0.92); g.restore(); }
  }, true);
  const rear = canvasTexture(1400, 400, (g, W, H) => {
    g.fillStyle = '#0a0d1c'; g.fillRect(0, 0, W, H);
    const h = H * 0.42; g.translate((W - WIDE * h) / 2, H * 0.3); drawWordmark(g, h, WHITE);
  }, true);
  const tyre = canvasTexture(1024, 1024, (g, W) => {
    g.fillStyle = '#0d0d0e'; g.fillRect(0, 0, W, W); g.translate(W / 2, W / 2);
    const r = q => q / WHEEL_R * W / 2;
    g.strokeStyle = '#d5172c'; g.lineWidth = r(0.011);
    for (const a of [0.35, 0.35 + Math.PI]) { g.beginPath(); g.arc(0, 0, r(0.296), a, a + 2.35); g.stroke(); }
    g.lineWidth = r(0.004); g.strokeStyle = '#2b2b2d'; for (const q of [0.265, 0.325]) { g.beginPath(); g.arc(0, 0, r(q), 0, 7); g.stroke(); }
    g.font = `800 ${r(0.04)}px "Prompt", sans-serif`; g.textAlign = 'center'; g.fillStyle = '#d5172c';
    for (const a of [Math.PI / 2 - 0.02, -Math.PI / 2 - 0.02]) [...'SOFT·18'].forEach((ch, i) => { g.save(); g.rotate(a - Math.PI / 2 + 0.005 + (i - 3) * 0.105 + Math.PI); g.fillText(ch, 0, -r(0.281)); g.restore(); });
  }, true);
  return { cover, pod, nose, wing, rear, tyre };
}

/* ---------- surface finishes, as GLSL run over the lit colour ---------- */
// lacquered metallic paint: flakes that catch the light, and a bright glaze where it turns away
const FLAKE = `
  { vec3 q = vAt * 380.0; float fine = 1.0 - smoothstep(0.5, 1.6, length(fwidth(q))), s = h3(floor(q));
    float lum = dot(outgoingLight, vec3(0.333)), turn = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
    outgoingLight *= 1.0 + (s - 0.5) * 0.55 * fine;
    outgoingLight += vec3(0.55, 0.68, 1.0) * pow(max(s - 0.9, 0.0) * 10.0, 2.0) * (lum * 1.6 + 0.012) * fine;
    outgoingLight += vec3(0.05, 0.085, 0.19) * pow(turn, 3.0); }`;
// bare carbon: a 2 x 2 twill, each tow catching the light its own way
const TWILL = `
  { vec3 up = abs(normalize((vec4(normal, 0.0) * viewMatrix).xyz));
    vec2 q = (up.y > up.x && up.y > up.z ? vAt.xz : up.x > up.z ? vAt.zy : vAt.xy) / 0.019;
    float fine = 1.0 - smoothstep(0.45, 1.3, length(fwidth(q))), warp = step(2.0, mod(floor(q.x) + floor(q.y), 4.0));
    float tow = sin(3.14159 * fract(warp > 0.5 ? q.y : q.x));
    outgoingLight *= mix(1.0, mix(0.42, 1.75, warp) * (0.5 + 0.75 * tow), fine);
    outgoingLight += vec3(0.007, 0.009, 0.014) * warp * tow * fine; }`;
// a used slick: grain, and rubber picked up off the track
const RUBBER = `
  { float grain = n3(vAt * 190.0), marble = n3(vAt * 38.0), onTread = smoothstep(0.315, 0.35, length(vAt.yz));
    outgoingLight *= mix(1.0, 0.45 + 1.1 * grain * marble * 2.0, onTread * 0.85); }`;

/* ---------- the car ---------- */
export function buildCar({ mat }) {
  const T = maps(), gloss = { metalness: 0.38, roughness: 0.31, clearcoat: 1, clearcoatRoughness: 0.016, envMapIntensity: 1.2 };
  const paint = (o) => make({ ...gloss, ...o }, FLAKE);
  const sunk = 'outgoingLight *= mix(0.3, 1.0, smoothstep(0.0, 0.42, abs(vWorld.y)));';   // it's darker down by the ground
  const make = (o, extra = '') => mat(o, sunk + extra);
  const M = {
    nose: paint({ map: T.nose }), cover: paint({ map: T.cover }), pod: paint({ map: T.pod }),
    navy: paint({ color: NAVY }), yellow: paint({ color: YELLOW, metalness: 0.3 }),
    wing: paint({ map: T.wing }), rear: paint({ map: T.rear }),
    carbon: make({ color: 0x101217, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.35 }, TWILL),
    floor: make({ color: 0x0c0d11, metalness: 0.4, roughness: 0.46, clearcoat: 0.6, clearcoatRoughness: 0.18, envMapIntensity: 0.85 }, TWILL),
    glow: make({ color: 0x120402, roughness: 0.5 }, 'outgoingLight += vec3(1.5, 0.27, 0.025) * (0.45 + 0.8 * n3(vAt * 55.0));'),
    black: make({ color: 0x020203, metalness: 0, roughness: 0.9, side: THREE.DoubleSide }),
    rubber: make({ map: T.tyre, metalness: 0, roughness: 0.5, envMapIntensity: 1.2 }, RUBBER),
    disc: make({ color: 0x15171d, metalness: 0.8, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.5 }, TWILL),
    metal: make({ color: 0xb9bec7, metalness: 1, roughness: 0.18, envMapIntensity: 1.5 }),
    red: make({ color: RED, metalness: 0.3, roughness: 0.25, clearcoat: 1 }),
    lamp: make({ color: 0x300308, roughness: 0.4 }, 'outgoingLight += vec3(1.1, 0.03, 0.04);'),
    visor: make({ color: 0x3a2a10, metalness: 1, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [300, 420], envMapIntensity: 2 }),
    helmet: paint({ color: 0x23306a }),
  };
  const body = new THREE.Group(), parts = new Map();
  const add = (m, ...gs) => { for (const g of gs.flat()) parts.has(m) ? parts.get(m).push(g) : parts.set(m, [g]); };
  const both = (m, ...gs) => { for (const g of gs.flat()) add(m, g, mirrored(g)); };
  const dz = pairs => curve(pairs);

  // nose and tub
  const nw = dz([[2.8, 0.012], [2.785, 0.062], [2.72, 0.094], [2.55, 0.112], [2.2, 0.132], [1.8, 0.16], [1.2, 0.222], [0.7, 0.285], [0.3, 0.325], [-0.4, 0.34]]);
  const nt = dz([[2.8, 0.168], [2.785, 0.2], [2.72, 0.228], [2.55, 0.272], [2.2, 0.376], [1.8, 0.482], [1.2, 0.585], [0.7, 0.645], [0.3, 0.665], [-0.4, 0.67]]);
  const nb = dz([[2.8, 0.16], [2.785, 0.142], [2.72, 0.13], [2.55, 0.135], [2.2, 0.19], [1.8, 0.262], [1.2, 0.27], [0.7, 0.18], [0.3, 0.1], [-0.4, 0.08]]);
  const squarish = dz([[2.8, 2.2], [2.4, 3], [1.8, 3.6], [0.7, 3.8], [-0.4, 3.6]]);
  const noseUV = ([x, y, z]) => { const over = Math.max(0, nt(z) - y); return [clamp((Math.sign(x) * (Math.abs(x) + over * 0.92) + NOSE.d) / (2 * NOSE.d), 0, 1), 1 - (z - NOSE.z0) / (NOSE.z1 - NOSE.z0)]; };
  add(M.nose, loft({ from: 2.8, to: 0.2, nz: 220, ease: 1.5, wide: nw, top: nt, low: nb, n: squarish, up: () => 0.84, down: () => 0.8, uv: noseUV }));
  add(M.navy, loft({ from: 0.2, to: -0.45, nz: 30, wide: nw, top: nt, low: nb, n: squarish, up: () => 0.84, down: () => 0.8 }));

  // cockpit: a padded rim round the dark opening, the headrest, and somebody in it
  const oval = Array.from({ length: 40 }, (_, i) => { const a = i / 40 * Math.PI * 2, s = Math.sin(a); return [0.205 * Math.cos(a) * (s > 0 ? 1 - 0.3 * s * s : 1), 0.672 + 0.006 * s, 0.13 + (s > 0 ? 0.4 : 0.42) * s]; });
  add(M.carbon, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(oval.map(p => V(...p)), true), 120, 0.02, 12, true));
  add(M.black, new THREE.ShapeGeometry(new THREE.Shape(oval.map(p => new THREE.Vector2(p[0], -p[2])))).rotateX(-Math.PI / 2).translate(0, 0.674, 0));
  both(M.navy, ...sheet((u, v) => [0.235 + 0.06 * v, 0.67 + 0.105 * Math.sin(Math.min(1, u * 1.25) * Math.PI / 2) * Math.sqrt(1 - v * v * 0.98), lerp(0.28, -0.42, u)], 30, 10, () => 0.012));
  add(M.helmet, new THREE.SphereGeometry(0.128, 48, 32).scale(0.95, 1.04, 1.12).translate(0, 0.765, -0.06));
  add(M.visor, new THREE.SphereGeometry(0.131, 40, 16, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.37, Math.PI * 0.19).scale(0.95, 1.04, 1.12).translate(0, 0.765, -0.06));
  add(M.yellow, loft({ from: -0.16, to: -0.4, nz: 10, wide: () => 0.2, top: z => lerp(0.8, 0.86, -z), low: () => 0.6, n: () => 4 }));

  // engine cover, its intake, and the fin down its back
  const ct = dz([[-0.24, 0.975], [-0.5, 0.968], [-0.9, 0.915], [-1.4, 0.775], [-1.9, 0.6], [-2.3, 0.47]]);
  const cb = dz([[-0.24, 0.76], [-0.3, 0.7], [-0.45, 0.5], [-0.8, 0.4], [-2.3, 0.3]]);
  const cw = dz([[-0.24, 0.112], [-0.36, 0.15], [-0.5, 0.25], [-0.75, 0.33], [-1.1, 0.33], [-1.6, 0.24], [-2.3, 0.11]]);
  add(M.cover, loft({ from: -0.24, to: -2.3, nz: 180, ease: 1.35, wide: cw, top: ct, low: cb, n: dz([[-0.24, 2.7], [-0.6, 2.2], [-2.3, 2.1]]), up: dz([[-0.24, 0.94], [-0.5, 0.5], [-1, 0.3], [-2.3, 0.3]]), uv: sideUV }));
  const mouth = Array.from({ length: 48 }, (_, i) => { const a = i / 48 * Math.PI * 2, e = 2 / 2.7, S = Math.sin(a), C = Math.cos(a); return V(0.108 * Math.sign(S) * Math.abs(S) ** e, 0.868 + 0.103 * Math.sign(C) * Math.abs(C) ** e, -0.236); });
  add(M.yellow, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mouth, true), 96, 0.013, 12, true));
  add(M.black, new THREE.ShapeGeometry(new THREE.Shape(mouth.map(p => new THREE.Vector2(p.x, p.y)))).translate(0, 0, -0.25));
  add(M.cover, ...sheet((u, v) => { const z = lerp(-0.95, -2.12, u); return [0, lerp(ct(z) - 0.03, lerp(0.925, 0.79, u) - 0.1 * smoothstep(u, 0.9, 1), v), z - 0.1 * v * u]; }, 40, 6, () => 0.01, sideUV));
  add(M.carbon, new THREE.BoxGeometry(0.2, 0.025, 0.1).translate(0, 1.055, -0.42), new THREE.CylinderGeometry(0.022, 0.03, 0.09, 12).translate(0, 1.01, -0.42));
  add(M.yellow, new THREE.SphereGeometry(0.02, 16, 10).scale(1, 0.8, 2).translate(0.1, 1.055, -0.4), new THREE.SphereGeometry(0.02, 16, 10).scale(1, 0.8, 2).translate(-0.1, 1.055, -0.4));

  // sidepods: a wide, high shoulder, deeply undercut, sweeping down and in to the back
  const po = dz([[0.5, 0.64], [0.47, 0.69], [0.35, 0.735], [0.05, 0.765], [-0.4, 0.76], [-0.9, 0.665], [-1.4, 0.48], [-2.0, 0.27]]);
  const pt = dz([[0.5, 0.578], [0.47, 0.6], [0.35, 0.618], [0.05, 0.625], [-0.4, 0.6], [-0.9, 0.52], [-1.4, 0.41], [-2.0, 0.33]]);
  const pb = dz([[0.5, 0.49], [0.47, 0.46], [0.35, 0.4], [0.05, 0.28], [-0.4, 0.16], [-0.9, 0.09], [-2.0, 0.08]]);
  both(M.pod, loft({ from: 0.5, to: -2.0, nz: 170, ease: 1.3, cx: z => (po(z) + 0.1) / 2, wide: z => (po(z) - 0.1) / 2, top: pt, low: pb, n: dz([[0.5, 3.4], [-0.3, 3.2], [-2, 2.4]]), up: () => 0.93, down: dz([[0.5, 0.97], [0.1, 0.72], [-0.6, 0.72], [-2, 0.9]]), uv: sideUV }));
  both(M.black, loft({ from: 0.506, to: 0.49, nz: 2, cx: () => 0.49, wide: () => 0.155, top: () => 0.568, low: () => 0.498, n: () => 4 }));
  both(M.black, new THREE.PlaneGeometry(0.3, 0.068).translate(0.49, 0.533, 0.507));

  // the floor, its raised edge, and the fences that lead air under it
  const edge = dz([[1.06, 0.3], [0.95, 0.52], [0.75, 0.69], [0.4, 0.765], [-0.2, 0.785], [-1.1, 0.785], [-1.36, 0.7], [-1.5, 0.48], [-2.2, 0.44]]);
  both(M.floor, ...sheet((u, v) => { const z = lerp(1.06, -2.2, u), x = lerp(0, edge(z), v); return [x, 0.055 + 0.035 * smoothstep(v, 0.86, 1) * smoothstep(z, -1.3, 0.8) + 0.16 * smoothstep(-z, 1.6, 2.2), z]; }, 90, 24, () => 0.014));
  for (const [x, z, h] of [[0.34, 1.12, 0.17], [0.46, 1.04, 0.15], [0.58, 0.94, 0.13]]) both(M.carbon, ...sheet((u, v) => [x + 0.1 * u * u + 0.03 * v, lerp(0.06, 0.06 + h * Math.sqrt(1 - (1 - Math.min(1, u * 1.6)) ** 2 * 0.9), v), z - 0.42 * u], 16, 6, () => 0.009));
  both(M.carbon, ...sheet((u, v) => [0.79 + 0.012 * v, lerp(0.085, 0.135, v) + 0.03 * Math.sin(u * Math.PI), lerp(0.1, -1.0, u)], 24, 3, () => 0.008));

  // halo
  add(M.navy, tube([[0, 0.65, 0.72], [0, 0.74, 0.62], [0, 0.84, 0.47], [0, 0.885, 0.36]], 0.02).scale(0.9, 1, 1));
  add(M.navy, tube([[-0.265, 0.7, -0.4], [-0.285, 0.8, -0.24], [-0.272, 0.872, 0.02], [-0.19, 0.893, 0.25], [0, 0.897, 0.36], [0.19, 0.893, 0.25], [0.272, 0.872, 0.02], [0.285, 0.8, -0.24], [0.265, 0.7, -0.4]], 0.0265, 120));
  // mirrors and the little aerial
  both(M.navy, new THREE.SphereGeometry(1, 28, 18).scale(0.085, 0.036, 0.045).translate(0.53, 0.765, 0.5));
  both(M.yellow, new THREE.SphereGeometry(1, 20, 14).scale(0.02, 0.033, 0.042).translate(0.607, 0.765, 0.5));
  both(M.carbon, arm([0.3, 0.655, 0.52], [0.49, 0.75, 0.5], 0.03, 0.01), arm([0.5, 0.62, 0.44], [0.54, 0.74, 0.49], 0.025, 0.009));
  add(M.carbon, arm([0, 0.58, 1.22], [0, 0.72, 1.17], 0.02, 0.006));

  // front wing: four elements, highest near the nose, with a curved plate at each end
  const span = 0.965, lead = s => 2.76 - 0.3 * s ** 1.7, chord = s => lerp(0.5, 0.43, s), rise = s => 0.215 * (1 - 0.62 * s ** 2.4) * smoothstep(s, 0.02, 0.2);
  const wingUV = ([x, , z]) => [(x + 1) / 2, 1 - (z - 1.98) / (900 / 1024)];
  [[0, 0.33], [0.365, 0.565], [0.6, 0.785], [0.82, 1]].forEach(([a, b], e) => {
    const s0 = e ? 0.115 : 0;
    const at = (u, v) => { const s = lerp(s0, 1, u), f = lerp(a, b, v); return [s * span, 0.082 + rise(s) * f ** 1.35 + e * 0.009 + 0.012 * s, lead(s) - chord(s) * f]; };
    both(M.wing, ...sheet(at, 60, 14, (u, v) => 0.004 + 0.018 * Math.sqrt(v) * (1 - v), wingUV));
  });
  both(M.navy, ...sheet((u, v) => { const back = lerp(2.5, 1.96, u), h = lerp(0.1, 0.34, smoothstep(u, 0, 0.75)); return [span + 0.004 + 0.035 * v * v + 0.03 * u, lerp(0.05, h, v) - 0.05 * smoothstep(u, 0.85, 1) * v, back - 0.04 * v]; }, 30, 16, () => 0.012));
  both(M.carbon, ...sheet((u, v) => [span + 0.02 + 0.06 * v, 0.085 + 0.05 * u * u, lerp(2.4, 1.99, u)], 16, 3, () => 0.008));
  both(M.carbon, arm([0.075, 0.14, 2.6], [0.1, 0.1, 2.55], 0.16, 0.014));

  // rear wing: rounded into its end plates, held by a swan neck, with the beam wing below
  const wingAt = (z0, z1, y0, y1) => (u, v) => {
    const s = u * 2 - 1, a = Math.abs(s), dip = 0.03 * Math.cos(s * Math.PI / 2), turn = smoothstep(a, 0.86, 1);
    return [s * 0.49, lerp(y0, y1, v ** 1.4) - dip * (1 - v) - 0.075 * turn * turn, lerp(z0, z1, v)];
  };
  const rearUV = (p, u, v) => [1 - u, 1 - v];
  add(M.carbon, ...sheet(wingAt(-2.06, -2.3, 0.79, 0.86), 70, 14, (u, v) => 0.005 + 0.04 * Math.sqrt(v) * (1 - v)));
  add(M.rear, ...sheet(wingAt(-2.27, -2.42, 0.85, 0.985), 70, 12, (u, v) => 0.004 + 0.02 * Math.sqrt(v) * (1 - v), (p, u, v) => [u, v]));
  both(M.navy, ...sheet((u, v) => [0.49 + 0.02 * Math.sin(v * Math.PI) - 0.03 * (1 - v), lerp(0.36, 0.905 - 0.1 * (1 - u) ** 3, v), lerp(-1.99 - 0.1 * (1 - v), -2.45, u)], 24, 30, () => 0.012));
  both(M.carbon, arm([0.085, 0.45, -2.2], [0.085, 0.8, -2.14], 0.12, 0.014));
  add(M.carbon, ...sheet((u, v) => [(u * 2 - 1) * 0.46, 0.4 + 0.07 * v - 0.03 * Math.cos((u * 2 - 1) * Math.PI / 2), lerp(-2.15, -2.36, v)], 30, 8, () => 0.012));
  add(M.lamp, new THREE.BoxGeometry(0.06, 0.1, 0.02).translate(0, 0.33, -2.42));

  // suspension
  for (const [a, b, c] of [
    [[0.19, 0.47, 2.02], [0.7, 0.5, 1.84]], [[0.22, 0.5, 1.42], [0.7, 0.5, 1.78]], [[0.17, 0.28, 2.0], [0.71, 0.23, 1.84]], [[0.24, 0.27, 1.32], [0.71, 0.23, 1.76]],
    [[0.2, 0.46, 1.72], [0.68, 0.24, 1.8], 0.04], [[0.18, 0.4, 2.06], [0.7, 0.42, 1.94], 0.045],
    [[0.2, 0.47, -1.3], [0.66, 0.5, -1.76]], [[0.14, 0.44, -2.02], [0.66, 0.5, -1.86]], [[0.22, 0.24, -1.3], [0.66, 0.22, -1.76]], [[0.14, 0.22, -2.02], [0.66, 0.22, -1.86]], [[0.12, 0.3, -1.82], [0.66, 0.3, -1.8], 0.09],
  ]) both(M.carbon, arm(a, b, c ?? 0.065, 0.022));
  // brake drums, and the fairings over the front wheels
  for (const [z, x0, x1] of [[AXLE, 0.66, 0.74], [-AXLE, 0.6, 0.68]]) both(M.carbon, new THREE.CylinderGeometry(0.225, 0.21, x1 - x0, 48).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, WHEEL_R, z));
  both(M.carbon, ...sheet((u, v) => { const a = lerp(0.35, 2.35, u), r = lerp(0.24, 0.415, v); return [0.665 - 0.02 * v + 0.07 * smoothstep(v, 0.75, 1), WHEEL_R + r * Math.sin(a), AXLE + r * Math.cos(a) * 1.02]; }, 40, 14, () => 0.01));

  // the sharp bits: strakes under the tail, fins along the floor's edge, a gurney on each wing and the fasteners
  for (const x of [0.1, 0.24, 0.38]) both(M.carbon, ...sheet((u, v) => [x + 0.05 * u * u, lerp(0.055 + 0.15 * u * u, 0.02 + 0.05 * u, v), lerp(-1.85, -2.42, u)], 16, 4, () => 0.008));
  for (let i = 0; i < 5; i++) both(M.carbon, ...sheet((u, v) => [0.78 - 0.012 * i + 0.05 * u, 0.07 + 0.075 * v * Math.sin(Math.PI * (0.2 + 0.8 * u)), -0.12 - i * 0.2 - 0.14 * u], 10, 4, () => 0.007));
  both(M.red, ...sheet((u, v) => [0.806 + 0.004 * v, 0.136 + 0.03 * Math.sin(u * Math.PI) + 0.008 * v, lerp(0.1, -1.0, u)], 30, 2, () => 0.006));
  add(M.metal, ...sheet(wingAt(-2.416, -2.424, 0.983, 1.004), 50, 2, () => 0.004));
  for (const side of [1, -1]) for (let i = 0; i < 7; i++) add(M.metal, new THREE.CylinderGeometry(0.008, 0.008, 0.006, 10).rotateZ(Math.PI / 2).translate(side * (0.515 + 0.012 * Math.sin(i)), 0.42 + i * 0.068, -2.07 - 0.022 * i));
  add(M.metal, new THREE.CylinderGeometry(0.006, 0.009, 0.13, 8).translate(0, 0.72, 1.62));                 // pitot tube
  both(M.metal, new THREE.TorusGeometry(0.052, 0.007, 10, 32).translate(0.075, 0.43, -2.415));
  add(M.glow, new THREE.CircleGeometry(0.047, 32).rotateY(Math.PI).translate(0.075, 0.43, -2.414), new THREE.CircleGeometry(0.047, 32).rotateY(Math.PI).translate(-0.075, 0.43, -2.414));

  for (const [m, list] of parts) body.add(merge(list, m));

  /* ---------- wheels: these roll ---------- */
  const wheels = [];
  const round = (pairs, seg = 96) => new THREE.LatheGeometry(pairs.map(([x, r]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2);
  for (const [z, w, outer] of [[AXLE, 0.305, 1.0], [-AXLE, 0.4, 1.0]]) for (const side of [1, -1]) {
    const h = w / 2, R = WHEEL_R, g = new THREE.Group(), tread = [];
    for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI / 2; tread.push([h - 0.052 + 0.052 * Math.sin(a), R - 0.06 + 0.056 * Math.cos(a)]); }
    const half = [[0, R], [h * 0.4, R - 0.0005], ...tread, [h + 0.006, R - 0.085], [h - 0.004, 0.262], [h - 0.02, 0.236]];
    const tyre = round([...half.slice(1).map(([x, r]) => [-x, r]).reverse(), ...half]);
    const p = tyre.attributes.position, uv = tyre.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 - side * p.getZ(i) / (2 * R), 0.5 + p.getY(i) / (2 * R));
    g.add(merge([tyre], M.rubber));
    const out = pairs => { const q = round(pairs); return side > 0 ? q : mirrored(q); };
    const face = [[h - 0.028, 0.238], [h - 0.012, 0.23], [h - 0.014, 0.2], [h - 0.03, 0.13], [h - 0.055, 0.085], [h - 0.06, 0.05], [h - 0.06, 0.001]];
    const holes = Array.from({ length: 10 }, (_, i) => new THREE.CircleGeometry(0.0085, 14).rotateY(Math.PI / 2).translate(h - 0.016, 0.185, 0).rotateX(i / 10 * Math.PI * 2));
    const flat = q => side > 0 ? q : mirrored(q);
    g.add(merge([out(face)], M.disc), merge(holes.map(flat), M.glow));                   // the brakes, hot behind the covers
    const spokes = Array.from({ length: 12 }, (_, i) => new THREE.BoxGeometry(0.006, 0.11, 0.011).rotateX(0.35).translate(h - 0.034, 0.105, 0).rotateX(i / 12 * Math.PI * 2));
    g.add(merge(spokes.map(flat), M.metal));
    g.add(merge([out([[h - 0.006, 0.256], [h + 0.001, 0.249], [h - 0.006, 0.243]])], M.metal));
    g.add(merge([out([[h - 0.014, 0.2415], [h - 0.0085, 0.2375], [h - 0.011, 0.2335]])], M.red));
    g.add(merge([flat(new THREE.CylinderGeometry(0.026, 0.034, 0.05, 6).rotateZ(-Math.PI / 2).translate(h - 0.045, 0, 0))], M.metal));
    g.position.set(side * (outer - h), WHEEL_R, z);
    wheels.push(g); body.add(g);
  }
  return { body, wheels };
}
