import * as THREE from 'three';

// one jigsaw edge in (along, out) units; "out" is scaled by the tab sign and depth
const TAB = [
  ['L', 0.37, 0],
  ['C', 0.43, 0, 0.44, 0.06, 0.40, 0.10],
  ['C', 0.34, 0.18, 0.41, 0.30, 0.50, 0.30],
  ['C', 0.59, 0.30, 0.66, 0.18, 0.60, 0.10],
  ['C', 0.56, 0.06, 0.57, 0, 0.63, 0],
  ['L', 1, 0],
];

function edge(shape, ax, ay, bx, by, sign, depth) {
  if (!sign) { shape.lineTo(bx, by); return; }
  const dx = bx - ax, dy = by - ay;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len, ny = dx / len;            // outward normal (shape is drawn clockwise, y up)
  const P = (u, v) => [ax + dx * u + nx * v * sign * depth, ay + dy * u + ny * v * sign * depth];
  for (const seg of TAB) {
    if (seg[0] === 'L') shape.lineTo(...P(seg[1], seg[2]));
    else shape.bezierCurveTo(...P(seg[1], seg[2]), ...P(seg[3], seg[4]), ...P(seg[5], seg[6]));
  }
}

/**
 * Jigsaw piece outline. Origin at the cell's top-left corner, x right, y up (cell spans y = 0..-h).
 * edges = [top, right, bottom, left]: +1 tab sticks out, -1 tab cut in, 0 flat border.
 */
export function jigsawShape(w, h, [top, right, bottom, left], depth = Math.min(w, h)) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  edge(s, 0, 0, w, 0, top, depth);
  edge(s, w, 0, w, -h, right, depth);
  edge(s, w, -h, 0, -h, bottom, depth);
  edge(s, 0, -h, 0, 0, left, depth);
  return s;
}

/** ExtrudeGeometry with caps split into groups: 0 = back, 1 = sides, 2 = front (faces +z). */
export function extrudePiece(shape, opts) {
  const geo = new THREE.ExtrudeGeometry(shape, opts);
  const caps = geo.groups.find(g => g.materialIndex === 0);
  const half = caps.count / 2;
  geo.groups = geo.groups.filter(g => g !== caps);
  geo.addGroup(caps.start, half, 0);
  geo.addGroup(caps.start + half, half, 2);
  return geo;
}
