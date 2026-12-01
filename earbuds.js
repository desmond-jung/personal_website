import * as THREE from 'three';

/* Wired earbuds: the model, its silhouette (the hole in the screen), and a rope simulation
   for the cable so the buds can be picked up, dragged and dropped. All units are metres. */

export const BUD_SCALE = 1.25;                 // a touch larger than life so they're easy to grab
const HEAD_R = 0.0085, FLAT = 0.78, STEM_R = 0.0026, STEM_LEN = 0.018;
const STEM_TOP = -HEAD_R * 0.6;
const STEM_TIP = STEM_TOP - STEM_LEN - 2 * STEM_R;
export const BUD = {
  stemEnd: (STEM_TIP + STEM_R * 0.6) * BUD_SCALE,  // where the cable leaves the stem (local y)
  halfThick: HEAD_R * FLAT * BUD_SCALE,          // head half-thickness (local z)
  headR: HEAD_R * BUD_SCALE,
};

/* Earbud model. Local frame: head centre at the origin, stem down -Y, flat faces along ±Z. */
export function makeEarbud(materials) {
  const { plastic, grille, accent } = materials;
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R, 40, 24), plastic);
  head.scale.set(1, 1, FLAT);
  const speaker = new THREE.Mesh(new THREE.CircleGeometry(HEAD_R * 0.52, 32), grille);
  speaker.position.z = HEAD_R * FLAT * 0.985;
  const stem = new THREE.Mesh(new THREE.CapsuleGeometry(STEM_R, STEM_LEN, 8, 20), plastic);
  stem.position.y = STEM_TOP - STEM_LEN / 2 - STEM_R;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(STEM_R * 1.02, STEM_R * 1.02, 0.0012, 20), accent);
  ring.position.y = STEM_TIP + STEM_R * 1.6;
  g.add(head, speaker, stem, ring);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.scale.setScalar(BUD_SCALE);
  // generous invisible grab area
  const hit = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R * 2.4, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = (STEM_TOP + STEM_TIP) * 0.35;
  g.add(hit);
  g.userData.hit = hit;
  return g;
}

/* The earbud's side-on outline (local XY), used to cut its shape out of the screen. */
export function budSilhouette(s = BUD_SCALE) {
  const r = HEAD_R * s, w = STEM_R * s, yb = STEM_TIP * s;
  const yj = -Math.sqrt(r * r - w * w);
  const sh = new THREE.Shape();
  sh.moveTo(-w, yb + w);
  sh.lineTo(-w, yj);
  sh.absarc(0, 0, r, Math.atan2(yj, -w), Math.atan2(yj, w), true);   // long way round, over the top
  sh.lineTo(w, yb + w);
  sh.absarc(0, yb + w, w, 0, Math.PI, true);                        // rounded stem tip
  return sh;
}

/* ------------------------------------------------------------------ rope simulation */
export class CableSim {
  constructor({ floorAt, colliders = [] }) {
    this.pos = []; this.prev = []; this.r = []; this.inv = []; this.pin = [];
    this.links = [];             // [a, b, rest, kind] kind: 0 = exact, 1 = keep at least
    this.floorAt = floorAt;      // (x, z) => floor height under that point
    this.colliders = colliders;  // { inverse: Matrix4, matrix: Matrix4, box: Box3 } in a local frame
  }
  add(p, r, mass = 1) {
    this.pos.push(p.clone()); this.prev.push(p.clone());
    this.r.push(r); this.inv.push(1 / mass); this.pin.push(false);
    return this.pos.length - 1;
  }
  link(a, b, rest = this.pos[a].distanceTo(this.pos[b]), kind = 0) { this.links.push([a, b, rest, kind]); }
  /** chain of nodes from a to b (both existing), evenly spaced along `path` points */
  chain(a, b, path, seg, r) {
    const curve = new THREE.CatmullRomCurve3([this.pos[a], ...path, this.pos[b]], false, 'centripetal');
    const n = Math.max(2, Math.round(curve.getLength() / seg));
    const ids = [a];
    for (let i = 1; i < n; i++) ids.push(this.add(curve.getPointAt(i / n), r, 0.4));
    ids.push(b);
    const rest = curve.getLength() / n;
    for (let i = 0; i < ids.length - 1; i++) this.link(ids[i], ids[i + 1], rest);
    for (let i = 0; i < ids.length - 2; i++) this.link(ids[i], ids[i + 2], rest * 1.7, 1);   // a little stiffness
    return ids;
  }

