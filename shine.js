import * as THREE from 'three';
import { canvasTexture } from './kit.js';
import { LIGHT } from './device.js';

/* What makes the things on the desk look photographed: something worth reflecting, highlights that roll off like
   film instead of clipping, and the soft dark line where an object meets what it stands on. */

/** The studio as the can and the mouse see it: crisp softboxes overhead, a grey wall behind, black desk below. */
export function deskStudio(renderer) {
  const s = new THREE.Scene(), v = (...a) => new THREE.Vector3(...a);
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 wall = mix(vec3(0.30, 0.32, 0.35), vec3(0.045, 0.05, 0.06), smoothstep(-0.05, 0.75, d.y));
        vec3 room = vec3(0.05, 0.053, 0.06) + 0.05 * smoothstep(0.1, 0.9, d.y);
        vec3 c = mix(room, wall, smoothstep(0.15, -0.6, d.z));
        c = mix(vec3(0.004), c, smoothstep(-0.035, 0.02, d.y));         // the desk
        gl_FragColor = vec4(c, 1.0);
      }`,
  })));
  // a softbox: even across its face, a touch brighter in the middle, with a clean edge
  const face = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const r = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.72);
    r.addColorStop(0, '#fff'); r.addColorStop(1, '#a9a9a9');
    g.filter = 'blur(3px)'; g.fillStyle = r; g.beginPath(); g.roundRect(9, 9, w - 18, h - 18, 10); g.fill();
  });
  const box = (at, w, h, power, color = 0xffffff, up = v(0, 1, 0)) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
      map: face, color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    m.position.copy(at); m.up.copy(up); m.lookAt(0, 0, 0); s.add(m);
  };
  // the window, in two panes, up and to the left; a long strip in front; a cool rim light behind on the right
  box(v(-3.5, 4.6, 2.5), 1.75, 2.6, 13, 0xfff8ee, v(0.3, 0, -1));
  box(v(-1.6, 4.9, 2.5), 1.75, 2.6, 13, 0xfff8ee, v(0.3, 0, -1));
  box(v(1.2, 2.1, 5.6), 5.5, 0.42, 3.4, 0xf2f6ff);
  box(v(4.6, 3.2, -3.4), 1.1, 3.2, 8, 0xcfe0ff);
  // for the can: a long light along it, high on the right, a thin one lower down, and a wide dim one filling in between
  const along = v(-0.81, 0, 0.58);
  box(v(3.1, 4.4, 0.1), 0.95, 8, 10, 0xfffaf2, along);
  box(v(5.1, 1.75, 1.9), 0.22, 8, 4, 0xf2f6ff, along);
  box(v(5.6, 4.8, 0.6), 7, 9, 0.42, 0xffffff, along);
  box(v(-5.5, 1.6, -0.8), 0.6, 2.6, 4.5, 0xe6eeff);
  s.rotation.y = Math.PI;                                      // all of it from where we stand, which is behind the laptop
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(s, 0, 0.1, 60, { size: LIGHT ? 128 : 256 }).texture;
  pm.dispose();
  s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  face.dispose();
  return t;
}

/** Rolls the brightest parts of a material off towards white, as film does. */
export function filmic(m) {
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 over = max(outgoingLight - 0.55, 0.0);
      outgoingLight = min(outgoingLight, vec3(0.55)) + 0.45 * (1.0 - exp(-over / 0.45));
      outgoingLight += 0.12 * max(0.0, dot(over, vec3(0.3333)) - 0.5) / (1.0 + dot(over, vec3(0.3333)));   // very bright colours bleed into white
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'filmic';
  return m;
}

/** The soft shadow right under something w × d metres. */
export function contact(w, d, strength) {
  const map = canvasTexture(128, 128, (g, W, H) => {
    const px = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const r = Math.hypot(x / (W - 1) * 2 - 1, y / (H - 1) * 2 - 1);
      px.data[(y * W + x) * 4 + 3] = 255 * Math.pow(Math.max(0, 1 - r), 1.15);
    }
    g.putImageData(px, 0, 0);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, color: 0x000000, transparent: true, opacity: strength, depthWrite: false }));
  m.renderOrder = 1;
  m.rotation.order = 'YXZ';
  return m;
}
