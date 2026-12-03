import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, grid } from './kit.js';
import { buildRoadrunner, markings, weave, AMBER } from './roadrunner.js';
import { DOT_FRAG, trackPixels } from './cloud.js';
import { contact, filmic } from './shine.js';

/* A little Roadrunner that comes down from the top of the page and lands on the back left of the desk, tail first on its
   four legs, after photos of one coming in and standing. fly(t) puts everything where it is t seconds after the page opens. */

const { clamp, lerp, smoothstep } = THREE.MathUtils, V = (x, y, z) => new THREE.Vector3(x, y, z);
const S = 0.0148;                                          // metres to one of the model's units: about 16 cm tall
const FEET = -6.1, NOZZLE = -5.05;                         // along the model, from its middle
const AT = 1.35, DOWN = 3.3, HIGH = 0.68;                  // when it appears, how long it takes to come down, from how far

/* ------------------------------------------------------------------ the airframe */
function airframe(envMap) {
  const make = o => filmic(new THREE.MeshPhysicalMaterial({ envMap, envMapIntensity: 1.5, ...o }));
  const tows = weave(), bodyTows = tows.clone(); bodyTows.repeat.set(44, 44); tows.repeat.set(28, 8);
  const carbon = { metalness: 0.55, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.09 };
  const skin = top => make({ ...carbon, color: new THREE.Color(1.7, 1.7, 1.75), map: markings(1024, top, 'color', '3009', true), roughnessMap: bodyTows });
  return buildRoadrunner({
    top: skin(true), under: skin(false),
    tube: make({ ...carbon, color: 0x121316, roughnessMap: tows }),
    gloss: make({ color: 0x0c0d10, metalness: 0.5, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 }),
    fin: make({ color: 0x131417, metalness: 0.4, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.2 }),
    black: make({ color: 0x040405, metalness: 0.2, roughness: 0.6, side: THREE.DoubleSide }),
    glass: make({ color: 0x030406, metalness: 0.2, roughness: 0.03, clearcoat: 1, iridescence: 0.7, iridescenceIOR: 1.8 }),
    steel: make({ color: 0x9a9da2, metalness: 1, roughness: 0.28 }),
    dull: make({ color: 0x53575e, metalness: 0.9, roughness: 0.4 }),
    amber: make({ color: AMBER, metalness: 0.2, roughness: 0.32, clearcoat: 0.8 }),
    lime: make({ color: 0xa5bd18, roughness: 0.45, clearcoat: 0.6 }),
    paint: make({ color: 0xc9cccd, roughness: 0.5 }),
    hot: make({ color: 0x6a5a4c, metalness: 1, roughness: 0.34, side: THREE.DoubleSide, emissive: 0xff7a22, emissiveIntensity: 0 }),
  }, { stowed: false, small: true });
}

/* ------------------------------------------------------------------ the legs */
const ROD = new THREE.CylinderGeometry(1, 1, 1, 12);
const along = new THREE.Vector3(), UP = V(0, 1, 0);
/** Lays a rod of radius r from a to b. */
function between(mesh, a, b, r) {
  along.subVectors(b, a);
  const long = along.length();
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, along.divideScalar(long));
  mesh.scale.set(r, long, r);
}
/** The broad blade of a leg, from its hinge (the origin) `long` units along +y: wide at the root, rounded at the toe,
    with a raised lip round its edge. +z is the face the strut lies on. */
function blade(long) {
  const half = v => lerp(0.76, 0.43, v) * (v < 0.9 ? 1 : Math.sqrt(Math.max(0.04, 1 - Math.pow((v - 0.9) / 0.1, 2))));
  const at = (u, v) => V(u * half(v), v * long, 0.13 * Math.pow(Math.abs(u), 4));
  const face = grid(16, 40, (u, v) => at(u * 2 - 1, v).toArray());
  const edge = [];
  for (let i = 0; i <= 24; i++) edge.push(at(-1, i / 24));
  for (let i = 1; i < 6; i++) edge.push(at(-1 + i / 3, 1));
  for (let i = 24; i >= 0; i--) edge.push(at(1, i / 24));
  const lip = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 120, 0.05, 8);
  return mergeGeometries([face, lip]);
}
/** A blade hinged by the tail and a telescoping strut from the body to its toe. Folded, the blade lies up along the
    body; it swings out and down to stand on. */
