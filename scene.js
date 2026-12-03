import { LIGHT } from './device.js';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createGear } from './gear.js';

/* Everything that just stands there: the studio wall, the desk with its reflection, the laptop on its
   mouse pad, the mouse (gear.js) and the lights. */

export const DESK_Y = 0.75, LAPTOP_YAW = 0.18;

/* ---------- background: grey studio ---------- */
// After the references: a charcoal-to-pale-grey studio sweep, faint concrete texture, and soft
// daylight falling through a window onto the wall behind the desk.
const bgMat = new THREE.ShaderMaterial({
  uniforms: {
    uRes: { value: new THREE.Vector2(1, 1) },
        cTop: { value: new THREE.Color(0x2c3037) },
    cBottom: { value: new THREE.Color(0x9ba0a7) },
    cLight: { value: new THREE.Color(0xdfe3e8) },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `
    uniform vec2 uRes;
    uniform vec3 cTop, cBottom, cLight;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
    // soft-edged window pane, sheared like light coming in from the upper left
    float pane(vec2 p, vec2 c, vec2 h, float soft) {
      p -= c; p.x -= p.y * 0.55;
      vec2 d = abs(p) - h;
      return 1.0 - smoothstep(-soft, soft, max(d.x, d.y));
    }
    void main() {
      float aspect = uRes.x / uRes.y;
      vec2 q = vec2(vUv.x * aspect, vUv.y);
      vec3 col = mix(cBottom, cTop, smoothstep(0.0, 1.0, vUv.y));
      // window light: two panes split by a mullion, very soft
      float l = 0.0;
      vec2 wc = vec2(aspect * 0.80, 0.70);
      l += pane(q, wc + vec2(-0.13, 0.0), vec2(0.11, 0.24), 0.05);
      l += pane(q, wc + vec2( 0.13, 0.0), vec2(0.11, 0.24), 0.05);
      col = mix(col, cLight, l * 0.13);
      // the lit side of the room is a touch brighter overall
      col += vec3(0.035) * smoothstep(0.2, 1.0, vUv.x) * smoothstep(0.3, 0.9, vUv.y);
      // concrete: low-frequency mottling plus fine speckle
      vec2 px = vUv * uRes;
      col *= 0.96 + 0.08 * fbm(px / 260.0);
      col += (noise(px / 1.6) - 0.5) * 0.018;
      // vignette
      vec2 v = (vUv - 0.5) * vec2(aspect, 1.0);
      col *= 1.0 - 0.28 * dot(v, v);
      col += (hash(px + 37.0) - 0.5) * 0.006;
      gl_FragColor = sRGBTransferOETF(vec4(col, 1.0));
    }`,
  depthTest: false, depthWrite: false,
});

/** The wall never changes, so it's painted once per window size and then just copied behind every frame. */
export function createBackdrop(renderer) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.PlaneGeometry(2, 2);
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const paint = new THREE.Scene().add(new THREE.Mesh(quad, bgMat));
  const copy = new THREE.Scene().add(new THREE.Mesh(quad, new THREE.ShaderMaterial({
    uniforms: { tMap: { value: target.texture } },
    vertexShader: bgMat.vertexShader,
    fragmentShader: 'varying vec2 vUv; uniform sampler2D tMap; void main() { gl_FragColor = texture2D(tMap, vUv); }',
    depthTest: false, depthWrite: false,
  })));
  return {
    resize() {
      renderer.getDrawingBufferSize(bgMat.uniforms.uRes.value);
      target.setSize(bgMat.uniforms.uRes.value.x, bgMat.uniforms.uRes.value.y);
      renderer.setRenderTarget(target); renderer.render(paint, cam); renderer.setRenderTarget(null);
    },
    render() { renderer.render(copy, cam); },
  };
}

