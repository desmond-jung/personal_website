import * as THREE from 'three';
import { merge } from './kit.js';
import { LINES, WIDE, THICK } from './wordmark.js';

/* Oracle's round glass tower by the lagoon at Redwood Shores, after photos: an original model built here in code.
   Model space: the tower's radius is 1, its top is at y = 0 and it goes down from there; its front faces +z. */

const FLOOR = 0.27, FLOORS = 17, H = FLOOR * FLOORS, CAP = 0.15;
const SIGN = { h: 0.135, y: -CAP - 0.066, out: 0.06, deep: 0.03, turn: -0.1 };

/** The sign: every stroke a bar with a front, a back and sides, bent round the glass. */
function sign() {
  const pos = [], put = (...q) => pos.push(...q.flat());
  const bend = (x, y, out) => { const a = (x - WIDE / 2) * SIGN.h + SIGN.turn, r = 1 + out; return [r * Math.sin(a), SIGN.y - y * SIGN.h, r * Math.cos(a)]; };
  const quad = (a, b, c, d) => put(a, b, c, b, d, c);
  for (const line of LINES) {
    const n = line.length, rows = line.map(([x, y], i) => {
      const dir = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
      const before = dir(line[Math.max(0, i - 1)], line[Math.max(1, i)]), after = dir(line[Math.min(n - 2, i)], line[Math.min(n - 1, i + 1)]);
      let nx = -(before[1] + after[1]), ny = before[0] + after[0]; const l = Math.hypot(nx, ny); nx /= l; ny /= l;
      const k = THICK / 2 / Math.max(0.4, nx * -before[1] + ny * before[0]);                // mitred corners
      return [1, -1].flatMap(s => [SIGN.out + SIGN.deep, SIGN.out].map(o => bend(x + s * nx * k, y + s * ny * k, o)));
    });
    for (let i = 0; i + 1 < n; i++) {
      const [a, b, c, d] = rows[i], [e, f, g, h] = rows[i + 1];
      quad(a, c, e, g); quad(b, a, f, e); quad(c, d, g, h);
    }
    const s = rows[0], e = rows[n - 1]; quad(s[0], s[1], s[2], s[3]); quad(e[0], e[2], e[1], e[3]);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.computeVertexNormals();
  return g;
}

export function buildTower({ mat }) {
  // Glass in tall panes: each catches the light a little differently, and here and there somebody's still working.
  const panes = across => `
    { float fl = (vAt.y + ${CAP.toFixed(3)}) / ${FLOOR.toFixed(3)}, at = ${across}; vec2 id = vec2(floor(at), floor(fl));
      float r = h3(vec3(id.x, id.y, 1.7)), f = fract(fl);
      float px = fwidth(at), line = 1.0 - smoothstep(0.022, 0.022 + px * 1.5, abs(fract(at + 0.5) - 0.5));
      // each pane sits a hair out of true, so each mirrors a slightly different piece of the evening
      vec3 N = normalize((vec4(normal, 0.0) * viewMatrix).xyz), eye = normalize(cameraPosition - vWorld);
      vec3 lean = vec3(h3(vec3(id, 3.1)), h3(vec3(id, 7.7)), h3(vec3(id, 1.3))) - 0.5;
      vec3 R = reflect(-eye, normalize(N + lean * 0.11 + 0.012 * sin(vec3(at, fl, at) * 5.0)));
      vec3 sky = mix(vec3(0.17, 0.27, 0.47), vec3(0.006, 0.028, 0.115), smoothstep(-0.12, 0.5, R.y));
      float cloud = smoothstep(0.46, 0.78, n3(R * vec3(2.6, 7.0, 2.6) + 4.0) * 0.65 + n3(R * vec3(8.0, 19.0, 8.0)) * 0.35);
      sky += cloud * vec3(0.2, 0.2, 0.27) * smoothstep(-0.2, 0.15, R.y);
      sky += vec3(0.55, 0.27, 0.11) * exp(-pow((R.y + 0.09) * 13.0, 2.0)) * smoothstep(-0.2, 0.9, R.x);                    // the last of the sunset
      float trees = smoothstep(0.012, -0.012, R.y + 0.2 - 0.12 * n3(vec3(atan(R.x, R.z) * 17.0, R.y * 6.0, 0.0)));
      sky = mix(sky, vec3(0.003, 0.007, 0.011), trees);
      float gleam = 0.3 + 0.7 * pow(1.0 - max(dot(N, eye), 0.0), 3.0);
      outgoingLight = outgoingLight * 0.55 + sky * (0.5 + 0.9 * gleam) * (0.7 + 0.6 * r);
      // behind some of the glass the lights are still on: ceiling strips, and someone's blinds
      float in_ = step(0.8, h3(vec3(floor(id.x / 3.0), id.y, 9.3))) * step(0.3, r) * step(id.y, -2.0);
      float strip = smoothstep(0.56, 0.62, f) * smoothstep(0.76, 0.7, f), room = smoothstep(0.05, 0.9, f);
      outgoingLight += in_ * (vec3(0.5, 0.4, 0.25) * strip + vec3(0.075, 0.062, 0.046) * room * (0.6 + 0.8 * h3(vec3(floor(at * 3.0), id.y, 2.0))));
      outgoingLight *= 1.0 - 0.62 * smoothstep(0.7, 0.93, f);                              // in the shade of the ledge above
      float transom = 1.0 - smoothstep(0.008, 0.008 + fwidth(fl) * 1.5, abs(f - 0.3));
      float frame = max(line, transom) * (1.0 - smoothstep(0.2, 0.7, px));
      outgoingLight = mix(outgoingLight, vec3(0.03, 0.036, 0.048) + 0.12 * gleam * sky, frame); }`;
  const halo = `
    { float a = atan(vAt.x, vAt.z) - ${SIGN.turn.toFixed(3)};                                  // the sign lights the glass behind it
      vec2 d = max(abs(vec2(a, vAt.y - ${(SIGN.y - SIGN.h / 2).toFixed(4)})) - vec2(${(WIDE * SIGN.h / 2).toFixed(4)}, ${(SIGN.h / 2).toFixed(4)}) * 0.8, 0.0);
      outgoingLight += vec3(0.05, 0.09, 0.19) * exp(-dot(d, d) * 150.0) * step(0.0, vAt.z) * 0.8; }`;
  const glassy = { color: 0x07224f, metalness: 0.55, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03 };
  const M = {
    round: mat(glassy, panes('(atan(vAt.x, vAt.z) / 6.2831853 + 0.5) * 72.0') + halo),
    flat: mat(glassy, panes('(vAt.x + vAt.z) / 0.0873')),
    band: mat({ color: 0xdfe1e4, metalness: 0.55, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.1 }, `
      { float grime = n3(vAt * vec3(26.0, 90.0, 26.0)) * 0.6 + n3(vAt * 7.0) * 0.4, joint = fract(atan(vAt.x, vAt.z) * 11.4592);
        vec3 N = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        outgoingLight *= (0.7 + 0.55 * grime) * (1.0 - 0.6 * smoothstep(0.0, -0.8, N.y)) * (1.0 - 0.5 * step(0.975, joint)); }`),
    plant: mat({ color: 0x6b717c, metalness: 0.7, roughness: 0.4 }),
    sign: mat({ color: 0xf2f4f7, metalness: 0, roughness: 0.45, side: THREE.DoubleSide }, 'outgoingLight = outgoingLight * 0.5 + vec3(0.62, 0.66, 0.72) * smoothstep(0.02, 0.075, length(vAt.xz) - 1.0);'),
    roof: mat({ color: 0x0a0c11, metalness: 0, roughness: 0.8 }),
  };
  const g = new THREE.Group(), bands = [];
  g.add(merge([new THREE.CylinderGeometry(1, 1, H, 192, 1, true).translate(0, -H / 2, 0)], M.round));
  g.add(merge([new THREE.CircleGeometry(0.998, 96).rotateX(-Math.PI / 2).translate(0, -0.01, 0)], M.roof));
  bands.push(new THREE.TorusGeometry(1.0, 0.009, 10, 192).rotateX(Math.PI / 2));
  for (let i = 0; i < FLOORS; i++) bands.push(new THREE.TorusGeometry(1.01, 0.019, 14, 192).rotateX(Math.PI / 2).translate(0, -CAP - i * FLOOR, 0));
  // the long slab behind it, to one side
  const top = -CAP - FLOOR, slab = (w, h, d, y) => new THREE.BoxGeometry(w, h, d).translate(-0.95, y, -1.5);
  for (let y = top; y > -H; y -= FLOOR) bands.push(slab(1.39, 0.036, 2.24, y));
  g.add(merge([slab(1.35, H + top, 2.2, (top - H) / 2)], M.flat), merge(bands, M.band));
  g.add(merge([sign()], M.sign));
  // what's on the roof: plant rooms, ducts and a mast
  const roof = [new THREE.BoxGeometry(0.5, 0.09, 0.34).translate(-0.2, 0.035, -0.15), new THREE.BoxGeometry(0.24, 0.13, 0.22).translate(0.34, 0.055, -0.3),
    new THREE.CylinderGeometry(0.11, 0.11, 0.07, 32).translate(0.3, 0.025, 0.22), new THREE.CylinderGeometry(0.006, 0.01, 0.34, 8).translate(0.36, 0.28, -0.32)];
  for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; roof.push(new THREE.CylinderGeometry(0.004, 0.004, 0.055, 6).translate(Math.sin(a) * 0.975, 0.025, Math.cos(a) * 0.975)); }
  roof.push(new THREE.TorusGeometry(0.975, 0.004, 6, 160).rotateX(Math.PI / 2).translate(0, 0.052, 0));
  g.add(merge(roof, M.plant));
  return g;
}
