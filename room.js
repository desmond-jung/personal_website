import * as THREE from 'three';
import { LIGHT } from './device.js';
import { filmic } from './shine.js';

/* The room round the desk, with the garage door open on the driveway. It was modelled and lit in Blender (blender/room/), and nearly all of it
   arrives with its light already on it, as a picture for each group of things: there's nothing left to work out here but where
   everything is. Only the chrome and the table's top are still lit live, by a look round the room itself. */

/* Everything on the table was made at its real size, round a point on the table's top and facing whoever sits at it, who looks in from the
   garage door. It stands in the room half as big again, so seen from the table the room is that much smaller, and turned half round.
   `fromRoom` turns a place in the room into one seen from the table. */
export const DESK_Y = 0.75;
const DESK = { x: 0.4, top: 0.80, z: 0, size: 1.5 };
export const SHRUNK = 1 / DESK.size;
export const fromRoom = (x, y, z) => new THREE.Vector3((DESK.x - x) * SHRUNK, DESK_Y + (y - DESK.top) * SHRUNK, (DESK.z - z) * SHRUNK);

const BAKED = ['sky', 'drive', 'out', 'car', 'back', 'left', 'rest', 'floor', 'soft', 'furn', 'small'];
const DIR = LIGHT ? 'assets/room/light/' : 'assets/room/';

/** Fetches and decodes every picture, off the main thread where the browser can. */
export function loadRoomPictures() {
  const loader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none' });
  return Promise.all(BAKED.map(async name => {
    const t = new THREE.Texture(await loader.loadAsync(`${DIR}${name}.webp`));
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    t.anisotropy = name === 'floor' || name === 'drive' ? 8 : 4;
    return [name, t];
  })).then(Object.fromEntries);
}

