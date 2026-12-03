import * as THREE from 'three';
import { DOT_VERT, DOT_FRAG, trackPixels } from './cloud.js';
import { createStage } from './stage.js';

/* The details page. The company's name lifts off the laptop's screen and grows into the page's
   top-left corner while the desk disappears; its story and a slowly turning figure follow. */

const COUNT = 9600;
const TAU = Math.PI * 2;
// The page arrives in order: the title flies to its corner, then the story, and only then the visuals.
const STORY_AT = 0.95, STORY_STEP = 0.14, STORY_TIME = 0.7;     // seconds; the CSS delays on .role match these

/* One abstract figure of dots per company, picked by `visual` in content.js. Each returns a point, about one
   unit across, for index i of n. */
const FIGURES = {
  // nested gimbal rings
  gyro(i, n) {
    const ring = i % 3, R = 1.08 - ring * 0.29, lane = Math.floor(i / 3) % 8, per = Math.ceil(n / 24);
    const a = Math.floor(i / 24) / per * TAU, h = (lane / 7 - 0.5) * 0.17;
    const p = new THREE.Vector3(Math.cos(a) * R, h, Math.sin(a) * R);
    return p.applyEuler(new THREE.Euler([0.35, 1.45, 0.8][ring], 0, [0.2, 0.5, -1.1][ring]));
  },
  // stacked discs
  stack(i, n) {
    const disc = i % 5, j = Math.floor(i / 5), m = Math.floor(n / 5), y = (disc - 2) * 0.4;
    if (j < m * 0.5) { const lane = j % 8, a = Math.floor(j / 8) / (m / 16) * TAU; return new THREE.Vector3(Math.cos(a) * 0.86, y + (lane / 7 - 0.5) * 0.2, Math.sin(a) * 0.86); }
    const q = (j - m * 0.5) / (m * 0.5), ring = 1 + Math.floor(q * 7), a = (q * 7 % 1) * TAU;
    return new THREE.Vector3(Math.cos(a) * 0.86 * ring / 8, y + 0.1, Math.sin(a) * 0.86 * ring / 8);
  },
  // ripples spreading from a centre
  signal(i, n) {
    const rings = 34, ring = Math.floor(Math.sqrt((i + 0.5) / n) * rings) + 1, a = i * 2.399963;
    return new THREE.Vector3(Math.cos(a) * 1.25 * ring / rings, 0, Math.sin(a) * 1.25 * ring / rings);
  },
  // a globe of meridians and parallels
  globe(i, n) {
    const lines = 26, line = i % lines, s = Math.floor(i / lines) / Math.floor(n / lines);
    if (line < 12) { const a = line / 12 * Math.PI, b = s * TAU; return new THREE.Vector3(Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)); }
    const lat = (line - 11) / 15 * Math.PI - Math.PI / 2, b = s * TAU;
    return new THREE.Vector3(Math.cos(lat) * Math.cos(b), Math.sin(lat), Math.cos(lat) * Math.sin(b));
  },
  // ridgelines of a landscape
  terrain(i, n) {
    const rows = 40, row = i % rows, x = Math.floor(i / rows) / Math.floor(n / rows) * 2 - 1, z = row / (rows - 1) * 2 - 1;
    const hill = Math.exp(-2.6 * (x * x + z * z * 0.8));
    const y = hill * (0.62 + 0.3 * Math.sin(x * 9 + z * 3) * Math.cos(z * 7 - x * 2) + 0.12 * Math.sin(x * 23 + row)) + 0.03 * Math.sin(x * 14 + z * 9);
    return new THREE.Vector3(x * 1.25, y - 0.2, z * 1.1);
  },
};
const TILT = { gyro: 0.25, stack: 0.42, signal: 0.62, globe: 0.3, terrain: 0.5 };

