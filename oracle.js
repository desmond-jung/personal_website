import { LIGHT } from './device.js';
import * as THREE from 'three';
import { studio, surface } from './kit.js';
import { buildCar, WHEEL_R } from './car.js';
import { buildTower } from './tower.js';

/* The Oracle page, as an act for stage.js: the racing car drives in from the right while the tower comes down from the
   top, and both stop there. Each has a scene and a camera of its own, so they can be lit and placed separately. */

const { clamp, degToRad } = THREE.MathUtils, V = (x, y, z) => new THREE.Vector3(x, y, z);
const OUTLINE = 'smoothstep(0.0, 0.42, abs(dot(normalize(vNormal), normalize(vViewPosition))))';
// The car sinks into the dark towards its back, and the floor gives back a faint reflection of it.
const CAR_FADE = `
  vec3 at = vWorld - uMid;
  float wisp = n3(at * 1.4 + 3.0) - 0.5;
  float fade = 1.0 - 0.7 * smoothstep(1.7, 4.6, -at.z + wisp * 1.2);
  fade *= 1.0 - 0.45 * smoothstep(0.4, 1.3, -at.x + wisp * 0.6);
  fade *= mix(0.82, 1.0, ${OUTLINE});
  if (vWorld.y < 0.0) fade *= 0.26 * exp(vWorld.y * 3.2);`;
const TOWER_FADE = `
  float wisp = n3(vAt * 1.5) * 0.7 + n3(vAt * 3.4) * 0.3 - 0.5;
  float fade = smoothstep(-2.15, -0.35, vAt.y + wisp * 1.1);
  fade *= 1.0 - 0.8 * smoothstep(-0.1, 1.5, length(vAt.xz * vec2(0.75, 0.0)) * step(vAt.x, 0.0) + max(-vAt.z - 0.3, 0.0) * 0.8 + wisp * 0.7);
  fade *= mix(0.55, 1.0, smoothstep(0.0, 0.4, abs(dot(normalize(vNormal), normalize(vViewPosition)))));`;

function carLights(box) {
  const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
  box(2.6, 20, V(3.5, 9.5, 1), Z, 7.5, 0xf0f4ff);      // a long bar above, a little to our side
  box(12, 9, V(9, 5, 7), Y, 1.5, 0xd8e0f2);            // a dim sheet from where we're standing
  box(3, 20, V(12, 1.4, -1), Z, 2.2, 0xbfd0f5);        // low along the side, so it shows its shape
  box(1.6, 14, V(-9, 6.5, -5), Z, 6, 0x6f97ff);          // blue from behind
  box(9, 2, V(1, 3, 12), X, 2.4, 0xe9eefc);            // across the front wing
  // thin, very bright strips: they draw the hard lines of light along the bodywork
  box(0.32, 22, V(5.5, 7.5, 3.5), Z, 13, 0xffffff);
  box(0.22, 22, V(10, 3.2, -0.5), Z, 14, 0xdfe8ff);
  box(0.28, 20, V(-5, 8, 1), Z, 18, 0xbcd0ff);
  box(0.35, 16, V(-9, 2.2, 3), Z, 10, 0xff2a38);        // a red edge from the far side
  box(16, 0.3, V(1, 6.5, 10), X, 16, 0xffffff);
  box(12, 0.25, V(2, 2.2, -11), X, 14, 0x7ea2ff);
}
function towerLights(box) {
  const X = V(1, 0, 0), Y = V(0, 1, 0);
  box(9, 26, V(-9, 1, 6), Y, 1.5, 0x9dbdf5);           // tall and wide, so a soft sheen runs down the glass
  box(1.6, 26, V(-5, 1, 10), Y, 2.4, 0xd5e4ff);
  box(4, 26, V(11, 1, 1), Y, 3.4, 0x6a95ff);
  box(16, 8, V(2, 8, 12), X, 2.6, 0xe6eefc);           // for the white bands
  box(24, 5, V(0, -8, 8), X, 0.5, 0x8fa6d8);
  box(16, 10, V(0, 10, 4), X, 1.1, 0xdbe5fa);
}

/** Moves and scales what a camera sees, without changing the view: so that the point at `from` lands on `to` (both -1 to 1). */
function reframe(cam, scale, from, to) {
  cam.updateProjectionMatrix();
  cam.projectionMatrix.premultiply(new THREE.Matrix4().makeScale(scale, scale, 1)).premultiply(new THREE.Matrix4().makeTranslation(to.x - from.x * scale, to.y - from.y * scale, 0));
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
const seen = (p, cam) => { cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); return p.clone().project(cam); };