function leg({ hinge, toe: down, hub }, { shell, metal, dark }, shape) {
  const reach = V(0, 0, 0).subVectors(down, hinge), long = reach.length();
  const out = V(down.x, down.y, 0).normalize();            // the way this leg points, seen from above
  const open = Math.atan2(reach.x * out.x + reach.y * out.y, reach.z);   // swung this far from straight up when down
  const across = V(out.y, -out.x, 0), dir = V(0, 0, 0), normal = V(0, 0, 0), basis = new THREE.Matrix4();
  const flat = new THREE.Mesh(shape, shell);
  const outer = new THREE.Mesh(ROD, dark), inner = new THREE.Mesh(ROD, metal);
  const collars = [0, 1, 2].map(() => new THREE.Mesh(ROD, metal));
  const root = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 10), metal), end = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 10), metal);
  root.position.copy(hub);
  const group = new THREE.Group().add(flat, outer, inner, ...collars, root, end);
  const toe = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0);
  return {
    group,
    /** `k` 0 folded to 1 down; `sunk`: how far the body has settled onto it. */
    set(k, sunk) {
      const swing = lerp(0.05, open, k);
      toe.copy(out).multiplyScalar(Math.sin(swing) * long);
      toe.z = Math.cos(swing) * long;
      toe.add(hinge);
      toe.z += sunk;                                         // the toe stays put on the desk while the body comes down
      toe.addScaledVector(out, sunk * 0.3 * k);
      dir.subVectors(toe, hinge);
      const now = dir.length();
      dir.divideScalar(now);
      normal.crossVectors(across, dir);
      flat.position.copy(hinge);
      flat.quaternion.setFromRotationMatrix(basis.makeBasis(across, dir, normal));
      flat.scale.set(1, now / long, 1);
      b.copy(hinge).addScaledVector(dir, now * 0.92).addScaledVector(normal, 0.17);   // where the strut meets the blade
      between(outer, hub, a.lerpVectors(hub, b, 0.56), 0.14);
      between(inner, hub, b, 0.095);
      collars.forEach((c, i) => {
        const f = [0.3, 0.56, 0.9][i];
        between(c, a.lerpVectors(hub, b, f - 0.025), toe.lerpVectors(hub, b, f + 0.025), 0.175);
      });
      end.position.copy(b);
    },
  };
}
// four of them in an X, between the wings and the fins: a pair under the belly, a pair over the back
const LEGS = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => ({
  hinge: V(0.6 * x, 0.52 * y, -4.35), toe: V(3.4 * x, 3.4 * y, FEET), hub: V(0.26 * x, 0.84 * y, -1.9),
}));

