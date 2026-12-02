import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildFury, BASE_R, HOVER } from './fury.js';

/* The aircraft on the Anduril page. This file has Roadrunner, an original model built here in code after photos,
   and the stage both aircraft share; the other one, Fury, is in fury.js. They're drawn on their own see-through
   canvas so they can pass in front of the page's title.
   Model space: nose towards +z, span along x, top towards +y, about ten units long. */

const { smoothstep, lerp, clamp } = THREE.MathUtils;
const LIME = '#c9dc2e', WHITE = '#d9dcdd', AMBER = 0xf0a21c;

/** Smooth curve through [z, value] pairs, z descending. */
function curve(pairs) {
  return z => {
    if (z >= pairs[0][0]) return pairs[0][1];
    for (let i = 1; i < pairs.length; i++) {
      const [z1, b] = pairs[i], [z0, a] = pairs[i - 1];
      if (z >= z1) {
        const at = k => pairs[clamp(k, 0, pairs.length - 1)];
        const slope = k => { const p = at(k - 1), q = at(k + 1); return (q[1] - p[1]) / (q[0] - p[0]); };
        const h = z1 - z0, t = (z - z0) / h, t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * slope(i - 1) + (3 * t2 - 2 * t3) * b + (t3 - t2) * h * slope(i);
      }
    }
    return pairs[pairs.length - 1][1];
  };
}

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
function bodyGeometry(side) {
  const NX = 260, NZ = 240, pos = [], uv = [], idx = [];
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

/** A turned part along z from [z, radius] pairs, its outside facing out whichever way they're listed. */
const turned = (pairs, seg = 128) => new THREE.LatheGeometry((pairs[0][0] > pairs[pairs.length - 1][0] + 0.01 ? [...pairs].reverse() : pairs).map(([z, r]) => new THREE.Vector2(Math.max(r, 1e-4), z)), seg).rotateX(Math.PI / 2);

/* ---------- surfaces ---------- */
function canvasTexture(w, h, draw, color = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** 2×2 twill, one tile: light and dark tows read as different roughness. */
function weave() {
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
/** Squared-off stencil digits, drawn rather than typed. Origin at the top left, `h` tall. */
function digits(g, text, x, y, h) {
  const w = h * 0.62, lw = h * 0.17, r = h * 0.15;
  g.lineWidth = lw; g.lineJoin = 'miter'; g.lineCap = 'butt';
  for (const ch of text) {
    g.beginPath();
    if (ch === '0') { g.roundRect(x + lw / 2, y + lw / 2, w - lw, h - lw, r); x += w + h * 0.14; }
    else { g.moveTo(x + lw / 2, y); g.lineTo(x + lw / 2, y + h); x += lw + h * 0.16; }
    g.stroke();
  }
}
const hatch = (g, x, y, w, h, n) => { for (let i = 0; i < n; i++) { const s = w / n, a = x + i * s; g.beginPath(); g.moveTo(a + s * 0.5, y); g.lineTo(a + s * 1.05, y); g.lineTo(a + s * 0.55, y + h); g.lineTo(a, y + h); g.fill(); } };

function markings(size, top, mode) {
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
    along(-2.2, -2.72, -Math.PI / 2, () => digits(g, '1000', 0, 0, 0.52 * K));
    if (!top) along(2.2, -0.95, Math.PI / 2, () => digits(g, '1000', 0, 0, 0.52 * K));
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

// Nose up, to the right and a little towards the viewer, its back turned to us and rolled slightly.
const NOSE = new THREE.Vector3(0.74, 0.62, 0.27).normalize();
const UP = new THREE.Vector3(0, 0, 1).addScaledVector(NOSE, -NOSE.z).normalize().applyAxisAngle(NOSE, 0.36);

/** The lights: softboxes in a black room, seen only as reflections. */
function studio(renderer, light) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
  const glow = canvasTexture(128, 128, (g, w, h) => {         // brightest along the middle, like a real softbox
    const d = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = Math.abs(x / 63.5 - 1), v = Math.abs(y / 63.5 - 1); d.data.set([255, 255, 255].map(() => 255 * Math.pow(1 - u * u, 1.3) * Math.pow(1 - v ** 4, 1.5)).concat(255), (y * w + x) * 4); }
    g.putImageData(d, 0, 0);
  });
  light((w, long, at, along, power, color) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, long), new THREE.MeshBasicMaterial({ map: glow, color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.copy(at); m.up.copy(along); m.lookAt(0, 0, 0); s.add(m);
  });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30), new THREE.MeshBasicMaterial({ color: 0x050608, side: THREE.BackSide })));
  const t = pm.fromScene(s, 0.012).texture;
  pm.dispose();
  return t;
}
/** Roadrunner holds still, so each light is placed by where its highlight should run: `turn` is how far around
    the body from its spine, negative towards the upper left. */
