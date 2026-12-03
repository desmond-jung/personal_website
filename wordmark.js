/* The word on the tower and the car, as centre lines to be drawn with a thick line: letters one unit tall, y down. */

export const THICK = 0.155;
const T = THICK / 2, B = 1 - T, R = 0.5 - T;
const arc = (x, y, r, from, to, n = 18) => Array.from({ length: n + 1 }, (_, i) => { const a = from + (to - from) * i / n; return [x + r * Math.cos(a), y + r * Math.sin(a)]; });
const UP = -Math.PI / 2, DOWN = Math.PI / 2;
const LETTERS = [
  [1.5, [[...arc(0.5, 0.5, R, DOWN, DOWN + Math.PI), ...arc(1.0, 0.5, R, UP, DOWN), [0.5, B]]]],
  [1.2, [[[T, 1], [T, T], ...arc(0.83, T + 0.285, 0.285, UP, DOWN, 14), [0.4, T + 0.57]], [[0.52, 0.66], [1.13, 1]]]],
  [1.3, [[[0.05, 1], [0.65, T], [1.25, 1]], [[0.5, 0.74], [0.98, 0.74]]]],
  [1.28, [[[1.28, T], ...arc(0.5, 0.5, R, UP, UP - Math.PI), [1.2, B]]]],
  [1.0, [[[T, 0], [T, B], [0.98, B]]]],
  [1.28, [[[1.28, T], ...arc(0.5, 0.5, R, UP, UP - Math.PI), [1.2, B]], [[0.14, 0.5], [1.2, 0.5]]]],
];
const GAP = 0.13;
export const LINES = [];
let x = 0;
for (const [w, lines] of LETTERS) { for (const l of lines) LINES.push(l.map(([a, b]) => [a + x, b])); x += w + GAP; }
export const WIDE = x - GAP;

/** On a canvas, `h` tall with its top left at (0, 0). */
export function drawWordmark(g, h, color) {
  g.save(); g.scale(h, h);
  g.strokeStyle = color; g.lineWidth = THICK; g.lineJoin = 'miter'; g.miterLimit = 6; g.lineCap = 'butt';
  for (const l of LINES) { g.beginPath(); l.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.stroke(); }
  g.restore();
}
