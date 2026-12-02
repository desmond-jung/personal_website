import * as THREE from 'three';

/* The second aircraft on the Anduril page: an original model built here in code, after photos of Fury,
   hovering over a round platform. Model space: nose towards +z, top towards +y, about ten units long. */

const { smoothstep, lerp } = THREE.MathUtils;
const YELLOW = '#d9d63c', V = (x, y, z) => new THREE.Vector3(x, y, z);
export const BASE_R = 5.3, HOVER = 2.0;

export function buildFury({ mat, curve, turned, canvasTexture, merge, envMap, fade, uWords }) {
  /* ---------- the body: a rounded ridge above a sharp side crease, flatter below ---------- */
  const wide = curve([[5, 0.004], [4.6, 0.19], [4, 0.45], [3, 0.76], [2, 0.94], [1, 1.03], [0, 1.06], [-1.5, 1.05], [-3, 0.94], [-4, 0.78], [-5, 0.58]]);
  const high = curve([[5, 0.004], [4.6, 0.15], [4, 0.35], [3, 0.62], [2, 0.82], [1, 0.94], [0, 0.97], [-1, 0.91], [-2.4, 0.94], [-3.2, 0.9], [-4, 0.76], [-5, 0.52]]);
  const deep = curve([[5, 0.003], [4, 0.1], [3, 0.17], [2, 0.23], [1, 0.3], [0, 0.42], [-1, 0.5], [-3, 0.5], [-4, 0.46], [-5, 0.44]]);
  const tail = z => smoothstep(-z, 2.6, 4.8);                // the sections turn round towards the exhaust
  const ridge = (x, z) => high(z) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / wide(z), 2)), lerp(0.84, 0.5, tail(z)));
  const belly = (x, z) => -deep(z) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / wide(z), lerp(4, 2, tail(z)))), lerp(1, 0.5, tail(z)));
  const A = 1.75, ZM = 5.2, NX = 120, NZ = 260;              // markings are laid out by distance around the body from the spine
  /** How far it is around the body from the spine to the side crease. */
  const around = z => {
    let d = 0, px = 0, py = ridge(0, z);
    for (let i = 1; i <= 40; i++) { const x = wide(z) * Math.sin(i / 40 * Math.PI / 2), y = ridge(x, z); d += Math.hypot(x - px, y - py); px = x; py = y; }
    return d;
  };
  function geometry(pos, uv, idx) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function shell(side) {
    const pos = [], uv = [], idx = [], f = side > 0 ? ridge : belly;
    for (let j = 0; j <= NZ; j++) {
      const z = 5 - 10 * Math.pow(j / NZ, 1.35), row = [];
      for (let i = 0; i <= NX; i++) { const x = wide(z) * Math.sin((i / NX * 2 - 1) * Math.PI / 2); row.push([x, f(x, z)]); }
      const d = [0]; for (let i = 1; i <= NX; i++) d.push(d[i - 1] + Math.hypot(row[i][0] - row[i - 1][0], row[i][1] - row[i - 1][1]));
      row.forEach(([x, y], i) => { pos.push(x, y, z); uv.push((A - (d[i] - d[NX / 2])) / (2 * A), (z + ZM) / (2 * ZM)); });
    }
    const w = NX + 1;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const a = j * w + i, b = a + 1, c = a + w, e = c + 1;
      side > 0 ? idx.push(a, b, c, b, e, c) : idx.push(a, c, b, b, c, e);
    }
    return geometry(pos, uv, idx);
  }

  /** A wing or fin: an aerofoil stretched from root to tip. `n` is its thickness direction, `map` gives its uv. */
  function foil(root, tip, n, map) {
    const J = 48, I = 36, pos = [], uv = [], idx = [], p = V(0, 0, 0);
    const half = c => 5 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
    for (let j = 0; j <= J; j++) {
      const s = j / J, chord = lerp(root.chord, tip.chord, s);
      const t = lerp(root.t, tip.t, s) * (1 + 1.6 * Math.exp(-s / 0.07)) * Math.sqrt(Math.max(0, 1 - Math.pow(s, 60)));   // flared into the body, closed at the tip
      for (let i = -I; i <= I; i++) {
        const c = Math.pow(Math.abs(i) / I, 1.7), side = i < 0 ? 1 : -1;
        p.lerpVectors(root.at, tip.at, s); p.z -= c * chord; p.addScaledVector(n, side * half(c) * t * chord);
        pos.push(p.x, p.y, p.z); uv.push(...map(p, side));
      }
    }
    const w = 2 * I + 1;
    for (let j = 0; j < J; j++) for (let i = 0; i < 2 * I; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d); }
    // the first half of each row is the +n side: make sure it faces that way
    const q = k => V(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]), k = 20 * w + 12, face = q(k + w).sub(q(k)).cross(q(k + 1).sub(q(k)));
    if (face.dot(n) < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    return geometry(pos, uv, idx);
  }

  /* ---------- paint ---------- */
  const seamOn = (g, X, Y) => (pts, w = 1) => {
    g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)));
    g.strokeStyle = 'rgba(176,184,196,0.5)'; g.lineWidth = 7 * w; g.stroke();
    g.strokeStyle = '#08090a'; g.lineWidth = 3 * w; g.stroke();
  };
  const bodyMap = canvasTexture(1034, 3072, (g, W, H) => {
    const K = W / (2 * A), X = a => (A - a) * K, Y = z => (ZM - z) * K, seam = seamOn(g, X, Y);
    g.fillStyle = '#4c5057'; g.fillRect(0, 0, W, H);
    const line = (from, to, off, m) => Array.from({ length: 41 }, (_, i) => { const z = lerp(from, to, i / 40); return [m * (around(z) - off), z]; });
    const area = (pts, color) => { g.fillStyle = color; g.beginPath(); pts.forEach(([a, z], i) => i ? g.lineTo(X(a), Y(z)) : g.moveTo(X(a), Y(z))); g.fill(); };
    for (const m of [-1, 1]) {
      area([[0, 5.2], [m * 1.75, 5.2], [m * 1.75, 3.2], [m * 0.52, 3.2], [m * 0.2, 3.92], [0, 3.96]], '#2f3237');   // the nose
      area([...line(3.25, -0.7, 0.3, m), [m * 1.75, -0.7], [m * 1.75, 3.25]], '#393c42');                          // the band above the crease
    }
    for (const m of [-1, 1]) {
      seam([[0, 3.96], [m * 0.2, 3.92], [m * 0.52, 3.2], [m * 1.7, 3.2]]);
      seam([[m * 0.11, 4.9], [m * 0.14, 4.2], [m * 0.2, 3.92]], 0.8);
      seam([[0, 2.42], [m * 0.28, 2.34], [m * 0.5, 2.0], [m * 1.7, 2.0]]);
      seam([[m * 0.5, 2.0], [m * 0.5, -0.5], [m * 0.28, -0.9], [0, -0.9]]);
      seam([[m * 0.5, 0.25], [m * (around(0.25) - 0.3), 0.25]], 0.8);
      seam([[m * 0.5, -0.5], [m * 0.78, -0.95], [m * 0.78, -2.2], [m * 0.55, -3.1]], 0.8);
      seam(line(3.2, -0.7, 0.3, m));
      seam([[m * (around(-0.7) - 0.3), -0.7], [m * 1.5, -1.05]]);
      seam([[0, -3.1], [m * 1.5, -3.1]]);
      seam([[0, -4.55], [m * 1.3, -4.55]], 0.8);
      seam([[m * 0.9, -0.92], [m * 1.08, -0.92], [m * 1.08, -1.24], [m * 0.9, -1.24], [m * 0.9, -0.92]], 0.7);
      // yellow ticks
      const tick = (a, z, along, across) => { g.fillStyle = YELLOW; g.fillRect(X(m * a) - across * K / 2, Y(z) - along * K / 2, across * K, along * K); };
      tick(0.36, 3.62, 0.22, 0.05); tick(0.62, -0.82, 0.07, 0.17); tick(0.42, -3.1, 0.07, 0.2); tick(0.1, 4.0, 0.1, 0.05);
      // small white markings
      g.fillStyle = g.strokeStyle = 'rgba(214,220,228,0.85)'; g.lineWidth = 0.02 * K;
      g.beginPath(); g.arc(X(m * 1.0), Y(-0.45), 0.055 * K, 0, 7); g.stroke();
      g.beginPath(); g.arc(X(m * 1.0), Y(-0.45), 0.02 * K, 0, 7); g.fill();
      for (const z of [-1.1, -1.17]) g.fillRect(X(m * 0.14) - 0.06 * K, Y(z), 0.12 * K, 0.025 * K);
      const write = (text, font, a, z) => { g.save(); g.translate(X(m * a), Y(z)); g.rotate(m * Math.PI / 2); g.font = font; g.fillText(text, 0, 0); g.restore(); };
      write('ANDURIL', `600 ${0.25 * K}px "Inter Tight", sans-serif`, 0.95, m > 0 ? 1.78 : 0.62);
      write('AAV-0001', `400 ${0.13 * K}px "JetBrains Mono", monospace`, 0.62, m > 0 ? -3.35 : -4.05);
    }
  }, true);
  bodyMap.anisotropy = 16;
  const span = 4.4, wz = [1.3, -2.3];
  const wingMap = canvasTexture(1280, 1048, (g, W, H) => {
    const K = W / span, X = x => x * K, Y = z => (wz[0] - z) * K, seam = seamOn(g, X, Y);
    g.fillStyle = '#383b41'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#25272b'; g.fillRect(X(3.75), 0, W, H);
    seam([[3.75, 2], [3.75, -3]]); seam([[1.0, -1.28], [3.75, -1.72]]); seam([[2.4, -1.5], [2.4, -3]], 0.8); seam([[1.35, 0.3], [3.75, -1.02]], 0.8);
    g.strokeStyle = YELLOW; g.lineWidth = 0.06 * K; g.beginPath(); g.moveTo(X(2.15), Y(0.06)); g.lineTo(X(2.6), Y(-0.22)); g.stroke();
  }, true);
  // the two sides of the fin, so the lettering reads properly on both
  const FH = 2.6;
  const finMap = canvasTexture(1024, 512, (g, W, H) => {
    const K = H / FH;
    for (const m of [1, -1]) {
      g.save(); g.beginPath(); g.rect(m > 0 ? 0 : W / 2, 0, W / 2, H); g.clip(); g.translate(m > 0 ? 0 : W / 2, 0);
      const X = z => (m > 0 ? -3.0 - z : z + 5.6) * K, Y = y => (2.7 - y) * K, seam = seamOn(g, X, Y);
      g.fillStyle = '#383b41'; g.fillRect(0, 0, W / 2, H);
      g.fillStyle = '#25272b'; g.fillRect(0, 0, W / 2, Y(2.18));
      seam([[-3, 2.18], [-6, 2.18]], 0.8); seam([[-4.35, 0.6], [-5.04, 2.18]], 0.8);
      g.strokeStyle = YELLOW; g.lineWidth = 0.05 * K; g.beginPath(); g.moveTo(X(-4.26), Y(1.72)); g.lineTo(X(-4.46), Y(1.98)); g.stroke();
      g.textAlign = 'center'; g.fillStyle = 'rgba(214,220,228,0.5)'; g.font = `600 ${0.36 * K}px "Inter Tight", sans-serif`; g.fillText('AI', X(-4.32), Y(1.28));
      g.fillStyle = 'rgba(214,220,228,0.85)'; g.font = `400 ${0.17 * K}px "JetBrains Mono", monospace`; g.fillText('0001', X(-4.24), Y(1.02));
      g.restore();
    }
  }, true);

  /* ---------- parts ---------- */
  const satin = { metalness: 0.3, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.3, envMap, envMapIntensity: 1.25 };
  const make = opts => mat(opts, '', false, fade);
  const M = {
    body: make({ ...satin, map: bodyMap }), wing: make({ ...satin, map: wingMap }), fin: make({ ...satin, map: finMap }),
    plain: make({ ...satin, color: 0x1b1d20 }),
    dark: make({ color: 0x030304, metalness: 0.1, roughness: 0.75, side: THREE.DoubleSide, envMap, envMapIntensity: 0.35 }),
    lip: make({ color: 0x7c8189, metalness: 0.9, roughness: 0.35, envMap, side: THREE.DoubleSide }),
    hot: make({ color: 0x5b5149, metalness: 1, roughness: 0.36, side: THREE.DoubleSide, envMap }),
  };
  const craft = new THREE.Group(), put = (m, ...g) => craft.add(merge(g, m));
  put(M.body, shell(1));

  // the intake under the chin: a trapezoid duct whose mouth rakes back, fading into the belly
  const ductWide = curve([[2.15, 0.7], [1, 0.74], [-0.5, 0.74], [-3, 0.5]]);
  const ductLow = curve([[2.15, 0.66], [1.2, 0.72], [0, 0.74], [-1.2, 0.68], [-3, 0.44]]);
  const duct = (inset, z0, z1) => {
    const pos = [], uv = [], idx = [], I = 60, J = 60;
    for (let j = 0; j <= J; j++) for (let i = 0; i <= I; i++) {
      const z = lerp(z0, z1, j / J), w = ductWide(z) - inset, low = ductLow(z) - inset, s = i / I * 2 - 1;
      // around the trapezoid: down one side, across the flat floor, up the other
      const up = smoothstep(Math.abs(s), 0.55, 1), x = w * (Math.abs(s) < 0.55 ? s / 0.55 * 0.68 : Math.sign(s) * lerp(0.68, 1, up));
      pos.push(x, lerp(-low, -0.12, up), z - 0.5 * (1 - up) * smoothstep(z, z0 - 1.4, z0)); uv.push(0, 0);
    }
    for (let j = 0; j < J; j++) for (let i = 0; i < I; i++) { const a = j * (I + 1) + i, b = a + 1, c = a + I + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    return geometry(pos, uv, idx);
  };
  const outer = duct(0, 2.15, -3), inner = duct(0.035, 2.16, 0);
  const rim = (() => {                                         // joins the duct's outer and inner skins at the mouth
    const o = outer.attributes.position, n = inner.attributes.position, pos = [], uv = [], idx = [];
    for (let i = 0; i <= 60; i++) {
      pos.push(o.getX(i), o.getY(i), o.getZ(i), n.getX(i), n.getY(i), n.getZ(i)); uv.push(0, 0, 0, 0);
      if (i < 60) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    return geometry(pos, uv, idx);
  })();
  put(M.plain, shell(-1), outer);
  put(M.lip, rim);
  put(M.dark, inner, new THREE.PlaneGeometry(0.92, 0.56).translate(0, -0.42, 0.5));

  // wings, tailplanes, fin
  const wingUV = p => [Math.abs(p.x) / span, (p.z - wz[1]) / (wz[0] - wz[1])];
  const wings = [], stabs = [];
  for (const m of [1, -1]) {
    wings.push(foil({ at: V(m * 0.8, -0.04, 0.95), chord: 2.85, t: 0.065 }, { at: V(m * 4.25, 0.0, -1.2), chord: 0.82, t: 0.07 }, V(0, 1, 0), wingUV));
    stabs.push(foil({ at: V(m * 0.45, 0.02, -3.55), chord: 1.5, t: 0.06 }, { at: V(m * 2.25, 0.02, -4.7), chord: 0.62, t: 0.06 }, V(0, 1, 0), () => [0.5, 0.5]));
  }
  put(M.wing, ...wings); put(M.plain, ...stabs);
  put(M.fin, foil({ at: V(0, 0.62, -3.15), chord: 1.65, t: 0.075 }, { at: V(0, 2.5, -4.72), chord: 0.66, t: 0.07 }, V(1, 0, 0),
    (p, side) => [(side > 0 ? -3.0 - p.z : p.z + 5.6 + FH) / (2 * FH), (p.y - 0.1) / FH]));

  // exhaust
  put(M.hot, turned([[-5.28, 0.36], [-5.1, 0.41], [-4.8, 0.44]], 72), turned([[-5.28, 0.35], [-4.4, 0.33]], 72));
  put(M.lip, turned([[-5.285, 0.365], [-5.29, 0.357], [-5.285, 0.348]], 72));
  const back = r => new THREE.CircleGeometry(r, 48).rotateY(Math.PI);
  put(M.dark, back(0.5).scale(1.1, 0.94, 1).translate(0, 0.03, -4.97), back(0.34).translate(0, 0, -4.98));

  /* ---------- the platform ---------- */
  const silhouette = canvasTexture(128, 128, (g, W) => {
    const X = x => (x / 11 + 0.5) * W, Z = z => (0.5 - z / 11) * W;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, W); g.fillStyle = '#fff';
    const poly = pts => { for (const m of [1, -1]) { g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(X(m * x), Z(z)) : g.moveTo(X(m * x), Z(z))); g.fill(); } };
    poly([[0, 5], ...Array.from({ length: 21 }, (_, i) => [wide(5 - i / 2), 5 - i / 2]), [0, -5]]);
    poly([[0.8, 0.95], [4.25, -1.2], [4.25, -2.02], [0.8, -1.9]]);
    poly([[0.4, -3.55], [2.25, -4.7], [2.25, -5.3], [0.4, -5.05]]);
  });
  const baseMat = new THREE.ShaderMaterial({
    uniforms: { uShade: { value: silhouette }, uSpin: { value: 0 }, uLift: { value: 0 }, uR: { value: BASE_R }, uWords },
    vertexShader: 'varying vec3 vP; varying float vTop; void main() { vP = position; vTop = step(0.5, normal.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vP; varying float vTop; uniform sampler2D uShade; uniform float uSpin, uLift, uR; uniform vec2 uWords;
      float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float line(float d, float w) { return 1.0 - smoothstep(w, w + fwidth(d) * 1.5, abs(d)); }
      void main() {
        vec2 p = vP.xz; float r = length(p) / uR;
        // light falls across it from the back right, and it wears like dark stone
        float pool = exp(-dot(p - vec2(1.6, -1.2), p - vec2(1.6, -1.2)) * 0.06);
        float worn = 0.5 * n(p * 0.9 + 4.0) + 0.3 * n(p * 3.1) + 0.2 * n(p * vec2(26.0, 9.0));
        vec3 col = vec3(0.034, 0.038, 0.045) * (0.25 + 1.75 * pool) * (0.72 + 0.56 * worn);
        // the aircraft's shadow, turning with it and tightening as it comes down
        float c = cos(uSpin), s = sin(uSpin), shade = 0.0, soft = 0.22 + 1.3 * uLift;
        for (int i = 0; i < 16; i++) {
          float a = float(i) * 2.399963, d = sqrt((float(i) + 0.5) / 16.0) * soft;
          vec2 q = p + vec2(0.35, -0.3) + vec2(cos(a), sin(a)) * d;
          q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
          shade += texture2D(uShade, q / 11.0 + 0.5).r;
        }
        col *= 1.0 - 0.86 * shade / 16.0 * (1.0 - 0.8 * uLift);
        // a joint across the middle, an inset ring, the lit rim and small lamps near the edge
        vec2 k = mat2(0.86, -0.51, 0.51, 0.86) * p;
        col *= 1.0 - 0.8 * line(k.y, 0.016);
        col *= 1.0 - 0.5 * line(r - 0.83, 0.0016);
        col += vec3(0.10, 0.12, 0.16) * smoothstep(0.988, 0.997, r) * (0.35 + pool);
        float lamp = 0.0;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.785398 + 0.3, d = length(p - vec2(cos(a), sin(a)) * uR * 0.915);
          lamp += 1.0 - smoothstep(0.045, 0.062, d) + 0.05 * exp(-d * d * 18.0);
        }
        col += vec3(0.72, 0.8, 0.95) * lamp * 0.85;
        if (vTop < 0.5) col = vec3(0.016, 0.019, 0.025) * smoothstep(-0.3, 0.0, vP.y) + vec3(0.02, 0.03, 0.06) * smoothstep(-0.03, 0.0, vP.y);
        // dissolves into the page towards the back and the left
        float wisp = n(p * 0.8) * 0.5 - 0.25;
        float fade = 1.0 - 0.94 * smoothstep(0.0, 1.0, dot(p / uR, normalize(vec2(-0.75, -0.66))) + wisp);
        fade *= mix(0.22, 1.0, clamp((gl_FragCoord.x - uWords.x) / (uWords.y - uWords.x), 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * fade, fade);
      }`,
    blending: THREE.NoBlending, toneMapped: false,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(BASE_R, BASE_R * 0.985, 0.26, 160).translate(0, -0.13, 0), baseMat);
  base.frustumCulled = false;

  return { craft, base, shade: baseMat.uniforms };
}