export function createRoom(renderer, gltf, pictures) {
  const scene = new THREE.Scene(), parts = {};
  for (const o of [...gltf.scene.children]) {
    parts[o.name] = o;
    const map = pictures[o.name];
    if (map) o.traverse(m => { if (!m.isMesh) return; m.geometry.deleteAttribute('normal'); m.material = new THREE.MeshBasicMaterial({ map, side: ['out', 'sky', 'rest'].includes(o.name) ? THREE.DoubleSide : THREE.FrontSide }); });
    o.traverse(m => { m.matrixAutoUpdate = false; m.updateMatrix(); });
    scene.add(o);
  }
  const { slab } = parts;
  scene.remove(slab);                                          // the table's top goes with the things on it: see scene.js
  const half = new THREE.Quaternion(0, 1, 0, 0);
  slab.matrix.premultiply(new THREE.Matrix4().compose(fromRoom(0, 0, 0), half, new THREE.Vector3().setScalar(SHRUNK)));
  scene.position.copy(fromRoom(0, 0, 0)); scene.quaternion.copy(half); scene.scale.setScalar(SHRUNK);
  scene.updateMatrixWorld(true);

  /* ---------- what the metal sees ---------- */
  const env = (() => {
    parts.live.visible = false;
    const lamps = new THREE.Group(), v = (...a) => new THREE.Vector3(...a);
    const glow = (at, w, h, colour, power, to) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), side: THREE.DoubleSide }));
      m.position.copy(at); m.lookAt(to); lamps.add(m);
    };
    glow(v(-1.5, 3.4, 0.9), 0.14, 2.4, 0xdcebff, 9, v(-1.5, 0, 0.91));                  // the two strips overhead
    glow(v(1.1, 3.4, 0.9), 0.14, 2.4, 0xdcebff, 9, v(1.1, 0, 0.91));
    glow(v(2.8, 3.0, 5.0), 2.2, 1.4, 0xf3f5ff, 4.5, v(0, 0.8, 0));                       // the soft light behind us
    glow(v(-2.19, 1.31, -0.53), 0.2, 0.2, 0xffd7ae, 14, v(-2.19, 0, -0.53));            // the lamp
    glow(v(-4.6, 5.4, -11), 7.0, 2.4, 0xffd3ac, 3.2, v(0, 0.8, 0));                        // the last of the sun
    scene.add(lamps);
    const cube = new THREE.WebGLCubeRenderTarget(LIGHT ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const eye = new THREE.CubeCamera(0.05, 120, cube), auto = renderer.autoClear;
    eye.position.copy(fromRoom(0.3, 1.1, 0.1));
    renderer.autoClear = true;
    eye.update(renderer, scene); scene.remove(lamps);
    renderer.autoClear = auto;
    const pm = new THREE.PMREMGenerator(renderer), t = pm.fromCubemap(cube.texture).texture;
    pm.dispose(); cube.dispose();
    lamps.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    parts.live.visible = true;
    return t;
  })();

  /* ---------- chrome ---------- */
  const chrome = filmic(new THREE.MeshStandardMaterial({ color: 0xdfe1e3, metalness: 1, roughness: 0.07, envMap: env, envMapIntensity: 1.25 }));
  const spun = filmic(new THREE.MeshStandardMaterial({ color: 0xc9c7c4, metalness: 1, roughness: 0.2, envMap: env, envMapIntensity: 1.2 }));
  parts.live.traverse(m => {
    if (!m.isMesh) return;
    m.material = /lamp/i.test(m.material.name) ? spun : chrome;
  });

  /* ---------- the table's top: a slab of smooth, sealed concrete ---------- */
  // One field of noise that tiles makes all three pictures: cloudy shading from the pour, burnished patches where the trowel went over
  // it, a fine sandy grain, and the odd pinhole where a bubble of air came up.
  const N = LIGHT ? 512 : 1024;
  const fields = (() => {
    let r = 9; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const lattice = P => { const v = new Float32Array(P * P); for (let i = 0; i < v.length; i++) v[i] = rnd(); return v; };
    const noise = (P, v) => (x, y) => {                                     // smooth value noise that repeats every P cells
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = (xi % P + P) % P, b = (a + 1) % P, c = (yi % P + P) % P, d = (c + 1) % P;
      const top = v[c * P + a] + (v[c * P + b] - v[c * P + a]) * sx, bot = v[d * P + a] + (v[d * P + b] - v[d * P + a]) * sx;
      return top + (bot - top) * sy;
    };
    const oct = [4, 8, 16, 32, 64].map(P => noise(P, lattice(P))), streak = noise(6, lattice(6)), streak2 = noise(24, lattice(24));
    const tone = new Float32Array(N * N), shine = new Float32Array(N * N), height = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, i = y * N + x;
      let f = 0, amp = 0.5;
      for (const [k, o] of oct.entries()) { f += amp * o(u * [4, 8, 16, 32, 64][k], v * [4, 8, 16, 32, 64][k]); amp *= 0.5; }
      const sweep = streak(u * 6 + f * 1.6, v * 6 - f * 1.2), fine = streak2(u * 24 + f * 3, v * 24);
      const grain = rnd();
      tone[i] = (f - 0.48) * 0.9 + (sweep - 0.5) * 0.18 + (grain - 0.5) * 0.10;
      shine[i] = Math.max(0, sweep - 0.45) * 1.6 + Math.max(0, fine - 0.6) * 0.5;
      height[i] = grain * 0.35 + f * 0.4;
    }
    for (let k = 0; k < N * N / 900 * (N / 1024); k++) {                                   // pinholes, a pixel or two across
      const cx = rnd() * N, cy = rnd() * N, rad = (0.6 + rnd() * rnd() * 2.2) * N / 1024;
      for (let y = Math.floor(cy - rad - 1); y <= cy + rad + 1; y++) for (let x = Math.floor(cx - rad - 1); x <= cx + rad + 1; x++) {
        const d = Math.hypot(x - cx, y - cy); if (d > rad + 0.5) continue;
        const i = ((y + N) % N) * N + (x + N) % N, k2 = Math.min(1, rad + 0.5 - d);
        tone[i] -= 0.22 * k2; shine[i] = -1; height[i] -= 0.6 * k2;
      }
    }
    return { tone, shine, height };
  })();
  const picture = (fill, color) => {
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), px = g.createImageData(N, N);
    for (let i = 0; i < N * N; i++) { const [r, gg, b] = fill(i); px.data.set([r, gg, b, 255], i * 4); }
    g.putImageData(px, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const { tone, shine, height } = fields;
  const concreteMap = picture(i => { const k = tone[i]; return [58 + 26 * k, 60 + 26 * k, 64 + 26 * k]; }, true);
  const concreteRough = picture(i => { const k = shine[i] < 0 ? 235 : 150 - 70 * Math.min(1, shine[i]); return [0, k, 0]; });
  const concreteBump = picture(i => { const k = 128 + 110 * (height[i] - 0.45); return [k, k, k]; });
  const concrete = filmic(new THREE.MeshPhysicalMaterial({
    map: concreteMap, roughness: 1, roughnessMap: concreteRough, bumpMap: concreteBump, bumpScale: 0.35, metalness: 0,
    clearcoat: 0.08, clearcoatRoughness: 0.5, specularIntensity: 0.3, envMap: env, envMapIntensity: 0.35, vertexColors: true,
  }));
  slab.traverse(m => {
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position, n = m.geometry.attributes.normal;
    const uv = new Float32Array(p.count * 2), tint = new Float32Array(p.count * 3).fill(1);       // laid by position, about 1.4 m to a repeat
    for (let i = 0; i < p.count; i++) {
      if (n.getY(i) < 0.97) tint.set([1.25, 1.22, 1.2], i * 3);         // the edges face the dim side of the room, and are a little paler for it
      uv[i * 2] = p.getX(i) / 1.4; uv[i * 2 + 1] = (p.getZ(i) + p.getY(i)) / 1.4;
    }
    m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    m.geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    m.material = concrete; m.receiveShadow = true;
  });

  /* ---------- drawing it ---------- */
  // Nothing in it moves, so once the camera has stopped the finished picture is kept and laid down behind every frame.
  let kept = null, have = false;
  const size = new THREE.Vector2(), was = new THREE.Matrix4(), lens = new THREE.Matrix4();
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const copyMat = new THREE.ShaderMaterial({
    uniforms: { tMap: { value: null } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform sampler2D tMap; void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb, 1.0); }',
    depthTest: false, depthWrite: false,
  });
  const copy = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat));
  copy.children[0].frustumCulled = false;

  return {
    scene, slab, env,
    resize() {
      renderer.getDrawingBufferSize(size);
      kept?.dispose();
      kept = new THREE.FramebufferTexture(size.x, size.y);
      copyMat.uniforms.tMap.value = kept;
      have = false;
    },
    render(cam) {
      cam.updateMatrixWorld();
      const still = was.equals(cam.matrixWorld) && lens.equals(cam.projectionMatrix);
      if (still && have) { renderer.render(copy, flat); return; }
      was.copy(cam.matrixWorld); lens.copy(cam.projectionMatrix);
      renderer.render(scene, cam);
      have = still;
      if (still) renderer.copyFramebufferToTexture(kept);
    },
    compile: cam => renderer.compileAsync(scene, cam),
    /** Draws it once each way, so that every picture is on the graphics card before it's needed. */
    warm(cam) { for (const t of Object.values(pictures)) renderer.initTexture(t); this.render(cam); this.render(cam); this.render(cam); },
  };
}
