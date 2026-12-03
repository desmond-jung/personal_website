import * as THREE from 'three';

/* The laptop's idle screen: a slowly turning, breathing ring made of points. Entering the laptop
   unrolls it into the menu: the points stream to the categories' names, left to right, and the printed
   lettering appears under them as they land (see SHOWN, used by the screen in main.js). */

const RINGS = 176, PER_RING = 72, COUNT = RINGS * PER_RING;

/** GLSL shared with the screen: how far along a point is that lands `at` (0 left to 1 right) of the way across the words. */
export const ARRIVE = `
  float arrive(float morph, float at) {
    float k = clamp(morph * 1.7 - at * 0.7, 0.0, 1.0);
    return k * k * k * (k * (k * 6.0 - 15.0) + 10.0);
  }`;

/** Shared by the points here and on the details page: a round dot of a given size in world units. */
export const DOT_VERT = `
  uniform float uPixels;                       // half the height of what's being drawn to, in pixels
  varying vec3 vColor; varying float vAlpha;
  void dot3(vec4 mv, float size, vec3 color, float alpha) {
    gl_Position = projectionMatrix * mv;
    float px = size * uPixels * projectionMatrix[1][1] / -mv.z;
    gl_PointSize = max(px, 1.4);
    vColor = color;
    vAlpha = alpha * min(1.0, (px * px) / (1.4 * 1.4));   // dots too small to draw get fainter instead
  }`;
export const DOT_FRAG = `
  varying vec3 vColor; varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(vColor, vAlpha * (1.0 - smoothstep(0.36, 0.5, d)));
    if (gl_FragColor.a < 0.004) discard;
    #include <colorspace_fragment>
  }`;
/** Dot sizes depend on the target: the desk's reflection is drawn much smaller than the page. */
export function trackPixels(points) {
  const size = new THREE.Vector2();
  points.onBeforeRender = renderer => {
    const rt = renderer.getRenderTarget();
    points.material.uniforms.uPixels.value = (rt ? rt.height : renderer.getDrawingBufferSize(size).y) / 2;
    points.material.uniformsNeedUpdate = true;
  };
}