function roadLights(box) {
  const eye = new THREE.Vector3(0, 0, 1);
  const strip = (turn, w, long, power, color, lean = 0) => {
    const n = UP.clone().applyAxisAngle(NOSE, -turn).addScaledVector(NOSE, lean).normalize();
    box(w, long, n.clone().multiplyScalar(2 * n.dot(eye)).sub(eye).multiplyScalar(10), NOSE, power, color);
  };
  strip(-0.62, 3.2, 17, 8, 0xeaf1ff);               // the long highlight along the upper left
  strip(0.95, 2.4, 15, 7, 0x8fb0ff);                // a blue edge on the lower right
  strip(-1.2, 1.6, 12, 5, 0xdfe9ff);                // a thin outline on the far side
  strip(0.0, 9, 11, 0.75, 0xc9d6ee, 0.12);          // a dim sheet, enough to read the wings and the weave
}
/** Fury turns, so its lights are simply hung around it and the highlights travel over the body. */
function furyLights(box) {
  const at = (x, y, z) => new THREE.Vector3(x, y, z), X = at(1, 0, 0), Y = at(0, 1, 0);
  box(3, 18, at(1, 9.5, -3), X, 6.5, 0xeaf1ff);     // a long bar overhead
  box(12, 9, at(-5, 8, 6), X, 1.5, 0xd5dff2);       // a dim sheet from the front left
  box(6, 20, at(-1, 1.6, 12), X, 1.25, 0xc8d3e8);   // a low, wide one in front, so the sides and their panel lines read
  box(2.2, 9, at(11, 2.5, -2), Y, 7, 0x8fb0ff);     // blue from the right
  box(1.8, 9, at(-10, 2, -5), Y, 5, 0xdfe9ff);      // a thin edge from behind
}