/* ------------------------------------------------------------------ the jets, and what they stir up */
const NOISE = 'float h(float n) { return fract(sin(n) * 43758.5453); } float n(float x) { float i = floor(x); return mix(h(i), h(i + 1.0), smoothstep(0.0, 1.0, x - i)); }';
/** A jet: a tapering shell, brightest where you look straight through its middle. Hangs from y = 0, one unit long. */
function plume(uniforms, wide, tip, colour, core, power) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(wide, tip, 1, 32, 24, true).translate(0, -0.5, 0), new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'varying float vDown, vFacing; void main() { vDown = -position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vFacing = abs(dot(normalize(normalMatrix * normal), normalize(mv.xyz))); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `
      varying float vDown, vFacing; uniform float uTime, uThrust;
      ${NOISE}
      void main() {
        float left = max(0.0, 1.0 - vDown);                  // (smoothed edges can overshoot the end a little)
        float flicker = 0.78 + 0.44 * n(uTime * 31.0 + vDown * 9.0);
        float diamonds = 1.0 + 0.8 * pow(max(0.0, sin(vDown * 34.0 - uTime * 3.0)), 6.0) * left;
        float fade = pow(left, 1.6) * pow(max(0.0, vFacing), 2.2) * uThrust * flicker * diamonds;
        vec3 c = mix(vec3(${core}), vec3(${colour}), smoothstep(0.0, 0.45, vDown));
        gl_FragColor = vec4(c * fade * ${power}, 1.0);
        #include <colorspace_fragment>
      }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  m.renderOrder = 3; m.frustumCulled = false;
  return m;
}
/** The light of the jets on the desk. */
function splash() {
  const map = canvasTexture(128, 128, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, w / 2);
    r.addColorStop(0, '#fff'); r.addColorStop(0.2, '#8a8a8a'); r.addColorStop(1, '#000');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, color: 0xff9a4a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.renderOrder = 2;
  return m;
}
/** Grit and haze driven outwards along the desk. */
function dust() {
  const N = 420, geo = new THREE.BufferGeometry(), seed = new Float32Array(N * 4);
  for (let i = 0; i < N * 4; i++) seed[i] = Math.random();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPixels: { value: 500 }, uTime: { value: 0 }, uDust: { value: 0 } },
    vertexShader: `
      attribute vec4 aSeed; uniform float uPixels, uTime, uDust; varying vec3 vColor; varying float vAlpha;
      void main() {
        float age = fract(aSeed.y + uTime * (0.75 + aSeed.z * 0.8)), a = aSeed.x * 6.2831853 + age * (aSeed.w - 0.5);
        float haze = step(0.72, aSeed.w);                                 // most are grit, some are soft puffs
        float r = 0.02 + (1.0 - (1.0 - age) * (1.0 - age)) * (0.075 + 0.09 * aSeed.z);
        vec3 p = vec3(cos(a) * r, 0.003 + age * age * (0.01 + 0.04 * aSeed.w), sin(a) * r * 0.85);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = mix(0.0028, 0.02 + 0.036 * age, haze);
        gl_PointSize = size * uPixels * projectionMatrix[1][1] / -mv.z;
        vColor = mix(vec3(0.76, 0.68, 0.56), vec3(0.45, 0.43, 0.41), haze);
        vAlpha = uDust * (1.0 - age) * smoothstep(0.0, 0.12, age) * mix(1.0, 0.34, haze);
      }`,
    fragmentShader: DOT_FRAG.replace('smoothstep(0.36, 0.5, d)', 'smoothstep(0.05, 0.5, d)'),
    transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.renderOrder = 2;
  trackPixels(points);
  return points;
}

