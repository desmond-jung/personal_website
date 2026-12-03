import * as THREE from 'three';
import { curve, turned, canvasTexture, merge } from './kit.js';

/* Anduril's Roadrunner, an original model built here in code after photos: shared by the Anduril page (craft.js) and the
   little one that lands on the desk (lander.js). Model space: nose towards +z, span along x, top towards +y, about ten
   units long. */

const { smoothstep, lerp } = THREE.MathUtils;
const LIME = '#c9dc2e', WHITE = '#d9dcdd';
export const AMBER = 0xf0a21c;

/* ---------- the blended body and wings ---------- */
const Z0 = 1.75, Z1 = -4.42;
const halfSpan = curve([[1.75, 0.66], [1.3, 0.72], [1.1, 0.95], [0.9, 1.25], [0.6, 1.4], [0.25, 1.6], [-0.2, 1.98], [-0.8, 2.48], [-1.6, 2.96], [-2.3, 3.26], [-3.0, 3.42], [-3.4, 3.44], [-4.42, 3.44]]);
const bodyWide = curve([[1.75, 0.54], [1.42, 0.57], [1.2, 0.68], [0, 1.0], [-1.5, 1.12], [-3, 1.1], [-4.42, 0.95]]);
const bodyHigh = curve([[1.75, 0.54], [1.42, 0.57], [1.2, 0.65], [0, 0.8], [-1.5, 0.82], [-3, 0.7], [-4.42, 0.5]]);
const podAt = curve([[1.2, 1.1], [0, 1.1], [-2, 0.98], [-4.42, 0.7]]);
const podHigh = curve([[1.2, 0.1], [0.9, 0.3], [0.4, 0.37], [-1, 0.4], [-3, 0.36], [-4.42, 0.3]]);
const bump = (d, sharp) => d >= 1 ? 0 : Math.pow(1 - Math.pow(d, 2.2), sharp);
function height(x, z, s) {
  const ax = Math.abs(x);
  const body = bodyHigh(z) * bump(ax / bodyWide(z), 0.62);
  const pod = podHigh(z) * bump(Math.abs(ax - podAt(z)) / 0.42, 0.75) * Math.sqrt(Math.max(0, 1 - Math.pow(ax / s, 10)));
  const thick = lerp(0.13, 0.07, smoothstep(-z, 2, 4.4)) * smoothstep(-z, -1.3, -0.6);
  const wing = thick * Math.sqrt(Math.max(0, 1 - Math.pow(ax / s, 5)));
  return Math.pow(Math.pow(body, 4) + Math.pow(pod, 4) + Math.pow(wing, 4), 0.25);
}
const PLAN = { x: 3.6, z0: 2, z1: -5.2 };                     // the area the markings are drawn over
function bodyGeometry(side, NX, NZ) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= NZ; j++) {
    const z = lerp(Z0, Z1, j / NZ), s = halfSpan(z);
    for (let i = 0; i <= NX; i++) {
      const t = i / NX * 2 - 1, x = s * Math.sin(t * Math.PI / 2 * 0.999);
      pos.push(x, side * height(x, z, s), z);
      uv.push((side * -x + PLAN.x) / (2 * PLAN.x), (z - PLAN.z1) / (PLAN.z0 - PLAN.z1));
    }
  }
  const w = NX + 1;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
    side > 0 ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* ---------- surfaces ---------- */