  step(dt, iterations = 24) {
    const g = -9.8 * dt * dt, v = new THREE.Vector3();
    for (let i = 0; i < this.pos.length; i++) {
      if (this.pin[i]) { this.prev[i].copy(this.pos[i]); continue; }
      const p = this.pos[i];
      v.subVectors(p, this.prev[i]).multiplyScalar(0.985);
      if (v.lengthSq() > 1.6e-5) v.setLength(0.004);            // cap speed (~0.7 m/s) so nothing gets flung
      this.prev[i].copy(p);
      p.add(v); p.y += g;
    }
    const d = new THREE.Vector3();
    for (let it = 0; it < iterations; it++) {
      for (const [a, b, rest, kind] of this.links) {
        const wa = this.pin[a] ? 0 : this.inv[a], wb = this.pin[b] ? 0 : this.inv[b];
        if (wa + wb === 0) continue;
        d.subVectors(this.pos[b], this.pos[a]);
        const len = d.length() || 1e-9;
        if (kind === 1 && len >= rest) continue;
        const k = (len - rest) / (len * (wa + wb));
        this.pos[a].addScaledVector(d, k * wa);
        this.pos[b].addScaledVector(d, -k * wb);
      }
      this.collide();
    }
  }

  collide() {
    const l = new THREE.Vector3();
    for (let i = 0; i < this.pos.length; i++) {
      if (this.pin[i]) continue;
      const p = this.pos[i], r = this.r[i], prev = this.prev[i];
      const floor = this.floorAt(p.x, p.z);
      if (p.y < floor + r) {
        p.y = floor + r;
        prev.x = p.x - (p.x - prev.x) * 0.35;   // friction on the desk
        prev.z = p.z - (p.z - prev.z) * 0.35;
      }
      for (const c of this.colliders) {
        l.copy(p).applyMatrix4(c.inverse);
        const b = c.box;
        if (l.x < b.min.x - r || l.x > b.max.x + r || l.z < b.min.z - r || l.z > b.max.z + r || l.y > b.max.y + r || l.y < b.min.y) continue;
        const push = [
          [b.max.y + r - l.y, 'y', b.max.y + r],
          [l.x - (b.min.x - r), 'x', b.min.x - r], [b.max.x + r - l.x, 'x', b.max.x + r],
          [l.z - (b.min.z - r), 'z', b.min.z - r], [b.max.z + r - l.z, 'z', b.max.z + r],
        ].sort((m, n) => m[0] - n[0])[0];
        l[push[1]] = push[2];
        l.applyMatrix4(c.matrix);
        prev.add(l).sub(p);                        // carried by the laptop, not launched by it
        p.copy(l);
      }
    }
  }
}

/* ------------------------------------------------------------------ a tube that follows points */
export class Tube extends THREE.Mesh {
  constructor(count, radius, material, radial = 7) {
    const rings = (count - 1) * 3 + 1;                          // three rings per simulated segment
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rings * (radial + 1) * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(rings * (radial + 1) * 3), 3));
    const idx = [];
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    geo.setIndex(idx);
    super(geo, material);
    Object.assign(this, { rings, radius, radial, frustumCulled: false, castShadow: true, receiveShadow: true });
    this.curve = new THREE.CatmullRomCurve3([], false, 'centripetal');
    this.tmpN = new THREE.Vector3(0, 1, 0);
  }
  update(points) {
    // ease out the tiny zigzags the simulation leaves, keeping both ends where they are
    let pts0 = points.map(p => p.clone());
    for (let pass = 0; pass < 3; pass++) {
      const next = pts0.map(p => p.clone());
      for (let i = 1; i < pts0.length - 1; i++) next[i].copy(pts0[i - 1]).add(pts0[i + 1]).multiplyScalar(0.25).addScaledVector(pts0[i], 0.5);
      pts0 = next;
    }
    this.curve.points = pts0;
    const pts = this.curve.getPoints(this.rings - 1);
    const pos = this.geometry.attributes.position, nor = this.geometry.attributes.normal;
    const T = new THREE.Vector3(), N = this.tmpN.clone(), B = new THREE.Vector3(), o = new THREE.Vector3();
    for (let i = 0; i < pts.length; i++) {
      T.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
      N.addScaledVector(T, -N.dot(T));                            // parallel transport
      if (N.lengthSq() < 1e-8) N.set(T.y, -T.x, 0.3);
      N.normalize();
      B.crossVectors(T, N);
      for (let j = 0; j <= this.radial; j++) {
        const a = (j / this.radial) * Math.PI * 2;
        o.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
        const k = i * (this.radial + 1) + j;
        nor.setXYZ(k, o.x, o.y, o.z);
        pos.setXYZ(k, pts[i].x + o.x * this.radius, pts[i].y + o.y * this.radius, pts[i].z + o.z * this.radius);
      }
    }
    pos.needsUpdate = true; nor.needsUpdate = true;
  }
}
