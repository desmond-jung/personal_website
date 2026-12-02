import * as THREE from 'three';

/* The laptop's screen: a black hero layout with a drifting dash field and a live code editor. */

export const CW = 2048;                       // canvas width (height follows the screen's aspect)
const M = 56;                                 // page margin


const CODE = [
  "// portfolio.js: a portfolio, one piece at a time",
  "import { Board, Piece } from './puzzle';",
  "",
  "const board = new Board({ cols: 12, rows: 8 });",
  "const me = { role: 'developer', coffee: Infinity };",
  "",
  "export async function assemble(pieces) {",
  "  for (const piece of pieces) {",
  "    const slot = board.findSlot(piece.edges);",
  "    if (!slot) continue; // keep listening",
  "    await piece.moveTo(slot, { ease: 'outBack' });",
  "    board.lock(piece);",
  "  }",
  "  return board.isComplete(); // almost...",
  "}",
  "",
  "function missingPiece() {",
  "  return board.slots.find((slot) => !slot.filled);",
  "}",
  "",
  "const hint = missingPiece();",
  "console.log(`one piece left at ${hint.x}, ${hint.y}`);",
  "",
  "export function render(scene) {",
  "  scene.add(new Laptop({ lid: 112, screen: 'live' }));",
  "  scene.add(new Pieces({ missing: 3, on: 'desk' }));",
  "  return scene.render();",
  "}",
  "",
];

const TOKEN = /(\/\/.*$)|('[^']*'|`[^`]*`)|\b(const|let|import|from|export|async|function|for|of|if|return|await|continue|new|true)\b|\b(\d+)\b|([A-Za-z_$][\w$]*)(?=\s*\()/g;
const COLORS = {
  comment: '#5a616c', string: '#a9b8cc', keyword: '#3d7bff',
  number: '#c9d1dc', fn: '#eef1f5', plain: '#8e97a3',
};
export const ACCENT = '#2f6bff';

function tokenize(line) {
  const out = [];
  let last = 0, m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(line))) {
    if (m[0].length === 0) { TOKEN.lastIndex++; continue; }
    if (m.index > last) out.push([line.slice(last, m.index), 'plain']);
    out.push([m[0], m[1] ? 'comment' : m[2] ? 'string' : m[3] ? 'keyword' : m[4] ? 'number' : 'fn']);
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push([line.slice(last), 'plain']);
  return out;
}

/** Types the snippet forever, with the odd typo and rewritten word. */
class Typist {
  constructor(src, maxLines) {
    this.src = src; this.max = maxLines;
    this.done = []; this.first = 1;
    this.li = 0; this.ci = 0; this.typo = ''; this.typoLeft = 0; this.del = 0;
    this.rewrote = false; this.wait = 0.6;
  }
  get current() { return this.src[this.li].slice(0, this.ci) + this.typo; }

  update(dt) {
    // catch up on every keystroke that was due since the last frame (matters at low frame rates)
    this.wait -= dt;
    let changed = false;
    for (let guard = 0; this.wait <= 0 && guard < 30; guard++) changed = this.step() || changed;
    return changed;
  }

  step() {
    const line = this.src[this.li];

    if (this.del > 0) {                                 // backspacing
      if (this.typo) this.typo = this.typo.slice(0, -1); else this.ci--;
      this.del--; this.wait = 0.035;
      return true;
    }
    if (this.typoLeft > 0) {                            // fat-fingering
      this.typo += 'xqzjkvwp'[(Math.random() * 8) | 0];
      this.typoLeft--; this.wait = 0.07;
      if (!this.typoLeft) { this.del = this.typo.length; this.wait = 0.35; }
      return true;
    }
    if (this.ci < line.length) {                        // typing
      if (this.ci > 3 && Math.random() < 0.025) { this.typoLeft = 1 + ((Math.random() * 3) | 0); return false; }
      const ch = line[this.ci++];
      this.wait = ch === ' ' ? 0.03 : 0.035 + Math.random() * 0.07;
      if ('.;{}(,'.includes(ch)) this.wait += 0.08;
      return true;
    }
    // end of line: sometimes delete the last word and write it again
    if (!this.rewrote && line.trim().length > 14 && Math.random() < 0.25) {
      const m = line.match(/(\w+)\W*$/);
      if (m) { this.rewrote = true; this.del = line.length - m.index; this.wait = 0.5; return false; }
    }
    this.rewrote = false;
    this.done.push(line);
    while (this.done.length > this.max - 1) { this.done.shift(); this.first++; }
    this.li = (this.li + 1) % this.src.length; this.ci = 0;
    this.wait = line.trim() ? 0.28 : 0.1;
    return true;
  }
}

