import * as THREE from 'three';
import { canvasTexture, merge, turned } from './kit.js';
import { filmic } from './shine.js';

/* A can of Coke that rolls in along the back of the desk and comes to rest beside the laptop. Metres, lying along z with its lid at +z. */

const R = 0.0331;
// the script, 615 × 193 (the lettering is from the 1880s, long out of copyright; it's still a trademark of The Coca-Cola Company)
const SCRIPT = 'M430.88,14.81s-11.53,4.59-24.94,19.37S384.72,65.58,390.5,70c2.22,1.68,7.34,2,16.63-6.4a73.4,73.4,0,0,0,19.66-27.26c6-14.63,4.09-21.35,4.09-21.51M504.27,41.4c-14.9-7.64-25.79-17-37.12-22.79-10.81-5.55-17.8-7.87-26.54-6.7a27.08,27.08,0,0,0-3.6.9S441.51,28.18,423.6,54C405.46,80.18,389,80,384.32,72.81c-4.9-7.59,1.43-23.06,12-36.83,11.07-14.4,30.51-26.34,30.51-26.34s-6.2-3.79-21.42,4.84C390.56,22.86,365,42.86,341.28,76.59s-28.42,52.29-31.82,66.9-.31,30.26,15.89,30.26,35.06-24.71,40.38-33.3c9.89-16,16.34-40.54,2.88-37.17-6.63,1.66-12,9-15.39,16.07a68.75,68.75,0,0,0-4.88,14.2,56,56,0,0,0-13.13,7.64,97.09,97.09,0,0,0-12.46,11s.06-11.68,9.37-30.58,26.4-27.53,36.08-28.34c8.72-.7,20.07,6.7,10.45,34s-38,60.49-67.81,60.9c-27.51.38-45.51-34.73-7.22-96C346,24.48,395.71,3.71,411.85,1.4s21.39,4.81,21.39,4.81a69.43,69.43,0,0,1,30.69-5.06C483.64,2.48,498.88,16.43,519,26.23c-5.23,5-10.22,10.25-14.72,15.17m88.54-22.79c-13.66,8.76-32.56,16.7-50.72,15-4.6,4.75-9.52,10.25-14.45,16.25,31.49,6.23,59.08-13.28,73.75-29.89A97.91,97.91,0,0,0,615.08.3a122.82,122.82,0,0,1-22.27,18.31m-41.93,88.72a6.86,6.86,0,0,0,.58-1.31,3.18,3.18,0,0,0-2.89-2.76c-3-.14-7.09.43-17.82,12.31a161.54,161.54,0,0,0-22.81,32.36c-6.14,11.22-8.63,19.58-5.1,21.74a5.09,5.09,0,0,0,3.72.38c2.39-.57,5.1-2.81,9.22-7.58,1.93-2.24,4.07-5.41,6.63-8.92,7.1-9.66,24.94-40.07,28.47-46.22M439.42,120.25c1.79-4.68,4.07-13.87-.67-17.48-5.09-3.83-18.07,5.16-18.14,14.38-.09,9.44,9.14,13.71,11.35,14.31,1.26.34,1.7.29,2.31-.72a84.17,84.17,0,0,0,5.15-10.49m-9.82,17.17a39.24,39.24,0,0,1-8.92-5.69A28.6,28.6,0,0,1,414,123.6c-.18-.3-.36-.07-.56.2s-1,1-7.92,11.14-17.55,31.15-7.93,34.73c6.16,2.29,16.41-8.5,22-15.65a133.53,133.53,0,0,0,10.33-15.72c.29-.61,0-.75-.31-.88m109.12,24.27c-2.61,4.18-5.59,12.2,3,7.21,10.51-6.07,25.48-28.78,25.48-28.78H574a227.6,227.6,0,0,1-20.58,27c-10.65,11.8-23.64,22.52-32.79,21.46-10.69-1.25-7.34-15.28-7.34-15.28S498,189.58,487.42,188.41c-14.29-1.58-9.93-19.24-9.93-19.24S461.33,189,450.32,188.39c-17.26-1-12.92-22-8.12-36.79,2.57-7.91,4.95-14.12,4.95-14.12s-1.71.45-5.39,1c-1.92.27-5.42.47-5.42.47s-7.19,12.68-12.94,20.3-30.19,33.89-44.57,28.63c-13.3-4.86-8.9-25.22-1.16-41.4,11.3-23.59,43.08-57.48,61.41-53,19,4.61.43,39.28.43,39.28s0,.13.2.22c.38.14,1.37.25,3.66-.2a41.13,41.13,0,0,0,6.95-2.07s19.1-40,40.2-66.17S553.71-6.7,570.23,4.2c4,2.68,2.2,11.91-3.24,23.11a74.1,74.1,0,0,1-7.46,2c3.64-6.61,6.05-12.18,6.77-16.07,2.49-13.52-29.08,15-51.64,45.64a425.28,425.28,0,0,0-36.1,58.43A98.92,98.92,0,0,0,490.2,109a333.22,333.22,0,0,0,28.64-26.74,311.87,311.87,0,0,0,24.38-28.14,66.14,66.14,0,0,0,7.17-.74,308.92,308.92,0,0,1-26.9,31.78c-9,9.1-18.74,18.89-27.2,26a226.54,226.54,0,0,1-23.86,17.73s-19.73,39.79-9,42.34c6.31,1.52,18.77-17.67,18.77-17.67s16.26-24.81,26.06-36c13.37-15.2,24.88-24,36.38-24.16,6.7-.12,10.65,7,10.65,7l3.15-4.88h19.4s-36.23,61.48-39.13,66.11M592.81,18.61c-13.66,8.76-32.56,16.7-50.72,15-4.6,4.75-9.52,10.25-14.45,16.25,31.49,6.23,59.08-13.28,73.75-29.89A97.91,97.91,0,0,0,615.08.3a122.82,122.82,0,0,1-22.27,18.31M320.36,48.77H301.91L291.48,65.62l18.45,0ZM233,107.12c7.85-10.76,29.51-48.47,29.51-48.47a3.17,3.17,0,0,0-2.88-2.76c-3-.14-8,.87-17.93,13.3s-17.64,22.32-23.26,32.61c-6.16,11.23-8.85,19.15-5.31,21.3a5.26,5.26,0,0,0,3.71.38c2.3-.58,5.31-2.89,9.44-7.64,1.94-2.22,4.14-5.21,6.72-8.72m-99-51c-5.1-3.85-18.07,5.16-18.14,14.36-.08,9.45,11.67,12.34,13.19,12.41a2.31,2.31,0,0,0,1.29-.27,1.54,1.54,0,0,0,.62-.68,89.27,89.27,0,0,0,3.72-8.34c1.79-4.68,4.06-13.87-.68-17.48m-7.69,32.53a43,43,0,0,1-10-4.6,20.82,20.82,0,0,1-7.14-7.91c-.18-.3-.38-.07-.56.2s-1.22,1.57-8.16,11.75-17.22,31-7.59,34.58C99,125,109.37,114.12,115,107a185.55,185.55,0,0,0,11.66-17.46c.23-.61,0-.75-.34-.86M277,94.92h6.76s-33.87,49-53,46.72c-10.68-1.25-7.51-14.43-7.51-14.43s-15,17.56-28.78,14c-12.5-3.21-4.43-24-4.43-24-1.42.57-28.47,31.06-47.48,23.75-19.89-7.68-9.56-33.21-5.78-40.89,3.21-6.47,6.76-12.77,6.76-12.77s-3.05.86-5,1.3-4.77,1-4.77,1-9.41,15.29-15.16,22.92-30.19,33.85-44.59,28.63-10.83-25.37-2.74-41.37c13.12-25.95,44.25-57.84,63-53,18.94,4.83,3.26,35.55,3.26,35.55s3.77.49,12.8-5.67c13-8.87,30.16-32.73,48.74-29.93C207.84,48.05,216,57,204.84,74c-3.56,5.46-9.53,10.34-14.1,5.51-2.85-3-.36-8.47,2.63-12.21a11.7,11.7,0,0,1,10-4.58s3.07-7-4.74-6.9c-6.32.12-22.32,14.85-31.35,29.73-8.28,13.66-20.83,36.93-8.23,42,11.55,4.66,33.53-21.43,43.71-35.1S236.14,47.8,255.6,46.56c6.7-.44,10.69,5.67,10.69,5.67l2.25-3.56H288s-36.65,61.16-39.51,65.79c-2.25,3.62-5.24,11.76,3,7.2S277,94.92,277,94.92m-10.59,98a80.59,80.59,0,0,0-48.9-14.27,30,30,0,0,0-23.86,12.93c-7.42-12.95-22.09-20.9-44.77-20.72-36.65.42-73,17.32-101.8,17.3C19.48,188.16-.65,170.81,0,140,1.21,85.93,46.9,37.24,81,15.33,100.66,2.74,117.1-1,127.85.21c7.84.87,17.27,9.93,11.32,23.28C130.43,43,118.36,41.4,118.81,32.07c.25-6.07,4.29-9.89,7.33-12,1.93-1.33,5.34-1.71,7.12-1.75,1.73-1.46,3-12.14-11-8.63S91.26,27,75.12,44.83,33.85,96.36,27.64,131.75c-2.9,16.41-1,46.34,37.91,46,33-.27,81.64-22,126.34-21.55,17.35.17,32.45,4.85,44.22,12.11,11.56,7.12,25.42,17.52,30.34,24.62';

