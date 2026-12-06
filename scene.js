import { LIGHT } from './device.js';
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createGear } from './gear.js';
import { DESK_Y } from './room.js';

/* What's on the table and what lights it: the laptop on its mouse pad, the keyboard and the rest (gear.js), and the
   table's own concrete top with its faint reflection. The room round it is drawn first, on its own (room.js). */

export const LAPTOP_YAW = 0.18;

export function createWorld(renderer, gltf, room) {
  const scene = new THREE.Scene();
  scene.environment = room.env;
  scene.environmentIntensity = 0.85;
  scene.add(room.slab);
  const top = new THREE.Box3().setFromObject(room.slab);

  // sealed concrete gives back what stands on it only faintly, and smeared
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
        vec2 at = vUv.xy / vUv.w; vec4 base = vec4(0.0);
        for (int i = -3; i <= 3; i++) base += texture2D(tDiffuse, at + vec2(0.0024, 0.0050) * float(i)) / 7.0;
        gl_FragColor = vec4(base.rgb / max(base.a, 0.001) * color, base.a * opacity);
        #include <colorspace_fragment>
      }`,
  };
  const size = top.getSize(new THREE.Vector3()), mid = top.getCenter(new THREE.Vector3());
  const reflector = new Reflector(new THREE.PlaneGeometry(size.x - 0.006, size.z - 0.006), {
    textureWidth: 512, textureHeight: 512, multisample: LIGHT ? 0 : 4, clipBias: 0.002, color: 0xffffff, shader: FadeReflectorShader,
  });
  reflector.material.transparent = true;
  reflector.material.depthWrite = false;
  reflector.material.uniforms.opacity.value = 0.13;
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(mid.x, DESK_Y + 0.0012, mid.z);
  if (!LIGHT) scene.add(reflector);                            // on a phone it isn't worth drawing everything twice for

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
  const gear = createGear(renderer, DESK_Y + 0.0015);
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
  // the last of the sun, low through the garage door behind: it's what throws the shadows, as it does in the room's pictures
  const key = new THREE.DirectionalLight(0xffc9a0, 2.3);
  key.position.copy(lightTarget).add(new THREE.Vector3(0.78, 1.0, 1.75));
  key.target.position.copy(lightTarget);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(LIGHT ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -0.95, right: 0.95, top: 0.75, bottom: -0.75, near: 0.5, far: 4 });
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.0015;
  key.shadow.radius = 6;
  // and the soft light of the room from our side
  const rim = new THREE.DirectionalLight(0xeef2fa, 1.25);
  rim.position.copy(lightTarget).add(new THREE.Vector3(-0.9, 1.5, -1.6));
  rim.target.position.copy(lightTarget);
  const hemi = new THREE.HemisphereLight(0xcfd8e6, 0x2a211a, 0.4);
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
    if (LIGHT) return page;
    renderer.setRenderTarget(reflector.getRenderTarget());
    const mirrored = asReflected(() => renderer.compileAsync(scene, cam));
    renderer.setRenderTarget(null);
    return Promise.all([page, mirrored]);
  }

  /** w × h: the size of what's being drawn to, in pixels. */
  const resize = (w, h) => { if (!LIGHT) reflector.getRenderTarget().setSize(Math.round(w * 0.8), Math.round(h * 0.8)); };

  return { scene, laptop, laptopBox: allBox, gear, mirror, resize, SW, SH, mountScreen, compile };
}