export function createOracle({ renderer, uWords, reduceMotion }) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  /* ---------- the car ---------- */
  const road = new THREE.Scene(), roadCam = new THREE.PerspectiveCamera(27, 1, 0.5, 60);
  road.environment = studio(renderer, carLights);
  const onCar = { uMid: { value: V(0, 0, 0) }, uSize: { value: 1 }, uWords };
  const { body, wheels } = buildCar({ mat: surface(onCar, CAR_FADE) });
  body.traverse(o => { o.castShadow = o.receiveShadow = true; });
  const car = new THREE.Group(), under = body.clone(true);
  under.scale.y = -1;
  under.traverse(o => { o.castShadow = o.receiveShadow = false; });
  const rolling = [...wheels, ...under.children.filter(o => o.isGroup)];
  const key = new THREE.DirectionalLight(0xe9efff, 2.5);
  key.position.set(2.6, 6, 2.2); key.castShadow = true;
  key.shadow.mapSize.setScalar(LIGHT ? 1024 : 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 5;
  Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 1, far: 12 });
  // two hard lights from behind pick the outline out of the dark
  const edge = new THREE.DirectionalLight(0xff3844, 1.3), back = new THREE.DirectionalLight(0x6f9bff, 3.2);
  edge.position.set(-5, 2.2, 1.5); back.position.set(-2, 4, -6);
  car.add(body, under, key, key.target, edge, edge.target, back, back.target); road.add(car);
  // the light on the floor, with the car's shadow in it; added to the page rather than painted over it
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { uMid: onCar.uMid, uWords },
    vertexShader: 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: `
      varying vec3 vP; uniform vec3 uMid; uniform vec2 uWords;
      float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float box(vec2 p, vec2 c, vec2 s, float soft) { vec2 d = max(abs(p - c) - s, 0.0); return exp(-dot(d, d) / soft); }
      void main() {
        vec2 p = vP.xz, q = p - uMid.xz; q.x = abs(q.x);
        float pool = exp(-dot(p - vec2(1.3, 1.1), (p - vec2(1.3, 1.1)) * vec2(0.34, 0.17)));
        float shade = max(box(q, vec2(0.0, -0.3), vec2(0.7, 1.6), 0.05), max(box(q, vec2(0.0, 2.4), vec2(0.9, 0.15), 0.03), max(box(q, vec2(0.85, 1.8), vec2(0.12, 0.12), 0.035), box(q, vec2(0.8, -1.8), vec2(0.17, 0.12), 0.04))));
        vec3 col = vec3(0.052, 0.060, 0.078) * pool * (0.7 + 0.45 * n(p * 2.3) + 0.25 * n(p * 60.0)) * (1.0 - 0.97 * shade);
        col *= mix(0.22, 1.0, clamp((gl_FragCoord.x - uWords.x) / (uWords.y - uWords.x), 0.0, 1.0));
        gl_FragColor = vec4(col + (h(gl_FragCoord.xy) - 0.5) / 255.0, 0.0);
      }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true, depthWrite: false, toneMapped: false,
  }));
  floor.frustumCulled = false; road.add(floor);

  /* ---------- the tower ---------- */
  const sky = new THREE.Scene(), skyCam = new THREE.PerspectiveCamera(40, 1, 0.5, 40);
  sky.environment = studio(renderer, towerLights);
  const tower = buildTower({ mat: surface({ uMid: { value: V(0, 0, 0) }, uSize: { value: 1 }, uWords }, TOWER_FADE) });
  tower.rotation.y = 0.12;
  sky.add(tower);
  skyCam.position.set(0, -1.75, 5.4);

  /* ---------- the moment they arrive ---------- */
  const SLIDE = 2.2, DROP = 2.0, TRAVEL = 8.5, out = k => 1 - Math.pow(1 - clamp(k, 0, 1), 3.4);
  let t = 99, frame = () => {};
  function place() {
    car.position.z = -TRAVEL * (1 - out(t / SLIDE));
    onCar.uMid.value.copy(car.position);
    for (const w of rolling) w.rotation.x = car.position.z / WHEEL_R + 0.5;
    frame(1 - out(t / DROP));
  }
  const draw = () => {
    renderer.clear();
    renderer.render(sky, skyCam);
    renderer.autoClear = false; renderer.clearDepth();
    renderer.render(road, roadCam);
    renderer.autoClear = true;
  };

  return {
    scenes: [sky, road],
    words: [0.1, 0.4],
    compile: () => Promise.all([renderer.compileAsync(sky, skyCam), renderer.compileAsync(road, roadCam)]),
    warm() { t = 99; place(); draw(); },
    show() { t = reduceMotion ? 99 : 0; place(); },
    resize(w, h) {
      const wide = w >= 900, X = f => f * 2 - 1, Y = px => 1 - px / h * 2;
      const turn = degToRad(52), up = degToRad(12.5), D = 10.5;
      roadCam.aspect = skyCam.aspect = w / h;
      roadCam.position.set(Math.sin(turn) * Math.cos(up) * D, Math.sin(up) * D + 0.4, Math.cos(turn) * Math.cos(up) * D);
      roadCam.lookAt(0, 0.4, 0);
      // framed by where its nose and tail go
      const nose = seen(V(0, 0.1, 2.8), roadCam), tail = seen(V(0, 0.1, -2.4), roadCam);
      const words = Math.min(620, w * 0.46) / w + 0.024;         // where the story's column ends
      const a = wide ? words + 0.024 : 0.03, b = wide ? 0.962 : 0.95;
      reframe(roadCam, (b - a) * 2 / (tail.x - nose.x), nose, { x: X(a), y: Y(wide ? h * 0.885 : w * 0.8) });
      const top = seen(V(0, 0, 1), skyCam), side = seen(V(1, 0, 0), skyCam), middle = seen(V(0, 0, 0), skyCam);
      const r = wide ? Math.min(0.17, 0.26 * h / w) : 0.21;     // its radius, as a part of the window's width
      frame = k => reframe(skyCam, r * 2 / (side.x - middle.x), { x: middle.x, y: top.y }, { x: X(wide ? 0.745 : 0.64), y: Y(wide ? h * 0.1 : w * 0.17) + k * 2.2 });
      place();
    },
    update(dt) { if (t >= SLIDE) return false; t += dt; place(); return true; },
    draw,
  };
}