const W = 2048, H = 1054, MM = H / 107;                                        // the wrap: once round across, from its base up to its lid
const SILVER = '#dfe1e2';

/** The printing. `ink` picks what it's for: the colours, or (blue) where bare metal shows through and (green) how rough it is. */
function wrap(g, ink) {
  const red = ink ? ink.red : '#d8000f', white = ink ? ink.white : '#f4f2ee';
  g.fillStyle = red; g.fillRect(0, 0, W, H);
  const script = new Path2D(SCRIPT);
  for (const at of [0.25, 0.75]) {
    g.save();
    g.translate(at * W, H * 0.5); g.rotate(Math.PI / 2);
    g.fillStyle = white;
    g.save(); g.scale(88 * MM / 615, 88 * MM / 615); g.translate(-307.5, -108); g.fill(script); g.restore();
    const ribbon = (dy, thick, color) => {
      g.fillStyle = color; g.beginPath();
      g.moveTo(-60 * MM, (21 + dy) * MM); g.bezierCurveTo(-25 * MM, (12 + dy) * MM, 5 * MM, (31 + dy) * MM, 60 * MM, (19 + dy) * MM);
      g.lineTo(60 * MM, (19 + dy + thick) * MM); g.bezierCurveTo(8 * MM, (31 + dy + thick * 1.6) * MM, -22 * MM, (12 + dy + thick * 1.4) * MM, -60 * MM, (21 + dy + thick) * MM); g.fill();
    };
    ribbon(0, 2.4, white); ribbon(3.6, 0.7, ink ? ink.metal : SILVER);
    g.restore();
  }
  // the small print, on the two sides between
  g.save(); g.translate(0.5 * W, H * 0.5); g.rotate(Math.PI / 2); g.fillStyle = white; g.textAlign = 'left';
  g.fillRect(14 * MM, -8 * MM, 28 * MM, 16 * MM);
  g.fillStyle = ink ? ink.white : '#141414';
  for (let x = 16, k = 0; x < 40; k++) { const w = [0.35, 0.7, 0.35, 1.05, 0.5][(k * 7) % 5]; g.fillRect(x * MM, -6.5 * MM, w * MM, 11.5 * MM); x += w + [0.4, 0.75, 0.35][(k * 5) % 3]; }
  g.fillStyle = white; g.font = `700 ${4.6 * MM}px "Inter Tight", sans-serif`;
  g.fillText('12 FL OZ (355 mL)', -44 * MM, -5 * MM);
  g.font = `500 ${1.9 * MM}px "Inter Tight", sans-serif`;
  ['CARBONATED WATER, HIGH FRUCTOSE CORN SYRUP,', 'CARAMEL COLOR, PHOSPHORIC ACID,', 'NATURAL FLAVORS, CAFFEINE.', 'PLEASE RECYCLE'].forEach((t, k) => g.fillText(t, -44 * MM, (-0.5 + k * 2.7) * MM));
  g.restore();
}

