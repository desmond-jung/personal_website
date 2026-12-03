import * as THREE from 'three';

/* The arrow on the laptop's idle screen, moved by the mouse on the desk. */
const ARROW = [[0, 0], [0, -16.4], [3.9, -12.9], [6.3, -18.6], [9, -17.5], [6.6, -11.9], [11.8, -11.5]];

export function createCursor({ SW, SH }) {
  const shape = new THREE.Shape(ARROW.map(([x, y]) => new THREE.Vector2(x, y)));
  const outline = new THREE.ExtrudeGeometry(shape, { depth: 0, bevelThickness: 0.01, bevelSize: 1.1, bevelSegments: 1 });
  const mat = color => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false });
  const edge = new THREE.Mesh(outline, mat(0x050608)), fill = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat(0xf4f6f8));
  fill.position.z = 0.1; edge.renderOrder = 2; fill.renderOrder = 3;
  const group = new THREE.Group().add(edge, fill), START = [0.012, -0.012];
  group.scale.setScalar(SH / 235);
  group.position.set(...START, 0.0009);

  const goal = new THREE.Vector2(...START), speed = new THREE.Vector2(), { clamp } = THREE.MathUtils;
  let shown = 0, show = 0;
  return {
    group,
    /** By this much, in metres on the screen. */
    move(dx, dy) {
      show = 1;
      goal.x = clamp(goal.x + dx, -SW / 2 + 0.002, SW / 2 - 0.008);
      goal.y = clamp(goal.y + dy, -SH / 2 + 0.012, SH / 2 - 0.002);
    },
    hide() { show = 0; },
    /** Follows along, and tells `touch` where it is, how it's moving and how much it's there. */
    update(dt, touch) {
      const p = group.position, k = 1 - Math.exp(-dt * 30), f = 1 - Math.exp(-dt * 7);
      const dx = (goal.x - p.x) * k, dy = (goal.y - p.y) * k;
      p.x += dx; p.y += dy;
      speed.x += (dx / dt - speed.x) * f; speed.y += (dy / dt - speed.y) * f;
      shown += (show - shown) * (1 - Math.exp(-dt * 9));
      if (shown < 0.002) shown = 0;
      edge.material.opacity = fill.material.opacity = shown;
      group.visible = shown > 0;
      touch(p.x, p.y, speed.x, speed.y, shown);
    },
  };
}
