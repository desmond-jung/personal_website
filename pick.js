import * as THREE from 'three';
import { LIGHT } from './device.js';

/* Choosing things on the desk: what's under the pointer, and a yellow line round whatever is chosen. */

const LAYER = 1, COLOUR = 0xffd02e;

/** `things`: { name: { body, boxes: [[object, Box3], …] } }. The boxes, in the objects' own space, are what the pointer feels. */
export function createPicker(renderer, scene, things) {
  /* ---------- what's under the pointer ---------- */
  const ray = new THREE.Ray(), inv = new THREE.Matrix4(), at = new THREE.Vector3();
  function hit(r) {
    let best = null, near = Infinity;
    for (const [name, { boxes }] of Object.entries(things)) for (const [o, box] of boxes) {
      o.updateWorldMatrix(true, false);
      if (!ray.copy(r).applyMatrix4(inv.copy(o.matrixWorld).invert()).intersectBox(box, at)) continue;
      const d = at.applyMatrix4(o.matrixWorld).distanceTo(r.origin);
      if (d < near) { near = d; best = name; }
    }
    return best;
  }

  /* ---------- the line ---------- */
  // The chosen thing is drawn as a white shape, with whatever stands in front of it cut out; the line is drawn round that.
  // The shape is only drawn again when something has moved, so a choice that just sits there costs next to nothing.
  const flat = on => new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `void main() { gl_FragColor = vec4(${on ? '1.0' : '0.0'}); }`,
    side: THREE.DoubleSide, blending: THREE.NoBlending,
  });
  const white = flat(true), black = flat(false);
  const shape = new THREE.WebGLRenderTarget(1, 1, { samples: LIGHT ? 0 : 4 });
  const line = new THREE.ShaderMaterial({
    uniforms: { tShape: { value: shape.texture }, uPx: { value: new THREE.Vector2() }, uWide: { value: 2 }, uOn: { value: 0 }, uColour: { value: new THREE.Color(COLOUR) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D tShape; uniform vec2 uPx; uniform float uWide, uOn; uniform vec3 uColour;
      void main() {
        float own = texture2D(tShape, vUv).r, edge = 0.0, glow = 0.0;
        for (int i = 0; i < 16; i++) {
          float a = float(i) * 0.3926991; vec2 d = vec2(cos(a), sin(a)) * uPx * uWide;
          edge = max(edge, max(texture2D(tShape, vUv + d).r, texture2D(tShape, vUv + d * 0.5).r));
          glow += texture2D(tShape, vUv + d * 2.4).r + texture2D(tShape, vUv + d * 4.2).r;
        }
        float a = max(edge, glow / 32.0 * 0.5) * (1.0 - own) * uOn;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColour, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthTest: false, depthWrite: false,
  });
  const overlay = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), line)), overCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  overlay.children[0].frustumCulled = false;

  const clear = new THREE.Color();
  let solid = null, chosen = null, drawn = null, on = 0;
  function drawShape(cam) {
    if (!solid) {
      solid = [];
      const owner = new Map();
      for (const [name, { body }] of Object.entries(things)) body.traverse(o => owner.set(o, name));
      scene.traverse(o => { if (o.isMesh && o.material && !o.material.transparent) { o.layers.enable(LAYER); solid.push([o, owner.get(o)]); } });
    }
    const own = solid.map(([o, name]) => { const m = o.material; o.material = name === drawn ? white : black; return m; });
    const was = cam.layers.mask, alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    cam.layers.set(LAYER); renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(shape); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
    cam.layers.mask = was; renderer.setClearColor(clear, alpha);
    solid.forEach(([o], i) => { o.material = own[i]; });
  }

  return {
    hit,
    names: Object.keys(things),
    get chosen() { return chosen; },
    choose(name) { chosen = name; },
    resize(w, h, ratio) { shape.setSize(w, h); line.uniforms.uPx.value.set(1 / w, 1 / h); line.uniforms.uWide.value = 2.6 * ratio; },
    /** Draws the line over the finished picture. `moved`: the things or the camera aren't where they were last time. */
    draw(cam, dt, moved) {
      if (chosen && chosen !== drawn) { drawn = chosen; on = 0; moved = true; }     // the new line fades in; the old one is just gone
      on += ((chosen ? 1 : 0) - on) * (1 - Math.exp(-dt * 18));
      if (!chosen && on < 0.01) { on = 0; drawn = null; }
      if (!drawn) return;
      if (moved) drawShape(cam);
      line.uniforms.uOn.value = on;
      renderer.render(overlay, overCam);
    },
    /** Gets everything above ready, unseen. */
    warm(cam) { drawn = Object.keys(things)[0]; drawShape(cam); line.uniforms.uOn.value = 0.001; renderer.render(overlay, overCam); drawn = null; },
  };
}