export function createDetail(renderer, { reduceMotion = false, onBack } = {}) {
  const page = document.getElementById('detail');
  const title = page.querySelector('h2'), story = page.querySelector('.detail-story');
  page.querySelector('.detail-back').addEventListener('click', () => onBack?.());

  /* ---------- the figure ---------- */
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  cam.position.z = 6;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(Float32Array.from({ length: COUNT }, Math.random), 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPixels: { value: 500 }, uTime: { value: 0 }, uForm: { value: 0 }, uWave: { value: 0 }, uTilt: { value: 0.3 }, uDot: { value: 0.013 }, uDim: { value: 1 } },
    vertexShader: `${DOT_VERT}
      attribute float aRand;
      uniform float uTime, uForm, uWave, uTilt, uDot, uDim;
      mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
      void main() {
        vec3 p = position;
        float r = length(p.xz);
        p.y += uWave * 0.17 * sin(r * 11.0 - uTime * 1.6) * smoothstep(1.35, 0.1, r);
        p *= 1.0 + 0.02 * sin(uTime * 0.8 + p.y * 3.0);
        // gathers out of loose dust
        float k = clamp(uForm * 1.6 - aRand * 0.6, 0.0, 1.0); k = 1.0 - pow(1.0 - k, 3.0);
        float a = aRand * 211.0;
        p = mix(vec3(cos(a), sin(a * 1.7), sin(a)) * (1.4 + fract(a) * 1.3), p, k);
        p.xz = rot(uTime * 0.14 + (1.0 - k) * 1.5) * p.xz;
        p.yz = rot(uTilt) * p.yz;
        float front = smoothstep(-1.2, 1.2, p.z);
        vec3 color = mix(mix(vec3(0.10, 0.13, 0.19), vec3(0.86, 0.9, 0.96), front * front), vec3(0.03, 0.15, 1.0), step(aRand, 0.12) * 0.9);
        dot3(modelViewMatrix * vec4(p, 1.0), uDot * (0.6 + 0.7 * front), color, k * uDim * (0.2 + 0.8 * front));
      }`,
    fragmentShader: DOT_FRAG,
    transparent: true, depthWrite: false,
  });
  const figure = new THREE.Points(geo, mat);
  figure.frustumCulled = false;
  trackPixels(figure);
  scene.add(figure);
  let form = 0, formTo = 0, wait = 0, visual = null;         // `visual`: still to come, `wait` seconds from now

  /* ---------- the models (visual: 'craft' or 'oracle') ---------- */
  // It has its own canvas between the title and the story; the haze behind it is drawn on the main one.
  // The smoke is soft and slow, so it's worked out on a small canvas and stretched; the light on it is done in full.
  const NOISE = `
    float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }`;
  const FLAT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const smoke = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }), aspect = { value: 1 };
  const smokeScene = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uTime: mat.uniforms.uTime, uAspect: aspect },
    vertexShader: FLAT,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime, uAspect;
      ${NOISE}
      float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; } return s; }
      void main() {
        vec2 p = vec2(vUv.x * uAspect, vUv.y) * 1.7;
        vec2 drift = vec2(uTime * 0.02, uTime * 0.012);
        gl_FragColor = vec4(smoothstep(0.32, 0.95, fbm(p - drift + 1.3 * fbm(p * 0.8 - drift * 0.6))), 0.0, 0.0, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  })));
  const haze = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uOn: { value: 0 }, tSmoke: { value: smoke.texture } },
    vertexShader: FLAT,
    fragmentShader: `
      varying vec2 vUv; uniform float uOn; uniform sampler2D tSmoke;
      ${NOISE}
      void main() {
        float smoke = texture2D(tSmoke, vUv).r;
        vec2 c = (vUv - vec2(0.7, 0.6)) * vec2(1.0, 0.85);
        float lit = exp(-dot(c, c) * 5.5);
        vec3 col = vec3(0.075, 0.09, 0.12) * lit * (0.1 + smoke);
        col += vec3(0.01, 0.02, 0.06) * lit * smoke;
        gl_FragColor = vec4(vec3(0.0274, 0.0314, 0.0392) + col * uOn + (h(gl_FragCoord.xy) - 0.5) / 160.0, uOn);
      }`,
    transparent: true, depthTest: false, depthWrite: false,
  }));
  haze.frustumCulled = false; haze.renderOrder = -1; haze.visible = false;
  scene.add(haze);
  let stage = null, staged = false, size = [innerWidth, innerHeight, 1];
  /** Builds the models and gets them ready to draw; without them, their pages show a figure like the others. */
  async function prepare() {
    const c = document.createElement('canvas');
    c.className = 'detail-craft'; c.setAttribute('aria-hidden', 'true');
    title.after(c);
    try {
      const made = createStage(c, { reduceMotion });
      made.resize(...size);
      await made.warm();
      stage = made;
      stage.resize(...size);
    } catch (e) { console.warn('models unavailable', e); c.remove(); }
  }

  const shapes = Object.fromEntries(Object.entries(FIGURES).map(([name, make]) => {
    const a = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) make(i, COUNT).toArray(a, i * 3);
    return [name, a];
  }));
  function setFigure(name) {
    if (!shapes[name]) name = 'globe';
    geo.attributes.position.array.set(shapes[name]);
    geo.attributes.position.needsUpdate = true;
    mat.uniforms.uWave.value = name === 'signal' ? 1 : 0;
    mat.uniforms.uTilt.value = TILT[name];
  }

  /* ---------- the page ---------- */
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  function fill(item) {
    title.textContent = item.title;
    story.replaceChildren(...item.roles.map((role, i) => {
      const s = el('section', 'role');
      s.style.setProperty('--i', i);
      s.append(el('h3', '', role.title));
      if (role.meta) s.append(el('p', 'role-meta', role.meta));
      if (!role.body) s.append(el('p', 'role-soon', 'Details coming soon.'));
      else {
        let list = null;
        for (const p of role.body) {
          if (p.startsWith('• ')) { if (!list) s.append(list = el('ul')); list.append(el('li', '', p.slice(2))); } else { list = null; s.append(el('p', '', p)); }
        }
      }
      return s;
    }));
  }

  /** The transform that puts the page's title exactly over the one on the laptop: baseline start (x, y), font size. */
  function over(src) {
    const r = title.getBoundingClientRect(), size = parseFloat(getComputedStyle(title).fontSize), s = src.size / size;
    const g = document.createElement('canvas').getContext('2d');
    g.font = `800 100px "Prompt", sans-serif`;
    const m = g.measureText('H'), A = m.fontBoundingBoxAscent / 100, D = m.fontBoundingBoxDescent / 100;
    const baseline = r.height / 2 + (A - D) / 2 * size;         // one line, centred in its line box
    return `translate(${src.x - r.left}px, ${src.y - baseline * s - r.top}px) scale(${s})`;
  }
  const move = (frames, dur) => title.animate(frames, { duration: reduceMotion ? 1 : dur, easing: 'cubic-bezier(.65,0,.15,1)', fill: 'both' });
  let flight = null;

  /* Scrolling down past the end of the story swaps the aircraft; scrolling up only ever scrolls the story. */
  const nextBtn = page.querySelector('.detail-next');
  function label(i) {
    const NAMES = stage.names;
    nextBtn.querySelector('.now').textContent = `${i + 1}/${NAMES.length} ${NAMES[i]}`;
    nextBtn.querySelector('.then').textContent = NAMES[(i + 1) % NAMES.length];
  }
  const swap = () => { const i = stage.next(); if (i >= 0) label(i); };
  const canSwap = () => staged && !visual && !!stage.names && page.classList.contains('open');
  const atEnd = () => page.scrollTop + page.clientHeight >= page.scrollHeight - 2;
  nextBtn.addEventListener('click', () => { if (canSwap()) swap(); });
  let lastWheel = 0, used = false;
  page.addEventListener('wheel', e => {
    if (!canSwap() || e.ctrlKey || innerWidth < 900) return;     // ctrl+wheel is zoom; on narrow screens the button does it
    if (e.timeStamp - lastWheel > 160) used = !atEnd();          // a new gesture: one swap each, and only if it began at the end
    lastWheel = e.timeStamp;
    if (e.deltaY <= 0 || !atEnd()) return;
    e.preventDefault();
    if (!used) { used = true; swap(); }
  }, { passive: false });
  page.addEventListener('keydown', e => {
    if (!canSwap() || !atEnd() || !(e.key === 'ArrowDown' || e.key === 'PageDown')) return;
    e.preventDefault(); if (!e.repeat) swap();
  });

  /** The story is in place: bring on whatever goes with it. */
  function arrive() {
    if (staged) {
      stage.show(visual);
      page.classList.toggle('has-next', !!stage.names);
      if (stage.names) label(0);
    }
    visual = null; formTo = 1;
  }

  function drawFigure() {
    if (haze.visible) { renderer.setRenderTarget(smoke); renderer.render(smokeScene, cam); renderer.setRenderTarget(null); }
    renderer.clearDepth();
    renderer.render(scene, cam);
  }

  return {
    prepare,
    /** Draws everything once, so opening a page never has to wait for it. */
    warm() {
      figure.visible = haze.visible = true;
      haze.material.uniforms.uOn.value = 1;
      drawFigure();
      haze.material.uniforms.uOn.value = 0;
    },
    open(item, src) {
      staged = !!stage?.has(item.visual);
      page.classList.toggle('has-craft', staged);
      fill(item);
      if (!staged) setFigure(item.visual);
      figure.visible = !staged; haze.visible = staged;
      page.hidden = false; page.scrollTop = 0;
      page.classList.remove('leaving');
      flight?.cancel();
      flight = move([{ transform: over(src) }, { transform: 'none' }], 1000);
      form = formTo = 0; visual = item.visual;
      wait = STORY_AT + (item.roles.length - 1) * STORY_STEP + STORY_TIME;
      page.classList.remove('has-next');
      if (staged) stage.hide();
      if (reduceMotion) { arrive(); form = 1; }
      requestAnimationFrame(() => page.classList.add('open'));
      page.focus({ preventScroll: true });
    },
    close(src, done) {
      page.classList.remove('open'); page.classList.add('leaving');
      formTo = 0; visual = null;
      if (staged) stage.hide();
      flight?.cancel();
      flight = move([{ transform: 'none' }, { transform: over(src) }], 850);
      flight.finished.then(() => { done?.(); page.hidden = true; page.classList.remove('leaving'); flight?.cancel(); flight = null; }, () => {});
    },
    resize(w, h, ratio) {
      size = [w, h, ratio];
      cam.aspect = w / h; cam.updateProjectionMatrix();
      const wide = w >= 900, halfH = 6 * Math.tan(THREE.MathUtils.degToRad(15)), halfW = halfH * cam.aspect;
      // beside the story when there's room, otherwise faintly behind it
      figure.position.set(wide ? halfW * 0.46 : 0, wide ? -0.05 : -halfH * 0.35, 0);
      figure.scale.setScalar(wide ? Math.min(halfH * 0.66, halfW * 0.4) : halfW * 0.8);
      aspect.value = cam.aspect;
      smoke.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
      stage?.resize(...size);
      mat.uniforms.uDim.value = wide ? 1 : 0.13;
    },
    update(dt) {
      if (visual && (wait -= dt) <= 0) arrive();
      form = reduceMotion ? formTo : form + Math.sign(formTo - form) * Math.min(Math.abs(formTo - form), dt / (formTo ? 1.9 : 0.6));
      mat.uniforms.uForm.value = form;
      haze.material.uniforms.uOn.value = form * form * (3 - 2 * form);
      if (staged && !visual) stage.update(dt);
      if (!reduceMotion) mat.uniforms.uTime.value += dt;
    },
    render() { if (form > 0.001) drawFigure(); if (staged && !visual) stage.render(); },
  };
}
