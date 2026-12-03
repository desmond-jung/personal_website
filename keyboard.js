import * as THREE from 'three';
import { canvasTexture, grid, merge } from './kit.js';
import { filmic } from './shine.js';

/* An AULA F75 (the light blue one): 75% keys and a knob in a white wedge of a case. Drawn from scratch after the maker's
   photos. Everything is placed in the pixels of their top view, 5.54 to the millimetre, then built in millimetres. */

const PX = 5.54, MID = [947.5, 500];
const X = px => (px - MID[0]) / PX, Z = py => (py - MID[1]) / PX;
const CASE = [55, 115, 1840, 885];
const SLOPE = 0.078, MID_H = 21.5;                        // the top's height half way back, and how it falls towards the front
const high = z => MID_H - SLOPE * z;
const SEAT = 1.1;                                         // how far below the top the caps start
// each row is moulded to its own height (above the top of the case) and lean (positive: the back edge is higher)
const ROWS = [[8.4, 0], [8.1, -0.02], [6.9, -0.035], [6.3, -0.05], [6.7, -0.11], [6.7, -0.08]];

const WHITE = '#e2e1dc', BLUE = '#b2c3d2', NAVY = '#171a2a', INK = '#171a26', PALE = '#eef0f2';

/* ------------------------------------------------------------------ the keys: [left, right, colour, legend] */
const row = (y0, y1, keys) => keys.map(([x0, x1, c, legend]) => ({ x0, x1, y0, y1, c, legend }));   // (top to bottom, as in ROWS)
const run = (from, to, c, legends) => legends.map((l, i) => [from + (to - from) * i / legends.length, from + (to - from) * (i + 1) / legends.length, c, l]);
const KEYS = [
  ...row(165, 269, [[105, 215, NAVY, 'Esc'], ...run(313, 737, WHITE, ['F1', 'F2', 'F3', 'F4']), ...run(770, 1194, BLUE, ['F5', 'F6', 'F7', 'F8']), ...run(1224, 1648, WHITE, ['F9', 'F10', 'F11', 'F12'])]),
  ...row(308, 413, [...run(108, 1478, WHITE, ['~ `', '! 1', '@ 2', '# 3', '$ 4', '% 5', '^ 6', '& 7', '* 8', '( 9', ') 0', '— -', '+ =']), [1478, 1685, BLUE, '← Backspace'], [1690, 1793, BLUE, 'Delete']]),
  ...row(415, 518, [[108, 267, BLUE, 'tab'], ...run(268, 1530, WHITE, ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '{ [', '} ]']), [1530, 1683, WHITE, '| \\'], [1690, 1793, BLUE, 'PgUp']]),
  ...row(521, 623, [[108, 294, BLUE, 'Caps Lock'], ...run(294, 1453, WHITE, ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ': ;', '" \'']), [1453, 1684, NAVY, '↵ Enter'], [1690, 1793, BLUE, 'PgDn']]),
  ...row(627, 728, [[108, 346, BLUE, '⇧ Shift'], ...run(346, 1400, WHITE, ['Z', 'X', 'C', 'V', 'B', 'N', 'M', '< ,', '> .', '? /']), [1400, 1579, BLUE, '⇧ Shift'], [1584, 1686, NAVY, '↑'], [1692, 1793, BLUE, 'End']]),
  ...row(732, 835, [[108, 240, BLUE, 'Ctrl'], [240, 372, BLUE, 'Win'], [372, 504, BLUE, 'Alt'], [504, 1160, NAVY, ''], [1162, 1291, BLUE, 'Fn'], [1293, 1423, BLUE, 'Ctrl'], [1480, 1582, NAVY, '←'], [1584, 1686, NAVY, '↓'], [1690, 1793, NAVY, '→']]),
];