/** 2×2 twill, one tile: light and dark tows read as different roughness. */
export function weave() {
  const t = canvasTexture(64, 64, g => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const up = (x + y) % 4 < 2, gr = up ? g.createLinearGradient(x * 8, 0, x * 8 + 8, 0) : g.createLinearGradient(0, y * 8, 0, y * 8 + 8);
      const [lo, hi] = up ? [112, 140] : [160, 190];
      gr.addColorStop(0, `rgb(255,${hi},255)`); gr.addColorStop(0.5, `rgb(255,${lo},255)`); gr.addColorStop(1, `rgb(255,${hi},255)`);
      g.fillStyle = gr; g.fillRect(x * 8, y * 8, 8, 8);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** Squared-off stencil digits (0, 1, 3 and 9), drawn rather than typed. Origin at the top left, `h` tall. */
function digits(g, text, x, y, h) {
  const w = h * 0.62, lw = h * 0.17, r = h * 0.15;
  g.lineWidth = lw; g.lineJoin = 'miter'; g.lineCap = 'butt';
  for (const ch of text) {
    g.beginPath();
    const X0 = x + lw / 2, X1 = x + w - lw / 2, Y0 = y + lw / 2, Y1 = y + h - lw / 2, mid = y + h / 2;
    if (ch === '0') g.roundRect(X0, Y0, w - lw, h - lw, r);
    else if (ch === '3') { g.moveTo(x, Y0); g.lineTo(X1, Y0); g.lineTo(X1, Y1); g.lineTo(x, Y1); g.moveTo(x + w * 0.25, mid); g.lineTo(X1, mid); }
    else if (ch === '9') { g.moveTo(X1, mid); g.lineTo(X0, mid); g.lineTo(X0, Y0); g.lineTo(X1, Y0); g.lineTo(X1, Y1); g.lineTo(x, Y1); }
    else { g.moveTo(X0, y); g.lineTo(X0, y + h); x += lw + h * 0.16; g.stroke(); continue; }
    x += w + h * 0.14;
    g.stroke();
  }
}
const hatch = (g, x, y, w, h, n) => { for (let i = 0; i < n; i++) { const s = w / n, a = x + i * s; g.beginPath(); g.moveTo(a + s * 0.5, y); g.lineTo(a + s * 1.05, y); g.lineTo(a + s * 0.55, y + h); g.lineTo(a, y + h); g.fill(); } };

export function markings(size, top, mode, number = '1000', once = false) {     // `once`: the number on one wing only
  const K = size / (2 * PLAN.x), H = Math.round(K * (PLAN.z0 - PLAN.z1));
  const X = x => (x + PLAN.x) * K, Y = z => (PLAN.z0 - z) * K;
  return canvasTexture(size, H, g => {
    const ink = mode === 'color';
    g.fillStyle = ink ? '#0c0d0f' : '#808080'; g.fillRect(0, 0, size, H);
    const seam = (pts, w = 0.016) => {
      g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)));
      g.lineJoin = 'round';
      if (ink) { g.strokeStyle = '#34383c'; g.lineWidth = (w + 0.012) * K; g.stroke(); g.strokeStyle = '#020203'; } else g.strokeStyle = '#101010';
      g.lineWidth = w * K; g.stroke();
    };
    const edge = (from, to, inset, m, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const z = lerp(from, to, i / n); return [m * (halfSpan(z) - inset), z]; });
    for (const m of [-1, 1]) {
      // the wing's access panel, the elevon's hinge line, the body's long seam
      seam([[m * 1.5, 0.2], ...edge(-0.3, -2.75, 0.2, m), [m * 3.05, -2.95], [m * 1.55, -2.95], [m * 1.46, -2.7], [m * 1.5, 0.2]]);
      seam([[m * 3.5, -3.06], [m * 1.5, -3.06], [m * 1.5, -4.5]], 0.034);
      seam([[m * 0.62, 1.1], [m * 0.8, 0.5], [m * 0.84, -2.4], [m * 0.66, -3.4], [m * 0.5, -4.4]]);
      // fasteners
      g.fillStyle = ink ? '#2b2e32' : '#303030';
      for (const [x, z] of edge(-0.4, -2.7, 0.27, m, 14)) { g.beginPath(); g.arc(X(x), Y(z), 0.016 * K, 0, 7); g.fill(); }
      for (let z = 0.2; z > -2.4; z -= 0.26) { g.beginPath(); g.arc(X(m * 0.9), Y(z), 0.013 * K, 0, 7); g.fill(); }
      // hinge brackets
      g.fillStyle = ink ? '#050506' : '#c0c0c0';
      g.beginPath(); g.roundRect(X(m * 2.86 - 0.05), Y(-2.72), 0.1 * K, 0.66 * K, 0.05 * K); g.fill();
    }
    seam([[-0.84, -0.55], [0.84, -0.55]]); seam([[-0.8, -2.55], [0.8, -2.55]]);
    if (!ink) return;

    // lime along the leading and trailing edges
    g.fillStyle = LIME;
    for (const m of [-1, 1]) {
      const out = edge(-0.72, -2.62, 0, m), inn = edge(-0.9, -2.62, 0.13, m).reverse();
      g.beginPath(); [...out, ...inn].forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.fill();
      g.beginPath(); [[3.5, -4.5], [3.5, -4.28], [2.22, -4.28], [2.1, -4.5]].forEach(([x, z], i) => i ? g.lineTo(X(m * x), Y(z)) : g.moveTo(X(m * x), Y(z))); g.fill();
    }
    // the number, along the wing
    g.strokeStyle = g.fillStyle = WHITE;
    const along = (x, z, turn, f) => { g.save(); g.translate(X(x), Y(z)); g.rotate(turn); f(); g.restore(); };
    once ? along(-1.68, -1.15, Math.PI / 2, () => digits(g, number, 0, 0, 0.52 * K))                      // reads downwards, standing on its tail
      : along(-2.2, -2.72, -Math.PI / 2, () => digits(g, number, 0, 0, 0.52 * K));
    if (!top && !once) along(2.2, -0.95, Math.PI / 2, () => digits(g, number, 0, 0, 0.52 * K));
    else along(1.62, -0.62, 0, () => {
      hatch(g, 0, 0, 0.56 * K, 0.2 * K, 9);
      g.font = `400 ${0.17 * K}px "JetBrains Mono", monospace`; g.fillText('TOP', 0, 0.4 * K);
    });
    along(1.72, -2.3, 0, () => {
      g.font = `400 ${0.062 * K}px "JetBrains Mono", monospace`;
      g.fillText('AUTONOMOUS', 0, 0); g.fillText('AIR VEHICLE', 0, 0.08 * K); g.fillRect(0, 0.12 * K, 1.05 * K, 0.022 * K); g.fillText('MULTI-MISSION', 0, 0.22 * K);
    });
    for (const m of [-1, 1]) {
      along(m * 3.2 - 0.07, -3.5, 0, () => { for (let i = 0; i < 7; i++) { g.beginPath(); const y = i * 0.085 * K, w = 0.14 * K; g.moveTo(0, y + 0.05 * K); g.lineTo(w, y); g.lineTo(w, y + 0.045 * K); g.lineTo(0, y + 0.095 * K); g.fill(); } });
      along(m * 1.1, 0.5, 0, () => { g.strokeStyle = WHITE; g.lineWidth = 0.022 * K; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-0.06 * K, i * 0.07 * K); g.lineTo(0, (i * 0.07 + 0.045) * K); g.lineTo(0.06 * K, i * 0.07 * K); g.stroke(); } });
      along(m * 0.72, -1.2, 0, () => { g.beginPath(); g.arc(0, 0, 0.075 * K, 0, 7); g.fill(); g.fillStyle = '#0c0d0f'; g.beginPath(); g.arc(0, 0, 0.025 * K, 0, 7); g.fill(); g.fillStyle = WHITE; });
    }
    along(-0.2, -2.75, Math.PI / 2, () => { g.globalAlpha = 0.8; g.font = `400 ${0.2 * K}px "JetBrains Mono", monospace`; g.fillText('DANGER', 0, 0); g.fillText('JET-BLAST', 0, 0.24 * K); });
  }, mode === 'color');
}

