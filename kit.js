import * as THREE from 'three';
import { LIGHT, fit } from './device.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* Tools shared by the models on the company pages (craft.js, fury.js, car.js, tower.js) and on the desk (gear.js, can.js): shapes, canvas textures,
   studio lighting, and a surface that can dissolve into the page. */

const { clamp } = THREE.MathUtils;

/** Smooth curve through [z, value] pairs, z descending. */
export function curve(pairs) {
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

/** A turned part along z from [z, radius] pairs, its outside facing out whichever way they're listed. */
export const turned = (pairs, seg = 128) => new THREE.LatheGeometry((pairs[0][0] > pairs[pairs.length - 1][0] + 0.01 ? [...pairs].reverse() : pairs).map(([z, r]) => new THREE.Vector2(Math.max(r, 1e-4), z)), seg).rotateX(Math.PI / 2);

export function canvasTexture(w, h, draw, color = false, most = 1024) {   // `most`: the longest side on a phone
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(LIGHT ? fit(c, most) : c);
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A grid of (nu + 1) × (nv + 1) points as a surface. */
export function grid(nu, nv, at) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...at(i / nu, j / nv)); uv.push(i / nu, 1 - j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Several pieces of one material as a single mesh. */
export function merge(list, m) {
  list = list.map(g => g.index ? g.toNonIndexed() : g);
  for (const g of list) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  const g = mergeGeometries(list);
  g.setAttribute('aAt', g.attributes.position);
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  return mesh;
}

/** The lights: softboxes in a black room, seen only as reflections. */
export function studio(renderer, light) {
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
  const t = pm.fromScene(s, 0.012, 0.1, 100, { size: LIGHT ? 128 : 256 }).texture;
  pm.dispose();
  return t;
}

/** Makes a surface maker for one set of uniforms. `fade` is GLSL that works out `float fade`, how much of the surface shows,
    from vAt (where it is on the model), vWorld, uMid and uSize. uWords is where everything sinks into the dark under the
    words on the left: x is where that starts, y where it ends, in pixels. */
export const surface = (uniforms, fade) => (opts, extra = '', paintedOn = false) => {
  const m = new THREE.MeshPhysicalMaterial({ ...opts, blending: THREE.NoBlending });
  m.customProgramCacheKey = () => extra + paintedOn + fade;   // these shaders differ only in what's spliced in below
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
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
};