export function createScreen(CH, title = 'hello, world') {
  const canvas = document.createElement('canvas');
  canvas.width = CW; canvas.height = CH;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  const layer = () => { const c = document.createElement('canvas'); c.width = CW; c.height = CH; return [c, c.getContext('2d')]; };
  const ink = '#f2f4f7';
  const titleBase = CH - 64;

  /* ---------- over layer: nav, tagline, label, giant title ---------- */
  const [over, o] = layer();
  o.textBaseline = 'alphabetic';
  // small blue mark + label
  o.fillStyle = ACCENT;
  o.beginPath(); o.roundRect(M, 72, 40, 40, [4, 20, 20, 4]); o.fill();
  o.fillStyle = '#000'; o.fillRect(M, 89, 40, 6);
  o.fillStyle = ink; o.font = '600 30px "Inter Tight", sans-serif';
  o.fillText('portfolio', M + 56, 104);
  o.font = '500 28px "Inter Tight", sans-serif';
  o.textAlign = 'center';
  o.fillStyle = 'rgba(242,244,247,0.75)';
  o.fillText('Projects', CW * 0.5 - 70, 104);
  o.fillText('About', CW * 0.5 + 70, 104);
  // "Get in touch" pill
  const pw = 250, ph = 58, px = CW - M - pw, py = 62;
  o.fillStyle = ink;
  o.beginPath(); o.roundRect(px, py, pw, ph, ph / 2); o.fill();
  o.fillStyle = '#0a0b0d'; o.textAlign = 'left';
  o.fillText('Get in touch  ↗', px + 30, py + 39);

  o.fillStyle = ink; o.font = '500 36px "Inter Tight", sans-serif';
  const tx = CW * 0.585;
  ['Developer & designer.', 'Building things for the web,', 'one piece at a time.'].forEach((t, i) => o.fillText(t, tx, 330 + i * 48));
  o.fillStyle = 'rgba(242,244,247,0.5)'; o.font = '400 26px "Inter Tight", sans-serif';
  ['All the pieces are in place.', 'Come take a look around.'].forEach((t, i) => o.fillText(t, tx, 520 + i * 36));

  o.fillStyle = 'rgba(242,244,247,0.45)'; o.font = '400 22px "JetBrains Mono", monospace';
  o.fillText('DEVELOPER · PORTFOLIO', M, titleBase - 330);
  o.fillStyle = ACCENT; o.fillRect(M + 330, titleBase - 338, 10, 10);
  o.fillStyle = 'rgba(242,244,247,0.14)'; o.fillRect(M, titleBase - 306, CW - 2 * M, 2);

  // giant title, fitted to the width
  o.fillStyle = ink;
  let size = 100;
  const fit = () => { o.font = `800 ${size}px "Inter Tight", sans-serif`; o.letterSpacing = `${-0.055 * size}px`; return o.measureText(title).width; };
  size = size * (CW - 2 * M) / fit();
  size = size * (CW - 2 * M) / fit();
  o.fillText(title, M - size * 0.02, titleBase);
  o.letterSpacing = '0px';

  // the real display: camera notch and rounded top corners
  o.fillStyle = '#000';
  const nw = CW * 0.112, nh = CH * 0.032, nr = nh * 0.42;
  o.beginPath(); o.roundRect(CW / 2 - nw / 2, -nr, nw, nh + nr, nr); o.fill();

  /* ---------- dash field (after the reference: vertical ticks parting around a lens) ---------- */
  const GX = 27, GY = 36, DASH = 20;
  const cols = Math.ceil(CW / GX) + 1, rows = Math.ceil(CH / GY) + 2;
  const seed = [...Array(cols * rows)].map((_, i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); });
  function dashes(t) {
    for (let c = 0; c < cols; c++) {
      const x = c * GX + 8;
      const u = (x / CW - 0.5) * 2;
      const fall = (t * 22 + c * 13.7) % GY;
      for (let r = -1; r < rows; r++) {
        const y = r * GY + fall;
        const v = ((y + DASH / 2) / CH - 0.5) * 2;
        const half = 0.44 + 0.24 * (1 - v * v) + 0.035 * Math.sin(t * 0.7 + v * 3.1);
        let a = Math.min(1, (Math.abs(u) - half) / 0.16);
        if (a <= 0) continue;
        if (y > titleBase - 330) a *= 0.35;                     // quieter under the big title
        const s = seed[(c * rows + ((r + rows) % rows)) % seed.length];
        if (s < 0.02) { g.fillStyle = ACCENT; a = Math.max(a, 0.8); }
        else g.fillStyle = `rgba(205,211,220,${(0.22 + 0.3 * s) * a})`;
        g.fillRect(x, y, 2, DASH);
      }
    }
  }

  /* ---------- code editor ---------- */
  const codeTop = 196, lineH = 44, gutterRight = 118, codeX = 150;
  const maxLines = Math.floor((titleBase - 380 - codeTop) / lineH);
  const typist = new Typist(CODE, maxLines);
  // start with most of the editor already written, so the screen shows code at once
  typist.done = CODE.slice(0, maxLines - 2); typist.li = maxLines - 2;

  let blinkOn = true, blinkT = 0, time = 0, sinceDraw = 0, pending = false;
  function draw() {
    g.fillStyle = '#030405'; g.fillRect(0, 0, CW, CH);
    dashes(time);
    // soft dark wash behind the editor so the code stays readable over the ticks
    const wash = g.createLinearGradient(0, 0, CW * 0.56, 0);
    wash.addColorStop(0, 'rgba(3,4,5,0.6)'); wash.addColorStop(0.07, 'rgba(3,4,5,0.9)');
    wash.addColorStop(0.9, 'rgba(3,4,5,0.9)'); wash.addColorStop(1, 'rgba(3,4,5,0)');
    g.fillStyle = wash; g.fillRect(0, codeTop - lineH, CW * 0.56, maxLines * lineH + 20);

    g.font = '400 29px "JetBrains Mono", monospace';
    const charW = g.measureText('M').width;
    g.textBaseline = 'alphabetic';
    const lines = [...typist.done, typist.current];
    lines.forEach((line, i) => {
      const y = codeTop + i * lineH;
      const current = i === lines.length - 1;
      if (current) { g.fillStyle = 'rgba(47,107,255,0.10)'; g.fillRect(M, y - lineH + 12, CW * 0.5, lineH); }
      g.textAlign = 'right';
      g.fillStyle = current ? 'rgba(242,244,247,0.6)' : 'rgba(242,244,247,0.2)';
      g.fillText(String(typist.first + i), gutterRight, y);
      g.textAlign = 'left';
      let col = 0;
      for (const [text, type] of tokenize(line)) {
        g.fillStyle = COLORS[type];
        g.fillText(text, codeX + col * charW, y);
        col += text.length;
      }
      if (current && blinkOn) { g.fillStyle = ACCENT; g.fillRect(codeX + col * charW + 2, y - 30, 3, 38); }
    });
    g.drawImage(over, 0, 0);
    texture.needsUpdate = true;
  }
  draw();

  return {
    canvas, texture,
    update(dt, animate = true) {
      // Redrawing means re-uploading a 2048-px texture, so changes are batched to ~15 redraws a second.
      const typed = typist.update(dt);
      blinkT += dt; sinceDraw += dt;
      if (animate) time += dt;
      if (typed) { blinkOn = true; blinkT = 0; pending = true; }   // solid cursor while typing
      else if (blinkT > 0.53) { blinkT = 0; blinkOn = !blinkOn; pending = true; }
      if (animate && sinceDraw > 1 / 12) pending = true;           // the dash field drifts at ~12 fps
      if (pending && sinceDraw >= 1 / 15) { sinceDraw = 0; pending = false; draw(); }
    },
  };
}