/** Which way the surface faces: the faint unevenness of thin metal, and a cold can's beads of water. `wet` is told where they are. */
function beads(wet) {
  const px = new Uint8ClampedArray(W * H * 4), put = (x, y, nx, ny) => {
    const k = (y * W + ((x % W) + W) % W) * 4, l = 1 / Math.hypot(nx, ny, 1);
    px[k] = 127.5 + 127.5 * nx * l; px[k + 1] = 127.5 + 127.5 * ny * l; px[k + 2] = 127.5 + 127.5 * l; px[k + 3] = 255;
  };
  const T = Math.PI * 2 / W;
  for (let y = 0; y < H; y++) {
    const a = 0.011 * Math.sin(y * 0.013 + 1), b = 0.006 * Math.sin(y * 0.031);
    for (let x = 0; x < W; x++) put(x, y, a * Math.sin(x * T * 5 + y * 0.004) + b * Math.sin(x * T * 13 + 2), 0.005 * Math.sin(x * T * 4 + y * 0.011));
  }
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let n = 0; n < 1500; n++) {
    const big = rnd() < 0.09, r = (big ? 0.8 + 0.75 * rnd() : 0.16 + 0.42 * rnd() * rnd()) * MM, long = big ? 1 + 0.35 * rnd() : 1;
    const cx = rnd() * W, cy = r * 2 + rnd() * (H - r * 4), steep = 0.85 + 0.5 * rnd();
    wet(cx, cy, r, long);
    for (let y = Math.ceil(cy - r); y <= cy + r; y++) for (let x = Math.ceil(cx - r * long); x <= cx + r * long; x++) {
      const u = (x - cx) / (r * long), v = (y - cy) / r, q = u * u + v * v;
      if (q < 1) { const k = steep / Math.sqrt(1.12 - q * 0.92); put(x, y, u * k, -v * k); }
    }
  }
  const t = canvasTexture(W, H, g => g.putImageData(new ImageData(px, W, H), 0, 0));
  return t;
}