/* ------------------------------------------------------------------ what's printed on them, seen from above */
const S = 2;                                              // canvas pixels per photo pixel
function print(g, w, h) {
  g.fillStyle = WHITE; g.fillRect(0, 0, w, h);
  g.scale(S, S); g.translate(-CASE[0], -CASE[1]);
  const text = (t, x, y, size, align = 'left') => { g.font = `600 ${size * 1.12}px "Inter Tight", Arial, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.letterSpacing = t.length > 1 ? `${size * 0.045}px` : '0px'; g.lineWidth = size / 22; g.strokeText(t, x, y); g.fillText(t, x, y); };
  for (const { x0, x1, y0, y1, c, legend } of KEYS) {
    g.fillStyle = c; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.fillStyle = g.strokeStyle = c === NAVY ? PALE : INK;
    g.save(); g.translate(0, 4);
    const my = y0 + 41, arrow = (x, y, dx, dy, long, head) => {          // a line from (x, y) with a filled head at its far end
      const ex = x + dx * long, ey = y + dy * long;
      g.lineWidth = 4.2; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(x, y); g.lineTo(ex - dx * head * 0.6, ey - dy * head * 0.6); g.stroke();
      g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - dx * head - dy * head * 0.62, ey - dy * head - dx * head * 0.62); g.lineTo(ex - dx * head * 0.72, ey - dy * head * 0.72); g.lineTo(ex - dx * head + dy * head * 0.62, ey - dy * head + dx * head * 0.62); g.fill();
    };
    if (legend === '↑') arrow(x0 + 38, y0 + 50, 0, -1, 36, 15);
    else if (legend === '↓') arrow(x0 + 39, y0 + 16, 0, 1, 36, 15);
    else if (legend === '←') arrow(x0 + 64, y0 + 42, -1, 0, 36, 15);
    else if (legend === '→') arrow(x0 + 34, y0 + 42, 1, 0, 36, 15);
    else if (legend === 'tab') {
      text('Tab', x0 + 21, y0 + 44, 22);
      arrow(x0 + 58, y0 + 22, -1, 0, 34, 13); arrow(x0 + 21, y0 + 64, 1, 0, 34, 13);
      g.fillRect(x0 + 20, y0 + 14, 4, 16); g.fillRect(x0 + 55, y0 + 56, 4, 16);
    } else if (legend === '⇧ Shift') {
      const left = x0 < 200 ? x0 + 21 : x0 + 32;
      g.lineWidth = 3.4; g.lineJoin = 'round'; g.beginPath();
      [[16, 0], [32, 17], [23, 17], [23, 34], [9, 34], [9, 17], [0, 17]].forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](left + x, y0 + 29 + y));
      g.closePath(); g.stroke();
      text('Shift', left + 39, y0 + 47, 23);
    } else if (legend === '↵ Enter') {
      arrow(x0 + 72, y0 + 48, -1, 0, 38, 14); g.fillRect(x0 + 68, y0 + 36, 4.2, 14);
      text('Enter', x0 + 81, y0 + 46, 24);
    } else if (legend === '← Backspace') { arrow(x0 + 46, y0 + 41, -1, 0, 22, 13); text('Backspace', x0 + 54, y0 + 41, 23); }
    else if (legend.length === 1) text(legend, x0 + 33, y0 + 29, 34, 'center');
    else if (legend.length === 3 && legend[1] === ' ') { text(legend[0], x0 + 30, y0 + 27, 26, 'center'); text(legend[2], x0 + 30, y0 + 57, 26, 'center'); }
    else if (/^F\d/.test(legend)) text(legend, x0 + 23, y0 + 40, 22);
    else if (x0 > 1600) text(legend, (x0 + x1) / 2 - 1, my, legend === 'Delete' ? 19 : 21, 'center');     // the column on the right
    else text(legend, x0 + (y0 < 200 ? 19 : 21), y0 < 200 ? y0 + 41 : y0 + 47, 23);
    g.restore();
  }
}

/* ------------------------------------------------------------------ shapes */
/** A point `u` (0 to 1) of the way round a rounded rectangle; the same u is the same place on any size of it. */
function around(i, hw, hd, r, ARC = 4, SIDE = 5) {
  const n = ARC + SIDE, side = Math.floor(i / n) % 4, k = i % n;
  const [cx, cz] = [[hw - r, hd - r], [-hw + r, hd - r], [-hw + r, -hd + r], [hw - r, -hd + r]][side];
  if (k <= ARC) { const a = (side + k / ARC) * Math.PI / 2; return [cx + r * Math.cos(a), cz + r * Math.sin(a)]; }
  const t = (k - ARC) / SIDE, next = [[-hw + r, hd - r], [-hw + r, -hd + r], [hw - r, -hd + r], [hw - r, hd - r]][side], a = (side + 1) * Math.PI / 2;
  return [cx + (next[0] - cx) * t + r * Math.cos(a), cz + (next[1] - cz) * t + r * Math.sin(a)];
}

/** Rings of `N` points closed into a surface, without a crease where each ring meets itself. */
function rings(N, count, at) {
  const g = grid(N, count - 1, (u, v) => at(Math.round(v * (count - 1)), Math.round(u * N) % N));
  const n = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j < count; j++) { const i = j * (N + 1), o = i + N; a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, o)).normalize(); n.setXYZ(i, a.x, a.y, a.z); n.setXYZ(o, a.x, a.y, a.z); }
  return g;
}
/** The printing is laid on from above. */
function printed(g) {
  const p = g.attributes.position, uv = g.attributes.uv, W = CASE[2] - CASE[0], H = CASE[3] - CASE[1];
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) * PX + MID[0] - CASE[0]) / W, 1 - (p.getZ(i) * PX + MID[1] - CASE[1]) / H);
  return g;
}

/** One cap: sides leaning in, the front one most, a tight shoulder, and a top hollowed from side to side. */
function cap({ x0, x1, y0, y1, legend }) {
  const hw = (x1 - x0) / PX / 2 - 0.42, hd = (y1 - y0) / PX / 2 - 0.36, cx = X((x0 + x1) / 2), cz = Z((y0 + y1) / 2);
  const [tall, lean] = ROWS[[165, 308, 415, 521, 627, 732].indexOf(y0)], H = tall + SEAT, dish = 0.85;
  const th = hw - 2.2, td = hd - 2.5, back = -1.05;
  // [half width, half depth, corner, how far back, height, how much of the hollow]
  const list = [
    [hw, hd, 0.7, 0, 0, 0], [hw - 0.1, hd - 0.1, 0.8, 0, 1, 0], [th + 0.5, td + 0.56, 1.5, back * 0.94, H - 1.5, 0.7],
    [th + 0.3, td + 0.34, 1.6, back, H - 0.5, 0.95], [th + 0.1, td + 0.12, 1.6, back, H - 0.12, 1], [th - 0.25, td - 0.25, 1.5, back, H, 1],
    ...[0.7, 0.4, 0].map(s => [th * s, td * s, 1.5 * s, back, H, 1]),
  ];
  const onTop = (x, z, y, hollow) => { const across = Math.min(1, Math.abs(x) / th); return high(cz + z) - SEAT + y - hollow * dish * (1 - across * across) - hollow * lean * z; };
  const g = rings(36, list.length, (j, i) => {
    const [w, d, r, dz, y, hollow] = list[j], [x, z] = around(i, w, d, r);
    return [cx + x, onTop(x, z + dz, y, hollow), cz + z + dz];
  });
  if (legend !== 'F' && legend !== 'J') return [printed(g)];
  const z = back + td - 1.2;                                                   // the bar you find them by
  return [printed(g), printed(new THREE.BoxGeometry(3.6, 0.7, 0.55).translate(cx, onTop(0, z, H, 1) + 0.02, cz + z))];
}

/* shapes drawn in the photo's pixels, extruded up from the desk */
const pt = (x, y) => [X(x), -Z(y)];                       // (turned up to face +y below)
function rounded(path, x0, y0, x1, y1, r) {
  const [a, b] = pt(x0, y1), [c, d] = pt(x1, y0), k = r / PX;
  path.moveTo(a + k, b); path.lineTo(c - k, b); path.quadraticCurveTo(c, b, c, b + k); path.lineTo(c, d - k); path.quadraticCurveTo(c, d, c - k, d);
  path.lineTo(a + k, d); path.quadraticCurveTo(a, d, a, d - k); path.lineTo(a, b + k); path.quadraticCurveTo(a, b, a + k, b);
  return path;
}
const extrude = (shape, depth, bevel) => new THREE.ExtrudeGeometry(shape, {
  depth: depth - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 12,
}).translate(0, 0, bevel).rotateX(-Math.PI / 2);

/** Tips a flat piece so that it follows the slope of the rim, `up` above it. */
const slope = (g, up) => g.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, -SLOPE, MID_H + up, 0, 0, 1, 0, 0, 0, 0, 1));

/** A moulded tray with a soft outer edge and, set in from it, the slightly raised top that the keys come through. */
function caseParts() {
  const W = (CASE[2] - CASE[0]) / PX / 2, D = (CASE[3] - CASE[1]) / PX / 2, R = 8.2, STEP = 5.7;
  // [how far in, height]; the second lot are measured from the top, which slopes
  const low = [[4, 0.5], [2.2, 0.9], [1.7, 1.6], [1.6, 2.5], [0.5, 2.8], [0.12, 3.5], [0.02, 4.6]];
  const up = [[0, -5.4], [0, -4.6], [0.16, -3.5], [0.6, -2.5], [1.3, -1.75], [2.2, -1.3], [3, -1.2], [3.9, -1.2], [4.5, -1.18], [4.75, -1.05], [4.95, -0.5], [5.2, -0.14], [STEP, 0]];
  const ARC = 10, SIDE = 3, all = [...low, ...up];
  const tray = rings(4 * (ARC + SIDE), all.length, (j, i) => {
    const [inset, y] = all[j], [x, z] = around(i, W - inset, D - inset, R - inset, ARC, SIDE);
    return [x, j < low.length ? y : high(z) + y, z];
  });
  const inset = (STEP - 0.35) * PX, top = rounded(new THREE.Shape(), CASE[0] + inset, CASE[1] + inset, CASE[2] - inset, CASE[3] - inset, 17);
  const hole = (...a) => top.holes.push(rounded(new THREE.Path(), ...a));
  hole(100, 160, 220, 274, 9);
  for (const x of [308, 765, 1219]) hole(x, 160, x + 434, 274, 9);
  const main = new THREE.Path();
  [[103, 303], [1797, 303], [1797, 840], [1475, 840], [1475, 733], [1427, 733], [1427, 840], [103, 840]].forEach(([x, y], i) => main[i ? 'lineTo' : 'moveTo'](...pt(x, y)));
  main.closePath(); top.holes.push(main);
  const plate = slope(extrude(top, 2.6, 0.4), -2.6);
  // the switch that sticks out of the back
  const nub = slope(extrude(rounded(new THREE.Shape(), 598, 98, 672, 122, 6), 3.4, 0.7), -9);
  return [tray, plate, nub];
}

const flush = (x0, y0, x1, y1, r, up) => slope(extrude(rounded(new THREE.Shape(), x0, y0, x1, y1, r), 0.5, 0.1), up - 0.35);

function knob(metal, white) {
  const R = 66 / PX, turn = (profile, ribs = 0) => {
    const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 240);
    if (ribs) {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), k = 1 - 0.009 * (Math.round((Math.atan2(z, x) / (2 * Math.PI) + 1) * 240) % 2);
        p.setXYZ(i, x * k, p.getY(i), z * k);
      }
      g.computeVertexNormals();
    }
    return g;
  };
  const place = g => g.translate(X(1750), high(Z(203)) - 1, Z(203));
  const H = 9.4;
  const side = turn([[R - 0.2, 0.4], [R, 1], [R, H - 2.2]], 1);
  const lip = turn([[R, H - 2.2], [R - 0.08, H - 1], [R - 0.5, H - 0.25], [R - 1.2, H], [R - 2.9, H], [R - 3.3, H - 0.35], [R - 3.5, H - 0.9]]);
  const face = turn([[R - 3.5, H - 0.9], [R - 3.8, H - 0.45], [R - 4.6, H - 0.3], [0.001, H - 0.15]]);
  return [merge([place(side), place(lip)], metal), merge([place(face)], white)];
}

export function buildKeyboard(envMap) {
  const map = canvasTexture(Math.round((CASE[2] - CASE[0]) * S), Math.round((CASE[3] - CASE[1]) * S), print, true, 2048);   // its legends are read close up
  map.anisotropy = 16;
  // PBT caps, a moulded case with a little gloss to it, and a turned aluminium knob
  const caps = filmic(new THREE.MeshPhysicalMaterial({ map, vertexColors: true, color: 0xe4e4e4, roughness: 0.42, specularIntensity: 0.8, envMap, envMapIntensity: 0.6 }));
  const shellMat = filmic(new THREE.MeshPhysicalMaterial({ color: 0xcfcdc8, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.08, envMap, envMapIntensity: 0.7 }));
  const metal = filmic(new THREE.MeshPhysicalMaterial({ color: 0xd4d6da, metalness: 1, roughness: 0.2, envMap, envMapIntensity: 1.15, side: THREE.DoubleSide }));
  const dark = new THREE.MeshPhysicalMaterial({ color: 0x07080a, roughness: 0.25, clearcoat: 1, envMap, envMapIntensity: 0.8 });
  const floor = new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: 0.8, envMap, envMapIntensity: 0.15 });

  // the plate the switches are in, black between the keys
  const floors = [[102, 162, 218, 272], [310, 162, 740, 272], [767, 162, 1197, 272], [1221, 162, 1651, 272], [106, 306, 1794, 730], [106, 730, 1426, 837], [1476, 730, 1794, 837]]
    .map(r => flush(...r, 4, -2));

  // little light gets down between the caps
  const tops = merge(KEYS.flatMap(cap), caps), p = tops.geometry.attributes.position, shade = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) shade.fill(0.08 + 0.92 * THREE.MathUtils.smoothstep(p.getY(i) - high(p.getZ(i)) + SEAT, -1.5, 7.2), i * 3, i * 3 + 3);
  tops.geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));

  const inner = new THREE.Group();
  inner.add(
    tops,
    merge(caseParts(), shellMat),
    merge(floors, floor),
    merge([flush(259, 170, 270, 262, 5, 0.25), flush(86, 560, 95, 581, 4, 0.25)], dark),   // the light bar and the lamp
    ...knob(metal, shellMat),
  );
  inner.children.forEach(m => { m.castShadow = m.receiveShadow = true; });
  inner.scale.setScalar(0.001);
  return new THREE.Group().add(inner);
}

export const SIZE = { w: (CASE[2] - CASE[0]) / PX / 1000, d: (CASE[3] - CASE[1]) / PX / 1000 };

/** The soft dark under it: its own outline, blurred. */
export function underKeyboard() {
  const M = 0.03, k = 1500;
  const map = canvasTexture(Math.round((SIZE.w + 2 * M) * k), Math.round((SIZE.d + 2 * M) * k), (g, w, h) => {
    // drawn off the canvas so that only its blurred shadow lands on it
    g.shadowColor = '#000'; g.shadowBlur = 0.014 * k; g.shadowOffsetX = w;
    g.beginPath(); g.roundRect(M * k - w, M * k, SIZE.w * k, SIZE.d * k, 0.008 * k); g.fill();
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(SIZE.w + 2 * M, SIZE.d + 2 * M).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, color: 0x000000, transparent: true, opacity: 0.8, depthWrite: false }));
  m.renderOrder = 1;
  m.rotation.order = 'YXZ';
  return m;
}
