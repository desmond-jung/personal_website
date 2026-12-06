import * as THREE from 'three';
import { createCraft } from './craft.js';
import { createOracle } from './oracle.js';
import { LIGHT, letGo } from './device.js';

/* The see-through canvas over a company's page, in front of its title and behind its words, and the acts that
   appear on it. An act draws itself with the shared renderer and says when there's something new to draw. */

export function createStage(canvas, { reduceMotion = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const uWords = { value: new THREE.Vector2(-2, -1) };         // see kit.js
  const kit = { renderer, uWords, reduceMotion };
  const acts = { craft: createCraft(kit), oracle: createOracle(kit) };
  let act = acts.craft, drawn = false, width = 1;
  const words = () => { const [a, b] = act.words ?? [0.18, 0.5]; if (innerWidth >= 900) uWords.value.set(a, b).multiplyScalar(width); else uWords.value.set(-2, -1); };

  return {
    has: name => name in acts,
    /** Compiles everything and draws it once, unseen. */
    async warm() {
      const all = Object.values(acts);
      await Promise.all(all.map(a => a.compile()));
      for (const a of all) a.warm();
      if (LIGHT) letGo(renderer, all.flatMap(a => a.scenes));
      renderer.getContext().readPixels(0, 0, 1, 1, 0x1908, 0x1401, new Uint8Array(4));   // wait until it has really been drawn
      renderer.clear();
    },
    show(name) { act = acts[name]; words(); act.show(); drawn = false; canvas.style.opacity = 1; },
    hide() { canvas.style.opacity = 0; },
    /** What the current act can be scrolled through, if anything. */
    get names() { return act.names; },
    next() { const i = act.next(); drawn = false; return i; },
    resize(w, h, ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      width = w * ratio; words();
      for (const a of Object.values(acts)) a.resize(w, h);
      drawn = false;
    },
    update(dt) { if (act.update(dt)) drawn = false; },
    render() { if (!drawn) { act.draw(); drawn = true; } },
  };
}