export function createWorld(renderer, gltf) {
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = room;
  scene.environmentIntensity = 0.55;

  /* ---------- waterfall desk: glossy black slab that rolls over its right edge ---------- */
  const DESK = { left: -1.6, right: 0.46, back: -0.5, front: 0.3, t: 0.024, r: 0.07 };
  {
    const { left, right, t, r } = DESK;
    const s = new THREE.Shape();
    s.moveTo(left, DESK_Y);
    s.lineTo(right - r, DESK_Y);
    s.absarc(right - r, DESK_Y - r, r, Math.PI / 2, 0, true);
    s.lineTo(right, 0);
    s.lineTo(right - t, 0);
    s.lineTo(right - t, DESK_Y - r);
    s.absarc(right - r, DESK_Y - r, r - t, 0, Math.PI / 2, false);
    s.lineTo(left, DESK_Y - t);
    s.closePath();
    const depth = DESK.front - DESK.back;
    const geo = new THREE.ExtrudeGeometry(s, { depth, curveSegments: 32, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 4 });
    geo.translate(0, 0, DESK.back + 0.003);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x060708, roughness: 0.14, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.08,
      envMap: room, envMapIntensity: 0.16,   // dim, so the desk stays black and only picks up soft highlights
    });
    const desk = new THREE.Mesh(geo, mat);
    desk.receiveShadow = true;
    scene.add(desk);
  }

  // mirror-like reflection of the laptop on the desk top, blended in softly
  const FadeReflectorShader = {
    name: 'FadeReflectorShader',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, opacity: { value: 0.3 } },
    vertexShader: Reflector.ReflectorShader.vertexShader,
    fragmentShader: `
      uniform vec3 color; uniform sampler2D tDiffuse; uniform float opacity;
      varying vec4 vUv;
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        vec4 base = texture2DProj(tDiffuse, vUv);
        gl_FragColor = vec4(base.rgb * color, base.a * opacity);
        #include <colorspace_fragment>
      }`,
  };
  const reflector = new Reflector(new THREE.PlaneGeometry(DESK.right - DESK.left - DESK.r, DESK.front - DESK.back), {
    textureWidth: 512, textureHeight: 512, multisample: LIGHT ? 0 : 4, clipBias: 0.002, color: 0xffffff, shader: FadeReflectorShader,
  });
  reflector.material.transparent = true;
  reflector.material.depthWrite = false;
  reflector.material.uniforms.opacity.value = 0.32;
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set((DESK.left + DESK.right - DESK.r) / 2, DESK_Y + 0.0035, (DESK.front + DESK.back) / 2);
  scene.add(reflector);

  // The reflection is drawn in linear colour and the page in sRGB. One material can't be both without being checked
  // all over again on every draw, so the reflection has its own copies.
  let pairs = null;
  function asReflected(draw) {
    if (!pairs) {
      pairs = [];
      scene.traverse(o => {
        if (!o.material || o === reflector) return;
        const copy = o.material.clone();
        if (copy.uniforms) copy.uniforms = o.material.uniforms;
        copy.onBeforeCompile = o.material.onBeforeCompile; copy.customProgramCacheKey = o.material.customProgramCacheKey;
        pairs.push([o, o.material, copy]);
      });
    }
    for (const [o, , copy] of pairs) o.material = copy;
    const result = draw();
    for (const [o, own] of pairs) o.material = own;
    return result;
  }
  // Drawing the reflection means drawing everything a second time, so while nothing moves it's only refreshed now and then.
  const reflect = reflector.onBeforeRender, mirror = { fresh: true };
  reflector.onBeforeRender = (...args) => { if (mirror.fresh) asReflected(() => reflect(...args)); };

  /* ---------- the mouse pad and what's on it ---------- */
  const gear = createGear(renderer, DESK_Y + 0.0038);
  scene.add(gear.group);

  /* ---------- the MacBook ---------- */
  const laptop = gltf.scene;
  // the whole laptop (base + lid) in its own frame, to seat it on the desk
  const allBox = new THREE.Box3();
  laptop.traverse(o => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    allBox.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
  });
  const allCorners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => new THREE.Vector3(
    i & 1 ? allBox.max.x : allBox.min.x, i & 2 ? allBox.max.y : allBox.min.y, i & 4 ? allBox.max.z : allBox.min.z));
  laptop.rotation.order = 'YXZ';
  laptop.rotation.y = LAPTOP_YAW;
  scene.add(laptop);
  // rest the laptop on the pad
  const seatM = new THREE.Matrix4(), seatV = new THREE.Vector3();
  function seatLaptop() {
    seatM.makeRotationFromEuler(laptop.rotation);
    let minY = Infinity;
    for (const c of allCorners) minY = Math.min(minY, seatV.copy(c).applyMatrix4(seatM).y);
    laptop.position.y = gear.top - minY;
    laptop.updateMatrixWorld(true);
  }
  seatLaptop();
  laptop.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  laptop.getObjectByName('Display').visible = false;    // replaced by the live screen below

  /* ---------- lights ---------- */
  const lightTarget = new THREE.Vector3(0, DESK_Y, 0.05);
  const key = new THREE.DirectionalLight(0xf3f5f8, 2.0);
  key.position.copy(lightTarget).add(new THREE.Vector3(-0.9, 1.6, 1.1));
  key.target.position.copy(lightTarget);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(LIGHT ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -0.66, right: 0.66, top: 0.66, bottom: -0.66, near: 0.5, far: 4 });
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.0015;
  key.shadow.radius = 6;
  const rim = new THREE.DirectionalLight(0xbfd4ff, 1.4);
  rim.position.copy(lightTarget).add(new THREE.Vector3(1.0, 0.8, -1.2));
  rim.target.position.copy(lightTarget);
  const hemi = new THREE.HemisphereLight(0xd6dde8, 0x101114, 0.35);
  scene.add(key, key.target, rim, rim.target, hemi);

  /* ---------- where the live screen goes ---------- */
  const frame = laptop.getObjectByName('ScreenFrame');
  const SW = frame.userData.width, SH = frame.userData.height;   // metres
  // Placement comes straight from the display mesh: area-weighted normal, centre of its bounds,
  // nudged just in front of whichever is frontmost, the display or its black glass.
  const worldVerts = mesh => {
    const pos = mesh.geometry.attributes.position, out = [];
    for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
    return out;
  };
  function displayBasis() {
    const mesh = laptop.getObjectByName('Display');
    const g = mesh.geometry, pos = g.attributes.position, idx = g.index;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    const tri = i => (idx ? idx.getX(i) : i);
    for (let i = 0; i < (idx ? idx.count : pos.count); i += 3) {
      a.fromBufferAttribute(pos, tri(i)).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(pos, tri(i + 1)).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(pos, tri(i + 2)).applyMatrix4(mesh.matrixWorld);
      n.add(new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)));
    }
    n.normalize();
    const verts = worldVerts(mesh);
    const centre = new THREE.Box3().setFromPoints(verts).getCenter(new THREE.Vector3());
    const front = new THREE.Vector3(0, 0, 1).transformDirection(laptop.matrixWorld);
    if (n.dot(front) < 0) n.negate();
    const x = new THREE.Vector3(1, 0, 0).transformDirection(laptop.matrixWorld);
    const y = new THREE.Vector3().crossVectors(n, x).normalize();
    x.crossVectors(y, n).normalize();
    const glass = laptop.getObjectByName('KiqAGoiMITVbhxa');
    let frontmost = 0;
    for (const v of [...verts, ...(glass ? worldVerts(glass) : [])]) {
      const d = v.clone().sub(centre);
      if (Math.abs(d.dot(x)) < SW * 0.45 && Math.abs(d.dot(y)) < SH * 0.45) frontmost = Math.max(frontmost, d.dot(n));
    }
    centre.addScaledVector(n, frontmost + 0.00015);
    return new THREE.Matrix4().makeBasis(x, y, n).setPosition(centre);
  }

  /** Puts a SW × SH plane flat over the display (x right, y up the screen, +z out of it) so that it turns with the laptop. */
  function mountScreen(plane) {
    displayBasis().decompose(plane.position, plane.quaternion, plane.scale);
    scene.add(plane);
    plane.updateMatrixWorld(true);
    laptop.attach(plane);
  }

  /** Compiles every material, for the page and for the reflection. */
  function compile(cam) {
    const page = renderer.compileAsync(scene, cam);
    renderer.setRenderTarget(reflector.getRenderTarget());
    const mirrored = asReflected(() => renderer.compileAsync(scene, cam));
    renderer.setRenderTarget(null);
    return Promise.all([page, mirrored]);
  }

  /** w × h: the size of what's being drawn to, in pixels. */
  const resize = (w, h) => reflector.getRenderTarget().setSize(Math.round(w * (LIGHT ? 0.5 : 0.8)), Math.round(h * (LIGHT ? 0.5 : 0.8)));

  return { scene, laptop, laptopBox: allBox, gear, mirror, resize, SW, SH, mountScreen, compile };
}
