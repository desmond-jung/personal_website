import * as THREE from 'three';
import { studio, surface } from './kit.js';
import { LIGHT } from './device.js';
import { buildRoadrunner, markings, weave, AMBER } from './roadrunner.js';
import { buildFury, BASE_R, HOVER } from './fury.js';

/* The aircraft on the Anduril page, as an act for stage.js: how Roadrunner (roadrunner.js) and Fury (fury.js) look
   there and take turns. */

const { smoothstep, lerp, clamp } = THREE.MathUtils, V = (x, y, z) => new THREE.Vector3(x, y, z);

// Nose up, to the right and a little towards the viewer, its back turned to us and rolled slightly.
const NOSE = new THREE.Vector3(0.74, 0.62, 0.27).normalize();
const UP = new THREE.Vector3(0, 0, 1).addScaledVector(NOSE, -NOSE.z).normalize().applyAxisAngle(NOSE, 0.36);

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
export function createCraft({ renderer, uWords, reduceMotion }) {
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
  const where = { uMid: { value: new THREE.Vector3() }, uSize: { value: 1 }, uWords };
  const mat = surface(where, ROAD_FADE);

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
  const craft = buildRoadrunner(M, { small: LIGHT });

  const rig = new THREE.Group(); rig.add(craft); scene.add(rig);

  /* ---------- pose ---------- */
  craft.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(UP.clone().cross(NOSE), UP, NOSE));

  /* ---------- Fury and its platform ---------- */
  const TILT = 0.33;                                           // seen from a little above
  const fury = buildFury({ mat: surface(where, FURY_FADE), envMap: studio(renderer, furyLights), uWords });
  const deck = new THREE.Group(), hover = new THREE.Group();   // the platform, and the aircraft above it
  deck.add(fury.base); hover.add(fury.craft);
  deck.rotation.x = hover.rotation.x = TILT;
  scene.add(deck, hover);

  /* ---------- the sequence ---------- */
  const SLIDE = 1.9, SPIN = Math.PI * 2 / 26, FACING = -0.86;
  const out = k => 1 - Math.pow(1 - clamp(k, 0, 1), 3.2), away = k => Math.pow(clamp(k, 0, 1), 2.4);
  const rest = V(0, 0, 0), spot = V(0, 0, 0), heading = V(NOSE.x, NOSE.y, 0).normalize(), lift = V(0, 1, 0).applyAxisAngle(V(1, 0, 0), TILT);
  // `t` runs from the moment `shown` (0 Roadrunner, 1 Fury) was asked for; `swap` is whether it replaced the other one
  let shown = 0, swap = false, t = 99, turn = 0, travel = 1, drop = 1, size = 1;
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
  }

  const all = () => { for (const o of [rig, deck, hover]) o.visible = true; };
  return {
    scenes: [scene],
    /** Everything there is to draw, for getting it ready. */
    compile() { all(); return renderer.compileAsync(scene, cam); },
    warm() { all(); renderer.render(scene, cam); place(); },
    show() { shown = 0; swap = false; t = reduceMotion ? 99 : 0; place(); },
    names: ['Roadrunner', 'Fury'],
    /** Swap to the other aircraft. Returns which one is coming (0 Roadrunner, 1 Fury), or -1 if it's still mid-change. */
    next() {
      if (t < length() - 0.5) return -1;
      shown = 1 - shown; swap = true; t = reduceMotion ? 99 : 0;
      if (shown) turn = reduceMotion ? 0 : -SPIN * 4.2;        // so it arrives showing its best side
      place();
      return shown;
    },
    resize(w, h) {
      cam.aspect = w / h; cam.position.set(0, 0, 15); cam.updateProjectionMatrix();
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
      if (t >= length() && !spinning) return false;
      t += dt;
      if (!reduceMotion) turn += dt * SPIN;
      place();
      return true;
    },
    draw() { renderer.render(scene, cam); },
  };
}