/** The pull tab, seen from above: a rounded plate with a finger hole, lying over the opening. */
function tabShape() {
  const s = new THREE.Shape();
  s.moveTo(-5.6, -3); s.bezierCurveTo(-5.6, -8.4, 5.6, -8.4, 5.6, -3);
  s.bezierCurveTo(5.9, 2, 7.6, 5, 7.6, 9); s.bezierCurveTo(7.6, 17.6, -7.6, 17.6, -7.6, 9); s.bezierCurveTo(-7.6, 5, -5.9, 2, -5.6, -3);
  const hole = new THREE.Path(); hole.absellipse(0, 9.6, 5, 3.9, 0, Math.PI * 2, true); s.holes.push(hole);
  const slot = new THREE.Path(); slot.absellipse(0, -0.2, 3.6, 2.7, 0, Math.PI * 2, true); s.holes.push(slot);
  return new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelThickness: 0.42, bevelSize: 0.42, bevelSegments: 5, curveSegments: 28 });
}

export function buildCan(envMap) {
  const drops = [], normalMap = beads((...d) => drops.push(d));
  const map = canvasTexture(W, H, g => wrap(g), true);
  const surface = canvasTexture(W, H, g => {                                   // green: rough, blue: metal
    wrap(g, { red: 'rgb(0,70,165)', white: 'rgb(0,96,30)', metal: 'rgb(0,66,255)' });
    g.fillStyle = 'rgb(0,26,120)';
    for (const [x, y, r, long] of drops) { g.beginPath(); g.ellipse(x, y, r * long, r, 0, 0, 7); g.fill(); }
  });
  for (const t of [map, surface, normalMap]) { t.wrapS = THREE.RepeatWrapping; t.anisotropy = 16; }
  // translucent red ink on aluminium, under a coat of lacquer
  const paint = filmic(new THREE.MeshPhysicalMaterial({
    envMap, envMapIntensity: 1.15, map, metalnessMap: surface, metalness: 1, roughnessMap: surface, roughness: 1,
    normalMap, clearcoat: 1, clearcoatRoughness: 0.045, clearcoatNormalMap: normalMap,
  }));
  const metal = filmic(new THREE.MeshPhysicalMaterial({ envMap, envMapIntensity: 1.1, color: 0xc9ccd0, metalness: 1, roughness: 0.23, anisotropy: 0.55, side: THREE.DoubleSide }));
  const smooth = (pts, n) => new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))).getPoints(n).map(q => [q.x, q.y]);
  const body = turned([...smooth([[-0.0515, 0.0318], [-0.0495, 0.0327], [-0.047, R]], 10), ...smooth([[0.042, R], [0.0455, 0.0327], [0.049, 0.0312], [0.0525, 0.0292], [0.0555, 0.0274]], 22)], 128);
  const p = body.attributes.position, uv = body.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, (p.getZ(i) + 0.0515) / 0.107);
  const base = smooth([[-0.0515, 0.0318], [-0.056, 0.0285], [-0.0595, 0.0252], [-0.0611, 0.0238], [-0.0605, 0.0222], [-0.055, 0.0205], [-0.052, 0.013], [-0.051, 0]], 48);
  const lid = [...smooth([[0.0555, 0.0274], [0.0568, 0.027], [0.0578, 0.0279], [0.0592, 0.0283], [0.0605, 0.0281], [0.0611, 0.0274], [0.0606, 0.0266]], 26),
    ...smooth([[0.0595, 0.0262], [0.0565, 0.0252], [0.0548, 0.0246], [0.0545, 0.0238], [0.0552, 0.0231], [0.0572, 0.0228], [0.0577, 0.0221], [0.0577, 0.02]], 34), [0.0577, 0]];
  const mm = g => g.scale(0.001, 0.001, 0.001);
  const ends = [
    turned(base, 96), turned(lid, 96),
    mm(tabShape().translate(0, 0, 58.9)),
    mm(new THREE.SphereGeometry(2.5, 24, 12).scale(1, 1, 0.42).translate(0, -0.2, 58.5)),                              // the rivet
    mm(new THREE.TorusGeometry(8.4, 0.38, 8, 64).scale(0.92, 1.02, 1).translate(0, -10.4, 57.7)),                      // the opening's edge
    mm(new THREE.TorusGeometry(19.2, 0.3, 8, 96).translate(0, 0, 57.6)),                                               // and the panel's
  ];
  const can = new THREE.Group();
  can.add(merge([body], paint), merge(ends, metal));
  can.children.forEach(m => { m.castShadow = m.receiveShadow = true; });
  can.rotation.order = 'YXZ';
  return can;
}