/* ---------- the whole airframe ---------- */
/** Puts it together from the materials `M`: top, under, tube, gloss, fin, black, glass, steel, dull, amber, lime, paint, hot.
    `stowed` adds the struts folded along its belly; `small` uses far fewer triangles, for the little one on the desk. */
export function buildRoadrunner(M, { stowed = true, small = false } = {}) {
  const lathe = (pairs, seg = 128) => turned(pairs, small ? seg / 2 : seg);
  const [nx, nz] = small ? [110, 100] : [260, 240];
  const craft = new THREE.Group(), parts = new Map();
  const add = (m, g) => { parts.has(m) ? parts.get(m).push(g) : parts.set(m, [g]); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  /** Something small sitting on the nose section, `a` around it (0 = top), facing outwards. */
  const onTube = (g, a, r, z) => g.translate(0, 0, r).rotateX(-Math.PI / 2).rotateZ(-a).translate(0, 0, z);

  add(M.top, bodyGeometry(1, nx, nz)); add(M.under, bodyGeometry(-1, nx, nz));

  // nose: seeker dome, shoulder, sensor band, amber band, barrel, collar
  const dome = Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI / 2; return [4.5 + 0.5 * Math.cos(a), 0.585 * Math.sin(a)]; });
  add(M.glass, lathe(dome));
  add(M.steel, lathe([[4.505, 0.58], [4.505, 0.6], [4.48, 0.606], [4.475, 0.6]]));
  add(M.gloss, lathe([[4.475, 0.598], [4.465, 0.612], [4.3, 0.648], [4.05, 0.682], [3.8, 0.702], [3.69, 0.708], [3.68, 0.7]]));
  add(M.steel, lathe([[3.68, 0.7], [3.675, 0.717], [3.44, 0.72], [3.43, 0.702]]));
  add(M.black, lathe([[3.43, 0.7], [3.3, 0.7]]));
  add(M.gloss, lathe([[3.41, 0.7], [3.405, 0.716], [3.335, 0.716], [3.33, 0.7]]));
  add(M.amber, lathe([[3.3, 0.7], [3.295, 0.722], [3.11, 0.722], [3.105, 0.7]]));
  add(M.tube, lathe([[3.105, 0.7], [3.095, 0.718], [2.8, 0.712], [2.4, 0.69], [2.0, 0.655], [1.72, 0.636], [1.71, 0.62]]));
  add(M.dull, lathe([[1.71, 0.62], [1.7, 0.634], [1.38, 0.63], [1.36, 0.6]]));
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    for (const s of [-1, 1]) {
      add(M.gloss, onTube(new THREE.CylinderGeometry(0.066, 0.066, 0.02, 32).rotateX(Math.PI / 2), a + s * 0.098, 0.716, 3.557));
      add(M.glass, onTube(new THREE.SphereGeometry(0.05, 24, 12).scale(1, 1, 0.4), a + s * 0.098, 0.724, 3.557));
    }
    add(M.black, onTube(new THREE.BoxGeometry(0.16, 0.07, 0.012), a + 0.36, 0.717, 3.557));
    add(M.black, onTube(new THREE.BoxGeometry(0.1, 0.05, 0.012), a - 0.36, 0.717, 3.557));
  }
  for (let k = 0; k < 10; k++) for (const [z, r] of [[4.4, 0.624], [3.0, 0.715], [1.85, 0.643]]) add(M.dull, onTube(new THREE.CylinderGeometry(0.02, 0.02, 0.014, 16).rotateX(Math.PI / 2), k * Math.PI / 5 + 0.2, r, z));
  for (const a of [0.55, -0.75, 2.6, 3.9]) for (let i = 0; i < 8; i++) add(M.paint, onTube(new THREE.BoxGeometry(0.02, 0.15, 0.004), a + i * 0.062, 0.681, 2.24));

  // intakes
  for (const m of [-1, 1]) {
    add(M.gloss, lathe([[-0.2, 0.2], [0.3, 0.3], [0.8, 0.325], [1.38, 0.318], [1.46, 0.312]], 72).translate(m * 1.1, 0, 0));
    add(M.steel, lathe([[1.455, 0.314], [1.478, 0.306], [1.484, 0.293], [1.478, 0.28], [1.45, 0.272]], 72).translate(m * 1.1, 0, 0));
    add(M.hot, lathe([[1.455, 0.273], [1.1, 0.262], [0.5, 0.25]], 72).translate(m * 1.1, 0, 0));
    add(M.black, new THREE.CircleGeometry(0.262, 48).translate(m * 1.1, 0, 0.75));
    add(M.dull, lathe([[0.98, 0.001], [0.95, 0.04], [0.85, 0.08], [0.76, 0.09]], 32).translate(m * 1.1, 0, 0));
    for (let i = 0; i < 14; i++) add(M.dull, new THREE.BoxGeometry(0.018, 0.19, 0.05).rotateY(0.6).translate(0, 0.165, 0.8).rotateZ(i / 14 * Math.PI * 2).translate(m * 1.1, 0, 0));
    // nozzles
    add(M.hot, lathe([[-4.2, 0.3], [-4.7, 0.31], [-5.05, 0.29]], 64).translate(m * 0.34, 0, 0));
    add(M.steel, lathe([[-5.05, 0.29], [-5.06, 0.28], [-5.05, 0.272]], 64).translate(m * 0.34, 0, 0));
  }
  // camera housing on the spine and underneath
  for (const s of [1, -1]) {
    add(M.gloss, new THREE.SphereGeometry(1, 48, 24).scale(0.2, 0.2, 0.46).translate(0, s * 0.66, 1.28));
    add(M.paint, new THREE.CylinderGeometry(0.075, 0.075, 0.012, 32).translate(0, s * 0.862, 1.3));
    add(M.gloss, new THREE.CylinderGeometry(0.03, 0.03, 0.02, 24).translate(0, s * 0.864, 1.3));
  }
  // tail fins, above and below
  const fin = (pts, d) => { const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))); return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 2 }).translate(0, 0, -d / 2).rotateY(-Math.PI / 2); };
  for (const s of [1, -1]) {
    const f = [fin([[-2.5, 0.5], [-3.7, 1.75], [-4.5, 2.02], [-4.62, 1.96], [-4.5, 0.4]], 0.05), fin([[-3.72, 1.8], [-4.5, 2.06], [-4.64, 2.0], [-4.63, 1.86], [-4.5, 1.9], [-3.6, 1.6]], 0.062)];
    f.forEach((g, i) => add(i ? M.lime : M.fin, s > 0 ? g : g.rotateZ(Math.PI)));
  }
  if (stowed) for (const s of [-1]) for (const m of [-1, 1]) {
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(m * 0.2, s * 0.79, 0.1), V(m * 0.22, s * 0.83, -1.2), V(m * 0.24, s * 0.79, -2.5)]), 40, 0.035, 12);
    add(M.dull, tube);
  }
  for (const [m, list] of parts) craft.add(merge(list, m));
  return craft;
}