/* ------------------------------------------------------------------ coming in */
/** `spot`: where it lands and which way it faces. */
export function createLander(envMap, deskY, spot) {
  const group = new THREE.Group(), craft = airframe(envMap), hot = [];
  const model = new THREE.Group().add(craft), stand = new THREE.Group().add(model), rig = new THREE.Group().add(stand);
  model.rotation.x = -Math.PI / 2;                         // nose up, belly to the front
  model.scale.setScalar(S);
  stand.position.y = -FEET * S;

  const dark = filmic(new THREE.MeshPhysicalMaterial({ envMap, envMapIntensity: 1.6, color: 0x17181c, metalness: 0.7, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }));
  const metal = filmic(new THREE.MeshPhysicalMaterial({ envMap, envMapIntensity: 1.3, color: 0x55585f, metalness: 1, roughness: 0.34 }));
  const shell = filmic(new THREE.MeshPhysicalMaterial({ envMap, envMapIntensity: 1.7, color: 0x1c1d21, metalness: 0.65, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.15, side: THREE.DoubleSide }));
  const legs = LEGS.map(spec => leg(spec, { shell, metal, dark }, blade(spec.toe.distanceTo(spec.hinge))));
  model.add(...legs.map(l => l.group));
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
    if (o.material.emissive?.getHex() === 0xff7a22) hot.push(o.material);
  });

  const jets = { uTime: { value: 0 }, uThrust: { value: 0 } };
  const flames = [-0.34, 0.34].flatMap(x => [plume(jets, 0.27 * S, 0.1 * S, '1.0, 0.36, 0.06', '0.75, 0.86, 1.0', '2.1'), plume(jets, 0.5 * S, 0.9 * S, '0.5, 0.26, 0.14', '1.0, 0.62, 0.3', '0.55')]
    .map((m, i) => { m.position.set(x * S, (NOZZLE - FEET) * S, 0); m.userData.long = i ? 8.0 : 2.3; return m; }));
  rig.add(...flames);

  const light = splash(), grit = dust(), under = contact(0.14, 0.11, 0.55);
  const prints = LEGS.map(() => contact(0.024, 0.024, 0.9));
  group.add(rig, light, grit, under, ...prints);
  const foot = V(0, 0, 0), turn = new THREE.Euler();

  let where = spot;
  function fly(t) {
    const s = t - AT, k = clamp(s / DOWN, 0, 1), left = 1 - k, after = s - DOWN;
    // it comes down quickly and slows into the last few centimetres, drifting and correcting as it does
    const high = HIGH * (0.86 * Math.pow(left, 2.3) + 0.14 * Math.pow(left, 1.15)) * (1 + 0.06 * Math.sin(k * 9) * left);
    const thrust = s <= 0 ? 0 : after < 0 ? 1 : Math.max(0, 1 - after / 0.4);
    const shake = thrust * 0.0007;
    rig.visible = s > 0;
    rig.position.set(
      where.x + 0.035 * left * left * Math.sin(s * 2.1) + shake * Math.sin(s * 57),
      deskY + high + shake * Math.sin(s * 71),
      where.z + 0.025 * left * left * Math.sin(s * 1.6 + 1));
    turn.set(0.07 * left * Math.sin(s * 2.7), where.yaw + 0.9 * left * left, 0.09 * left * Math.sin(s * 2.1 + 0.6));
    rig.rotation.copy(turn);
    // the legs swing down on the way, and give as the weight comes onto them
    const down = smoothstep(k, 0.3, 0.62);
    const sunk = after > 0 ? 0.55 * Math.exp(-after * 5.5) * Math.sin(Math.min(after * 9, 9.4)) : 0;
    stand.position.y = (-FEET - sunk) * S;
    for (const l of legs) l.set(down, sunk);

    jets.uTime.value = Math.max(0, s); jets.uThrust.value = thrust;
    const room = (high + (NOZZLE - FEET - sunk) * S) / S;          // the jets can't reach below the desk
    for (const f of flames) {
      f.visible = thrust > 0;
      f.scale.y = Math.min(f.userData.long * (0.55 + 0.45 * thrust), room + 0.3) * S;
      f.position.y = (NOZZLE - FEET - sunk) * S;
    }
    const near = 1 - smoothstep(high, 0.03, 0.3);
    for (const m of hot) m.emissiveIntensity = s <= 0 ? 0 : after < 0 ? 0.9 : 0.9 * Math.exp(-after * 1.8) * (after < 2 ? 1 : 0);
    light.position.set(rig.position.x, deskY + 0.0012, rig.position.z);
    light.material.opacity = thrust * (0.06 + 0.44 * near) * (s > 0 ? 1 - smoothstep(high, 0.18, 0.4) : 0);
    light.visible = light.material.opacity > 0.002;
    grit.position.set(where.x, deskY, where.z);
    grit.material.uniforms.uTime.value = Math.max(0, s);
    const settling = after < 0 ? near : Math.max(0, 1 - after / 1.3);
    grit.material.uniforms.uDust.value = s > 0 ? settling : 0;
    grit.visible = grit.material.uniforms.uDust.value > 0.002;
    // shadows, soft from high up and tight where the feet meet the desk
    const close = s > 0 ? Math.max(0, 1 - high / 0.25) : 0;
    under.position.set(rig.position.x, deskY + 0.0008, rig.position.z); under.rotation.y = where.yaw;
    under.material.opacity = 0.55 * close; under.visible = close > 0;
    prints.forEach((p, i) => {
      const { x, y } = LEGS[i].toe;
      foot.set(x * S, 0, -y * S).applyEuler(rig.rotation).add(rig.position);
      p.position.set(foot.x, deskY + 0.001, foot.z);
      p.material.opacity = s > 0 ? 0.9 * Math.max(0, 1 - high / 0.03) : 0; p.visible = p.material.opacity > 0;
    });
  }

  fly(99);
  return {
    group, fly, body: model,
    /** Roughly the room it takes up, in the model's own units: the wings and legs, then the nose. */
    boxes: [new THREE.Box3(V(-3.6, -2.6, FEET), V(3.6, 2.6, -0.6)), new THREE.Box3(V(-1.5, -1, -0.6), V(1.5, 1, 5))],
    END: AT + DOWN + 2.1,
    /** Moves where it lands. */
    place(to, t) { where = to; fly(t); },
  };
}