/** The can, with roll(t) to put it where it is t seconds after being thrown. `rest`: where it stops, and which way up. */
export function createCan(envMap, deskY, rest) {
  const can = buildCan(envMap), FAR = 1.28, TIME = 2.9, TURN = 0.6, STEPS = 160;
  const AIR = 0.62, FAST = 2 * FAR / TIME, HOP = 0.17;                         // it's in the air this long first, and hops once when it lands
  // it runs straight along the table, then swings round as it slows; worked out backwards from where it stops
  const heading = s => TURN * Math.pow(s / FAR, 5);
  const path = [[rest.x, rest.z]];
  for (let i = STEPS; i > 0; i--) {
    const h = heading((i - 0.5) / STEPS * FAR), [x, z] = path[0], d = FAR / STEPS;
    path.unshift([x - Math.cos(h) * d, z - Math.sin(h) * d]);
  }
  can.up = 0;
  can.roll = begun => {
    const t = begun - AIR, fall = Math.max(0, -t), hop = Math.max(0, Math.min(1, t / HOP));
    can.up = fall * (2.6 - 4.9 * fall) + 0.02 * Math.sin(hop * Math.PI);
    const k = Math.min(1, Math.max(0, t / TIME)), after = t - TIME * 0.93;
    let s = FAR * (1 - (1 - k) * (1 - k));                                     // slowing evenly
    if (after > 0) s -= 0.007 * Math.sin(after * 8) * Math.exp(-after * 3.4) * Math.min(1, after * 6);   // and rocking back as what's inside settles
    s = Math.min(FAR, s) - fall * FAST;
    const i = Math.max(0, Math.min(STEPS - 1, Math.floor(s / FAR * STEPS))), f = s / FAR * STEPS - i;
    can.visible = begun > 0;
    can.position.set(path[i][0] + (path[i + 1][0] - path[i][0]) * f, deskY + R + can.up, path[i][1] + (path[i + 1][1] - path[i][1]) * f);
    can.rotation.set(0, -heading(Math.max(0, s)), rest.roll + (FAR - s) / R);
  };
  can.END = AIR + TIME + 1.1;
  return can;
}