export function createCloud({ SW, SH, CW, CH }) {
  const uv = new Float32Array(COUNT * 2), rand = new Float32Array(COUNT), text = new Float32Array(COUNT * 2);
  for (let i = 0; i < COUNT; i++) {
    uv[i * 2] = Math.floor(i / PER_RING) / RINGS;
    uv[i * 2 + 1] = (i % PER_RING) / PER_RING;
    rand[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
  geo.setAttribute('aUV', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));
  geo.setAttribute('aText', new THREE.BufferAttribute(text, 2));

  const PX = SW / CW;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uPixels: { value: 500 }, uTime: { value: 0 }, uMorph: { value: 0 }, uAlpha: { value: 1 },
      uTouch: { value: new THREE.Vector4() }, uTouched: { value: 0 }, uScale: { value: SH * 0.27 }, uDot: { value: PX * 8.5 }, uTextDot: { value: PX * 4.6 }, uAcross: { value: new THREE.Vector2(0, 1) },
    },
    vertexShader: `${DOT_VERT}${ARRIVE}
      attribute vec2 aUV, aText; attribute float aRand;
      uniform float uTime, uMorph, uAlpha, uScale, uDot, uTextDot, uTouched;
      uniform vec2 uAcross;                      // where the words begin and end, across the screen
      uniform vec4 uTouch;                       // the cursor: where it is, and how it's moving
      const float TAU = 6.2831853;
      mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
      void main() {
        float u = aUV.x * TAU, v = aUV.y * TAU, t = uTime;
        // a ring whose tube swells, pinches and twists as it turns
        float r = 0.46 + 0.15 * sin(3.0 * u + t * 0.55) + 0.07 * sin(5.0 * u - 2.0 * v + t * 0.8);
        vec3 p = vec3((1.0 + r * cos(v)) * cos(u), (1.0 + r * cos(v)) * sin(u), r * sin(v));
        p += 0.13 * vec3(sin(2.1 * p.y + t * 0.6), sin(2.3 * p.z + t * 0.5), sin(1.9 * p.x + t * 0.7));
        vec3 n = vec3(cos(v) * cos(u), cos(v) * sin(u), sin(v));
        float ax = 0.95 + 0.3 * sin(t * 0.23), az = t * 0.16, ay = 0.35 * sin(t * 0.17);
        p.xy = rot(az) * p.xy; n.xy = rot(az) * n.xy;
        p.yz = rot(ax) * p.yz; n.yz = rot(ax) * n.yz;
        p.xz = rot(ay) * p.xz; n.xz = rot(ay) * n.xz;
        vec2 form = p.xy / (1.0 - p.z * 0.13) * uScale;

        // the cursor pushes the points near it aside, drags them along and sends ripples through the rest
        vec2 off = (form - uTouch.xy) / uScale;
        float far = length(off), near = exp(-far * far * 5.5) * uTouched;
        vec2 away = off / max(far, 0.02);
        form += uScale * (away * (0.34 * near * smoothstep(0.0, 0.25, far) + 0.035 * sin(far * 15.0 - t * 7.0) * exp(-far * 1.9) * uTouched)
              + clamp(uTouch.zw / uScale * 0.22, -0.5, 0.5) * near);

        // stream to the words from left to right, with a loose swirl on the way
        float across = clamp((aText.x - uAcross.x) / (uAcross.y - uAcross.x), 0.0, 1.0);
        float k = arrive(uMorph, clamp(across + (aRand - 0.5) * 0.12, 0.0, 1.0));
        float a = aRand * TAU + k * 4.0, loose = sin(k * 3.14159) * (0.15 + 0.5 * aRand);
        vec2 at = mix(form, aText, k) + vec2(cos(a), sin(a)) * loose * uScale * 0.55;

        float lit = 0.5 + 0.5 * dot(n, normalize(vec3(-0.45, 0.6, 0.65)));
        float front = smoothstep(-1.1, 1.1, p.z);
        vec3 silver = mix(vec3(0.16, 0.19, 0.25), vec3(0.86, 0.9, 0.96), lit * lit);
        vec3 blue = vec3(0.03, 0.15, 1.0);
        vec3 formColor = mix(silver, blue, step(aRand, 0.1) * 0.9 + 0.35 * pow(1.0 - abs(n.z), 3.0) * step(0.1, aRand));
        formColor = mix(formColor, vec3(0.25, 0.55, 1.0), min(1.0, near * 1.1)); front = mix(front, 1.0, near * 0.7);
        dot3(modelViewMatrix * vec4(at, 0.0004, 1.0),
          mix(uDot * (0.5 + 0.75 * front), uTextDot, k),
          mix(formColor, vec3(0.88, 0.9, 0.93), k),
          uAlpha * mix(0.25 + 0.75 * front, 1.0, k) * (1.0 - smoothstep(0.72, 0.96, k)));   // gone as the print appears
      }`,
    fragmentShader: DOT_FRAG,
    transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  trackPixels(points);

  /** Where every dot goes in the menu. `lines`: [{ text, x, y, font }] in canvas pixels. */
  function setText(lines) {
    const c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    const g = c.getContext('2d', { willReadFrequently: true });
    const left = Math.min(...lines.map(l => l.box[0])), right = Math.max(...lines.map(l => l.box[2]));
    mat.uniforms.uAcross.value.set((left / CW - 0.5) * SW, (right / CW - 0.5) * SW);
    const per = COUNT / lines.length;
    lines.forEach((l, n) => {
      g.clearRect(0, 0, CW, CH);
      if (!l.text) return;
      g.fillStyle = '#fff'; g.font = l.font; g.textBaseline = 'alphabetic';
      g.fillText(l.text, l.x, l.y);
      const { data } = g.getImageData(0, 0, CW, CH), ink = [];
      for (let x = 0; x < CW; x += 2) for (let y = 0; y < CH; y += 2) if (data[(y * CW + x) * 4 + 3] > 128) ink.push(x, y);
      const have = ink.length / 2;
      // walking the ink column by column turns neighbouring rings into neighbouring slices of the word
      for (let i = 0; i < per; i++) {
        const j = Math.min(have - 1, Math.floor((i + Math.random()) / per * have)) * 2, at = (Math.round(n * per) + i) * 2;
        text[at] = ((ink[j] + Math.random() * 2) / CW - 0.5) * SW;
        text[at + 1] = (0.5 - (ink[j + 1] + Math.random() * 2) / CH) * SH;
      }
    });
    c.width = c.height = 0;                                    // done with it: hand the memory back
    geo.attributes.aText.needsUpdate = true;
  }

  const u = mat.uniforms;
  return {
    points, setText,
    set morph(k) { u.uMorph.value = k; },
    get morph() { return u.uMorph.value; },
    set alpha(a) { u.uAlpha.value = a; points.visible = a > 0.001; },
    update(dt) { u.uTime.value += dt; },
    touch(x, y, vx, vy, on) { u.uTouch.value.set(x, y, vx, vy); u.uTouched.value = on; },
  };
}