/* ---------- the whole thing ---------- */
export function createCraft(canvas, { reduceMotion = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
  scene.environment = studio(renderer, roadLights);

  // How much of a surface shows. Roadrunner dissolves into the page towards its tail, wing tips and outline, so it emerges
  // from the dark; Fury turns, so whatever is furthest back or to the left sinks away instead.
  const OUTLINE = 'smoothstep(0.02, 0.5, abs(dot(normalize(vNormal), normalize(vViewPosition))))';
  const ROAD_FADE = `
    float wisp = n3(vAt * 1.1) * 0.65 + n3(vAt * 2.7) * 0.35 - 0.5;
    float fade = smoothstep(-4.9, -0.2, vAt.z + wisp * 2.2);
    fade *= 1.0 - 0.9 * smoothstep(1.7, 3.6, abs(vAt.x) + wisp * 1.1);
    fade *= mix(0.12, 1.0, ${OUTLINE});`;
  const FURY_FADE = `
    vec3 at = (vWorld - uMid) / uSize;
    float wisp = n3(at * 0.7 + 7.0) - 0.5;
    float fade = 1.0 - 0.88 * smoothstep(0.5, 5.0, dot(at, normalize(vec3(-0.6, 0.0, -0.8))) + wisp * 1.6);
    fade *= mix(0.3, 1.0, ${OUTLINE});`;
  // Everything also sinks further into the dark under the words on the left: x is where that starts, y where it ends, in pixels.
  const where = { uMid: { value: new THREE.Vector3() }, uSize: { value: 1 }, uWords: { value: new THREE.Vector2(-2, -1) } };
  function mat(opts, extra = '', paintedOn = false, fade = ROAD_FADE) {
    const m = new THREE.MeshPhysicalMaterial({ ...opts, blending: THREE.NoBlending });
    m.customProgramCacheKey = () => extra + paintedOn + fade;   // these shaders differ only in what's spliced in below
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, where);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vWorld; attribute vec3 aAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = aAt; vWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
      if (paintedOn) sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        float painted = smoothstep(0.05, 0.22, max(diffuseColor.r, diffuseColor.g));   // markings are paint, not bare carbon
        metalnessFactor *= 1.0 - painted; roughnessFactor = mix(roughnessFactor, 0.5, painted);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vAt, vWorld; uniform vec3 uMid; uniform float uSize; uniform vec2 uWords;
          float h3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <opaque_fragment>', `
          ${extra}
          #include <opaque_fragment>`)
        // this canvas lies over the page, so a see-through front surface (drawn unblended) shows the page and not the aircraft's insides
        .replace('#include <dithering_fragment>', `
          ${fade}
          fade *= mix(0.22, 1.0, clamp((gl_FragCoord.x - uWords.x) / (uWords.y - uWords.x), 0.0, 1.0));
          gl_FragColor = vec4(gl_FragColor.rgb * fade, fade);`);
    };
    return m;
  }

  const tows = weave(), bodyTows = tows.clone(); bodyTows.repeat.set(44, 44); tows.repeat.set(28, 8);
  const carbon = { metalness: 0.55, roughness: 0.62, clearcoat: 1, clearcoatRoughness: 0.09 };
  const big = Math.min(3072, renderer.capabilities.maxTextureSize);
  const skin = top => mat({ ...carbon, map: markings(big, top, 'color'), bumpMap: markings(2048, top, 'bump'), bumpScale: 1.05, roughnessMap: bodyTows }, `outgoingLight += painted * diffuseColor.rgb * 0.16;`, true);
  const M = {
    top: skin(true), under: skin(false),
    tube: mat({ ...carbon, color: 0x0b0c0e, roughnessMap: tows }),
    gloss: mat({ color: 0x08090b, metalness: 0.5, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.04 }),
    fin: mat({ color: 0x0b0c0e, metalness: 0.3, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.35, envMapIntensity: 0.4 }),
    black: mat({ color: 0x040405, metalness: 0.2, roughness: 0.6, side: THREE.DoubleSide }),
    glass: mat({ color: 0x020304, metalness: 0.1, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0, ior: 2.1, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [330, 330] }, `
      { // coated optics: green and violet glints that slide with the view, around a dark pupil
        float f = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), q = vAt.x * 5.0 + vAt.y * 3.0;
        float swirl = n3(vAt * 3.2 + vec3(0.0, 0.0, f * 3.0)), ring = smoothstep(0.1, 0.45, f) * smoothstep(1.0, 0.6, f);
        outgoingLight += ring * (vec3(0.012, 0.062, 0.036) * smoothstep(0.35, 0.8, swirl) + vec3(0.034, 0.014, 0.062) * smoothstep(0.55, 0.2, swirl)) * (0.75 + 0.25 * sin(q + f * 9.0));
        outgoingLight += vec3(0.07, 0.11, 0.2) * pow(f, 5.0);
      }`),
    steel: mat({ color: 0x9a9da2, metalness: 1, roughness: 0.3 }),
    dull: mat({ color: 0x4c5056, metalness: 0.9, roughness: 0.42 }),
    amber: mat({ color: AMBER, metalness: 0.15, roughness: 0.38, clearcoat: 0.8 }),
    lime: mat({ color: 0xa5bd18, metalness: 0, roughness: 0.45, clearcoat: 0.6 }),
    paint: mat({ color: 0xc9cccd, metalness: 0, roughness: 0.5 }),
    hot: mat({ color: 0x6a5a4c, metalness: 1, roughness: 0.34, side: THREE.DoubleSide }),
  };
  const craft = new THREE.Group(), parts = new Map();
  const add = (m, g) => { parts.has(m) ? parts.get(m).push(g) : parts.set(m, [g]); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  /** Something small sitting on the nose section, `a` around it (0 = top), facing outwards. */
  const onTube = (g, a, r, z) => g.translate(0, 0, r).rotateX(-Math.PI / 2).rotateZ(-a).translate(0, 0, z);

  add(M.top, bodyGeometry(1)); add(M.under, bodyGeometry(-1));

  // nose: seeker dome, shoulder, sensor band, amber band, barrel, collar
  const dome = Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI / 2; return [4.5 + 0.5 * Math.cos(a), 0.585 * Math.sin(a)]; });
  add(M.glass, turned(dome));
  add(M.steel, turned([[4.505, 0.58], [4.505, 0.6], [4.48, 0.606], [4.475, 0.6]]));
  add(M.gloss, turned([[4.475, 0.598], [4.465, 0.612], [4.3, 0.648], [4.05, 0.682], [3.8, 0.702], [3.69, 0.708], [3.68, 0.7]]));
  add(M.steel, turned([[3.68, 0.7], [3.675, 0.717], [3.44, 0.72], [3.43, 0.702]]));
  add(M.black, turned([[3.43, 0.7], [3.3, 0.7]]));
  add(M.gloss, turned([[3.41, 0.7], [3.405, 0.716], [3.335, 0.716], [3.33, 0.7]]));
  add(M.amber, turned([[3.3, 0.7], [3.295, 0.722], [3.11, 0.722], [3.105, 0.7]]));
  add(M.tube, turned([[3.105, 0.7], [3.095, 0.718], [2.8, 0.712], [2.4, 0.69], [2.0, 0.655], [1.72, 0.636], [1.71, 0.62]]));
  add(M.dull, turned([[1.71, 0.62], [1.7, 0.634], [1.38, 0.63], [1.36, 0.6]]));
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
    add(M.gloss, turned([[-0.2, 0.2], [0.3, 0.3], [0.8, 0.325], [1.38, 0.318], [1.46, 0.312]], 72).translate(m * 1.1, 0, 0));
    add(M.steel, turned([[1.455, 0.314], [1.478, 0.306], [1.484, 0.293], [1.478, 0.28], [1.45, 0.272]], 72).translate(m * 1.1, 0, 0));
    add(M.hot, turned([[1.455, 0.273], [1.1, 0.262], [0.5, 0.25]], 72).translate(m * 1.1, 0, 0));
    add(M.black, new THREE.CircleGeometry(0.262, 48).translate(m * 1.1, 0, 0.75));
    add(M.dull, turned([[0.98, 0.001], [0.95, 0.04], [0.85, 0.08], [0.76, 0.09]], 32).translate(m * 1.1, 0, 0));
    for (let i = 0; i < 14; i++) add(M.dull, new THREE.BoxGeometry(0.018, 0.19, 0.05).rotateY(0.6).translate(0, 0.165, 0.8).rotateZ(i / 14 * Math.PI * 2).translate(m * 1.1, 0, 0));
    // nozzles
    add(M.hot, turned([[-4.2, 0.3], [-4.7, 0.31], [-5.05, 0.29]], 64).translate(m * 0.34, 0, 0));
    add(M.steel, turned([[-5.05, 0.29], [-5.06, 0.28], [-5.05, 0.272]], 64).translate(m * 0.34, 0, 0));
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
  // struts folded along the belly
  for (const s of [-1]) for (const m of [-1, 1]) {
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(m * 0.2, s * 0.79, 0.1), V(m * 0.22, s * 0.83, -1.2), V(m * 0.24, s * 0.79, -2.5)]), 40, 0.035, 12);
    add(M.dull, tube);
  }

  /** Several pieces of one material as a single mesh. */
  function merge(list, m) {
    list = list.map(g => g.index ? g.toNonIndexed() : g);
    for (const g of list) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const g = mergeGeometries(list);
    g.setAttribute('aAt', g.attributes.position);
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
    return mesh;
  }
  for (const [m, list] of parts) craft.add(merge(list, m));

  const rig = new THREE.Group(); rig.add(craft); scene.add(rig);

  /* ---------- pose ---------- */
  craft.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(UP.clone().cross(NOSE), UP, NOSE));

  /* ---------- Fury and its platform ---------- */
  const TILT = 0.33;                                           // seen from a little above
  const fury = buildFury({ mat, curve, turned, canvasTexture, merge, envMap: studio(renderer, furyLights), fade: FURY_FADE, uWords: where.uWords });
  const deck = new THREE.Group(), hover = new THREE.Group();   // the platform, and the aircraft above it
  deck.add(fury.base); hover.add(fury.craft);
  deck.rotation.x = hover.rotation.x = TILT;
  scene.add(deck, hover);

  /* ---------- the sequence ---------- */
  const SLIDE = 1.9, SPIN = Math.PI * 2 / 26, FACING = -0.86;
  const out = k => 1 - Math.pow(1 - clamp(k, 0, 1), 3.2), away = k => Math.pow(clamp(k, 0, 1), 2.4);
  const rest = V(0, 0, 0), spot = V(0, 0, 0), heading = V(NOSE.x, NOSE.y, 0).normalize(), lift = V(0, 1, 0).applyAxisAngle(V(1, 0, 0), TILT);
  // `t` runs from the moment `shown` (0 Roadrunner, 1 Fury) was asked for; `swap` is whether it replaced the other one
  let shown = 0, swap = false, t = 99, turn = 0, drawn = false, travel = 1, drop = 1, size = 1;
  const length = () => shown ? 3.3 : swap ? 0.7 + SLIDE : SLIDE;
  function place() {
    // Roadrunner slides in from the bottom left along its own heading and holds still; it leaves straight down
    const wait = swap ? 0.7 : 0, inn = shown ? 1 : out((t - wait) / SLIDE), gone = shown ? away(t / 0.9) : 0;
    rig.visible = shown ? t < 0.9 : t >= wait;
    rig.position.copy(rest).addScaledVector(heading, -travel * (1 - inn)); rig.position.y -= drop * gone;
    // the platform comes down first, then Fury settles over it; they leave downwards together
    const deckIn = shown ? out((t - 0.65) / 1.25) : 1, furyIn = shown ? out((t - 1.55) / 1.75) : 1, left = shown ? 0 : away(t / 0.95);
    deck.visible = shown ? t > 0.65 : swap && t < 0.95; hover.visible = shown ? t > 1.55 : swap && t < 0.95;
    deck.position.copy(spot); deck.position.y += drop * (1 - deckIn - left);
    const bob = reduceMotion ? 0 : 0.07 * Math.sin(turn * 3.4);
    hover.position.copy(spot).addScaledVector(lift, (HOVER + bob) * size); hover.position.y += drop * (1 - furyIn - left);
    fury.craft.rotation.y = FACING + turn;
    fury.shade.uSpin.value = fury.craft.rotation.y; fury.shade.uLift.value = 1 - furyIn;
    where.uMid.value.copy(hover.position); where.uSize.value = size;
    drawn = false;
  }

  return {
    /** Compiles everything and draws it once, unseen. */
    async warm() {
      const all = () => { for (const o of [rig, deck, hover]) o.visible = true; };
      all(); await renderer.compileAsync(scene, cam);
      all(); renderer.render(scene, cam);
      renderer.getContext().readPixels(0, 0, 1, 1, 0x1908, 0x1401, new Uint8Array(4));   // wait until it has really been drawn
      renderer.clear(); place();
    },
    show() { shown = 0; swap = false; t = reduceMotion ? 99 : 0; place(); canvas.style.opacity = 1; },
    hide() { canvas.style.opacity = 0; },
    /** Swap to the other aircraft. Returns which one is coming (0 Roadrunner, 1 Fury), or -1 if it's still mid-change. */
    next() {
      if (t < length() - 0.5) return -1;
      shown = 1 - shown; swap = true; t = reduceMotion ? 99 : 0;
      if (shown) turn = reduceMotion ? 0 : -SPIN * 4.2;        // so it arrives showing its best side
      place();
      return shown;
    },
    resize(w, h, ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      cam.aspect = w / h; cam.position.set(0, 0, 15); cam.updateProjectionMatrix();
      if (w >= 900) where.uWords.value.set(0.18, 0.5).multiplyScalar(w * ratio); else where.uWords.value.set(-2, -1);
      const wide = w >= 900, halfH = 15 * Math.tan(THREE.MathUtils.degToRad(16)), halfW = halfH * cam.aspect;
      const big = wide ? Math.min(halfW * 0.2, halfH * 0.32) : halfW * 0.2;
      rig.scale.setScalar(big);
      // placed by its nose, so the nose is always in view whatever the window's shape
      const tip = NOSE.clone().multiplyScalar(5 * big), near = (15 - tip.z) / 15;
      rest.set((wide ? 0.9 : 0.84) * halfW * near - tip.x, (wide ? halfH * 0.84 : halfH - halfW * 0.42) * near - tip.y, 0);
      size = wide ? Math.min(halfW * 0.12, halfH * 0.2) : halfW * 0.15;
      deck.scale.setScalar(size); hover.scale.setScalar(size);
      spot.set(wide ? halfW * 0.95 - BASE_R * size : 0, wide ? -halfH * 0.42 : halfH - halfW * 1.72, 0);
      travel = halfW * 1.5; drop = halfH * 2.3;
      place();
    },
    update(dt) {
      const spinning = shown && !reduceMotion;
      if (t >= length() && !spinning) return;
      t += dt;
      if (!reduceMotion) turn += dt * SPIN;
      place();
    },
    render() { if (!drawn) { renderer.render(scene, cam); drawn = true; } },
  };
}
