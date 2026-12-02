import * as THREE from 'three';
import { ACCENT } from './screen.js';

/* The screen after the puzzle is solved: it "decodes" into a little OS with sections you can
   browse with the keyboard (arrows, Enter, Esc, 1-4) or the mouse (hover, click, wheel). */

const INK = '#f2f4f7', DIM = 'rgba(242,244,247,0.42)', FAINT = 'rgba(242,244,247,0.14)';
const SANS = '"Inter Tight", sans-serif', MONO = '"JetBrains Mono", monospace';
const GLYPHS = '0123456789';
const RATE = 110, SCRAMBLE = 7;            // chars revealed per second, scrambled chars ahead of the reveal
// On entry a band of changing digits sweeps down the screen: below it is still the page we zoomed
// in on, above it the digits have become the portfolio screen.
const DECODE = { hold: 0.25, sweep: 2.6, above: 260, below: 220 };
const BOOT_TIME = DECODE.hold + DECODE.sweep;      // input waits until the decode has finished
const DIG = { font: `500 30px ${MONO}`, lh: 38 };

export function createOS(CW, CH, profile, sections, { onExit, onDetail } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = CW; canvas.height = CH;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  // The menu has two layouts: alone and large, or small at the left with a section open beside it.
  // `navK` slides between them (0 alone, 1 beside); `ui` fades everything but the backdrop.
  let navK = 0, ui = 1, openT = 0, closeT = -9, paneSec = 0, liftedItem = -1;
  const titleAt = [];
  const rowH = (CH - 320) / sections.length, bigFont = Math.min(196, rowH * 0.76);
  const mix = (a, b, k) => a + (b - a) * k;
  const navRow = (i, k) => ({
    x: mix(290, 176, k), y: mix(160 + rowH * (i + 0.5) + bigFont * 0.35, 330 + i * 124, k),
    size: mix(bigFont, 60, k), num: mix(34, 22, k), numX: mix(150, 128, k),
  });

  const S = { sec: 0, focus: 'nav', item: 0, scroll: 0, scrollTo: 0 };
  let under = null, time = 0, bootT = 0, contentT = 0, itemT = 0, openKey = '', active = false, hover = null;
  let regions = [], seq = 0, lastHeight = 0, lastKey = '', lastChange = 0, drawnOnce = false;

  // the digit field: one glyph and brightness per cell, a few cells changing every frame
  const field = document.createElement('canvas');
  field.width = CW; field.height = CH;
  const fg = field.getContext('2d');
  fg.font = DIG.font;
  const cw = Math.max(8, fg.measureText('0').width);           // the real glyph width, so the field spans the screen
  const cols = Math.ceil(CW / (cw * 0.85)) + 2,   // spare columns in case the web font loads narrower
        rows = Math.ceil(CH / DIG.lh) + 1;
  const cells = new Uint8Array(cols * rows), tone = new Uint8Array(cols * rows);
  const pickTone = () => { const x = Math.random(); return x < 0.62 ? 0 : x < 0.9 ? 1 : 2; };
  for (let i = 0; i < cells.length; i++) { cells[i] = (Math.random() * 10) | 0; tone[i] = pickTone(); }
  const TONES = ['rgba(242,244,247,0.16)', 'rgba(242,244,247,0.42)', 'rgba(242,244,247,0.85)'];
  let fieldClock = 0;

  function stepField(dt) {
    fieldClock += dt;
    if (fieldClock < 1 / 24) return;
    fieldClock = 0;
    const n = (cells.length * 0.18) | 0;
    for (let j = 0; j < n; j++) {
      const i = (Math.random() * cells.length) | 0;
      cells[i] = (Math.random() * 10) | 0;
      if (Math.random() < 0.3) tone[i] = pickTone();
    }
  }
  /** The changeover, at decode front `line` (canvas px): below it the page we came from (`under`),
      then a band of changing digits, and above it the finished portfolio screen. */
  function paintField(line) {
    const A = DECODE.above, B = DECODE.below, top = Math.max(0, line - A);
    if (top >= CH) return;
    const ramp = (ctx, stops) => {
      const gr = ctx.createLinearGradient(0, line - A, 0, line + B);
      for (const [at, a] of stops) gr.addColorStop(Math.min(1, Math.max(0, (at + A) / (A + B))), `rgba(3,4,5,${a})`);
      return gr;
    };
    const mask = stops => {
      fg.globalCompositeOperation = 'destination-in';
      fg.fillStyle = ramp(fg, stops); fg.fillRect(0, 0, CW, CH);
      fg.globalCompositeOperation = 'source-over';
    };
    // 1. black out the new screen below the front (fading in across the band above it)
    g.fillStyle = ramp(g, [[-A, 0], [0, 1]]); g.fillRect(0, top, CW, CH - top);
    // 2. the old page shows again below the band
    if (under) {
      fg.clearRect(0, 0, CW, CH);
      fg.drawImage(under, 0, 0, CW, CH);
      mask([[0, 0], [B, 1]]);
      g.drawImage(field, 0, top, CW, CH - top, 0, top, CW, CH - top);
    }
    // 3. the digits, densest at the front and thinning out on both sides
    fg.clearRect(0, 0, CW, CH);
    fg.font = DIG.font; fg.textBaseline = 'top'; fg.textAlign = 'left';
    const r0 = Math.max(0, Math.floor(top / DIG.lh)), r1 = under ? Math.min(rows, Math.ceil((line + B) / DIG.lh) + 1) : rows;
    for (let r = r0; r < r1; r++) {
      const y = r * DIG.lh;
      const nearFront = Math.abs(y + DIG.lh / 2 - line) < A * 0.3;   // the front itself glows blue
      for (let tier = 0; tier < 3; tier++) {
        let str = '';
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          str += tone[i] === tier ? cells[i] : ' ';
        }
        fg.fillStyle = nearFront ? (tier === 2 ? '#cfe0ff' : tier === 1 ? ACCENT : 'rgba(47,107,255,0.45)') : TONES[tier];
        fg.fillText(str, -4, y + 6);
      }
    }
    mask(under ? [[-A, 0], [0, 1], [B, 0]] : [[-A, 0], [0, 1]]);
    g.drawImage(field, 0, top, CW, CH - top, 0, top, CW, CH - top);
  }

  // scrambled-text reveal: each piece of text starts a beat after the previous one
  function dec(str, base) {
    const t = time - base - (seq++) * 0.03;
    if (t <= 0) return '';
    const shown = Math.floor(t * RATE);
    if (shown >= str.length + SCRAMBLE) return str;
    let out = '';
    for (let i = 0; i < Math.min(str.length, shown); i++) {
      out += i < shown - SCRAMBLE || str[i] === ' ' ? str[i] : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }
    return out;
  }
  function text(str, x, y, font, color, base, align = 'left') {
    g.font = font; g.fillStyle = color; g.textAlign = align;
    g.fillText(dec(str, base), x, y);
  }
  function wrap(str, font, width) {
    g.font = font;
    const words = str.split(' '), lines = [];
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (g.measureText(t).width > width && line) { lines.push(line); line = w; } else line = t;
    }
    if (line) lines.push(line);
    return lines;
  }

  function backdrop() {
    g.fillStyle = '#030405'; g.fillRect(0, 0, CW, CH);
    g.fillStyle = 'rgba(242,244,247,0.035)';
    for (let x = 96; x < CW; x += 64) for (let y = 160; y < CH - 120; y += 64) g.fillRect(x, y, 2, 2);
    // faint scanlines
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < CH; y += 4) g.fillRect(0, y, CW, 1);
  }

  /** Paragraphs to wrapped lines; bullets ("• ...") get a hanging indent. */
  function layout(body, font, width) {
    return (body || []).flatMap(p => {
      const bullet = p.startsWith('• ');
      return wrap(bullet ? p.slice(2) : p, font, width - (bullet ? 34 : 0))
        .map((t, k) => ({ t: bullet && k === 0 ? '•' : '', s: t, x: bullet ? 34 : 0, gap: bullet && k === 0 ? 10 : 0 }));
    });
  }

  function draw() {
    regions = []; seq = 0;
    g.textBaseline = 'alphabetic';
    g.globalAlpha = 1;
    backdrop();
    if (ui <= 0) { texture.needsUpdate = true; return; }
    g.globalAlpha = ui;

    // top bar
    text(profile.prompt, 96, 84, `400 26px ${MONO}`, DIM, bootT);
    const now = new Date();
    text(now.toTimeString().slice(0, 5), CW - 96, 84, `400 26px ${MONO}`, DIM, bootT, 'right');
    g.fillStyle = FAINT; g.fillRect(96, 120, CW - 192, 2);

    // nav
    const beside = S.focus === 'list';
    sections.forEach((s, i) => {
      const n = navRow(i, navK), on = i === S.sec;
      const col = on ? INK : (hover?.kind === 'nav' && hover.i === i ? 'rgba(242,244,247,0.7)' : 'rgba(242,244,247,0.38)');
      if (on) { g.fillStyle = beside ? 'rgba(47,107,255,0.45)' : ACCENT; g.fillRect(96, n.y - n.size * 0.77, 8, n.size * 0.93); }
      text(String(i + 1).padStart(2, '0'), n.numX, n.y - n.size * 0.43, `400 ${n.num}px ${MONO}`, on ? ACCENT : DIM, bootT);
      text(s.title, n.x, n.y, `600 ${n.size}px ${SANS}`, col, bootT);
      const h = mix(rowH, 110, navK);
      regions.push({ kind: 'nav', i, x: 96, y: n.y - n.size * 0.36 - h / 2, w: mix(CW - 192, 560, navK), h });
    });

    // content pane
    const paneA = beside ? 1 : 1 - Math.min(1, (time - closeT) / 0.22);      // slides in row by row, fades out together
    const enter = n => { const k = Math.min(1, Math.max(0, (time - openT - 0.12 - n * 0.07) / 0.5)); return 1 - Math.pow(1 - k, 3); };
    if (beside) paneSec = S.sec;
    if (paneA > 0) pane(sections[paneSec], paneA, enter);

    // key hints
    g.globalAlpha = ui;
    g.fillStyle = FAINT; g.fillRect(96, CH - 120, CW - 192, 2);
    const sel = sections[S.sec].items[S.item];
    const hint = beside ? `↑ ↓  item     ↵  ${sel.roles ? 'view details' : 'open link'}     ← / esc  back`
      : '↑ ↓  choose     ↵  open     1–4  jump     esc  back to the desk';
    text(hint, 96, CH - 66, `400 24px ${MONO}`, DIM, bootT);
    // a click target for leaving (touch screens have no Esc)
    g.font = `400 24px ${MONO}`;
    const exitText = '← desk', ew = g.measureText(exitText).width;
    const exitOn = hover?.kind === 'exit';
    text(exitText, CW - 96, CH - 66, `400 24px ${MONO}`, exitOn ? INK : DIM, bootT, 'right');
    regions.push({ kind: 'exit', x: CW - 96 - ew - 24, y: CH - 110, w: ew + 48, h: 70 });
    g.globalAlpha = 1;
    if (time < BOOT_TIME) {
      const k = Math.max(0, (time - DECODE.hold) / DECODE.sweep);
      paintField((k * k * (3 - 2 * k)) * (CH + DECODE.above + DECODE.below) - DECODE.below);
    }
    texture.needsUpdate = true;
  }

  /** The open section's items, to the right of the menu. */
  function pane(sec, paneA, enter) {
    const live = S.focus === 'list';
    if (openKey !== S.sec + ':' + S.item) { openKey = S.sec + ':' + S.item; itemT = time - 0.2; }   // a newly opened item decodes its details
    const X0 = 780, X1 = CW - 96, TOP = 250, BOTTOM = CH - 150;
    g.globalAlpha = ui * paneA * enter(0);
    text(`${String(sections.indexOf(sec) + 1).padStart(2, '0')} / ${sec.title.toUpperCase()}`, X0, 200, `400 24px ${MONO}`, DIM, contentT);
    g.fillStyle = FAINT; g.fillRect(X0, 222, (X1 - X0) * enter(0), 2);

    g.save();
    g.beginPath(); g.rect(X0 - 40, TOP, X1 - X0 + 80, BOTTOM - TOP); g.clip();
    let y = TOP + 10 - S.scroll;
    const tops = [];
    sec.items.forEach((it, i) => {
      const e = enter(i + 1);
      g.save();
      g.globalAlpha = ui * paneA * e;
      g.translate((1 - e) * -110, 0);
      const sel = S.focus === 'list' && i === S.item;
      const hot = sel || (hover?.kind === 'item' && hover.i === i);
      const open = !it.roles && i === S.item;                     // the current item shows its text in place
      const bodyFont = `400 30px ${SANS}`;
      const lines = open ? layout(it.body, bodyFont, X1 - X0 - 60) : [];
      const gaps = lines.reduce((n, l) => n + l.gap, 0);
      const h = (it.roles ? 120 : 108) + (open ? lines.length * 44 + gaps + (it.link ? 84 : 12) : 0);
      tops.push([y + S.scroll, h]);
      if (hot) {
        g.fillStyle = sel ? 'rgba(47,107,255,0.10)' : 'rgba(242,244,247,0.04)';
        g.fillRect(X0 - 24, y, X1 - X0 + 48, h);
        if (sel) { g.fillStyle = ACCENT; g.fillRect(X0 - 24, y, 6, h); }
      }
      titleAt[i] = { x: X0, y: y + 56, size: 42 };
      if (i !== liftedItem) text(it.title, X0, y + 56, `600 42px ${SANS}`, open || (it.roles && hot) ? INK : 'rgba(242,244,247,0.78)', contentT);
      if (it.roles && hot) text('↵  view details  →', X1 - 8, y + 68, `400 24px ${MONO}`, ACCENT, -1e3, 'right');
      if (it.meta) text(it.meta, X1, y + 52, `400 22px ${MONO}`, DIM, contentT, 'right');
      const sub = it.sub || it.roles?.map(r => r.title).join('  ·  ');
      if (sub) text(sub, X0, y + 92, `400 24px ${MONO}`, DIM, contentT);
      if (open) {
        let ly = y + 150;
        lines.forEach((l, k) => {
          if (k) ly += l.gap;
          const base = Math.max(contentT, itemT) - seq * 0.03 + k * 0.05;   // details roll in line by line
          if (l.t) text(l.t, X0, ly, bodyFont, ACCENT, base);
          text(l.s, X0 + l.x, ly, bodyFont, 'rgba(242,244,247,0.86)', base);
          ly += 44;
        });
        if (it.link) text(`↵  open ${it.link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}  ↗`, X0, ly + 20, `400 24px ${MONO}`, ACCENT, contentT);
      }
      g.fillStyle = FAINT; g.fillRect(X0, y + h, X1 - X0, 1);
      g.restore();
      if (live) regions.push({ kind: 'item', i, x: X0 - 24, y: Math.max(TOP, y), w: X1 - X0 + 48, h: Math.min(y + h, BOTTOM) - Math.max(TOP, y) });
      y += h;
    });
    g.restore();
    lastHeight = y + S.scroll - TOP;
    // keep the selected item in view
    const view = BOTTOM - TOP - 20;
    const [st, sh] = tops[S.item] || [TOP, 0];
    if (st - TOP - S.scrollTo + sh > view) S.scrollTo = st - TOP + sh - view;
    if (st - TOP < S.scrollTo) S.scrollTo = st - TOP;
    S.scrollTo = Math.max(0, Math.min(S.scrollTo, Math.max(0, lastHeight - view)));
    g.globalAlpha = ui * paneA * enter(2);
    if (lastHeight > view) {                                       // scrollbar
      g.fillStyle = FAINT; g.fillRect(X1 + 30, TOP, 3, BOTTOM - TOP);
      g.fillStyle = DIM; g.fillRect(X1 + 30, TOP + (S.scroll / lastHeight) * (BOTTOM - TOP), 3, (view / lastHeight) * (BOTTOM - TOP));
    }
  }

  /* ---------- input ---------- */
  function setSec(i) {
    i = (i + sections.length) % sections.length;
    if (i === S.sec) return;
    S.sec = i; S.item = 0; S.scroll = S.scrollTo = 0;
  }
  /** Opens section `i` beside the menu: its items slide in. */
  function openSec(i) {
    if (S.focus === 'list' && i === S.sec) return;
    S.sec = i; S.item = 0; S.scroll = S.scrollTo = 0; S.focus = 'list';
    openT = contentT = time; openKey = '';
  }
  function closeSec() { S.focus = 'nav'; closeT = time; }
  /** Enter or click on a list item: its own page if it has one, otherwise its link. */
  function openItem(i) {
    const it = sections[S.sec].items[i];
    S.item = i;
    if (it.roles) onDetail?.(it, i);
    else if (it.link) window.open(it.link, '_blank', 'noopener');
  }
  function key(e) {
    if (!active || time < BOOT_TIME) return false;
    const items = sections[S.sec].items;
    const k = e.key;
    if (e.repeat && (k === 'Enter' || k === ' ' || k === 'Escape')) return true;   // holding a key moves one level only
    if (/^[1-9]$/.test(k) && +k <= sections.length) { openSec(+k - 1); return true; }
    if (S.focus === 'nav') {
      if (k === 'ArrowUp' || k === 'w') setSec(S.sec - 1);
      else if (k === 'ArrowDown' || k === 's' || k === 'Tab') setSec(S.sec + 1);
      else if (k === 'ArrowRight' || k === 'Enter' || k === ' ') openSec(S.sec);
      else if (k === 'Escape' || k === 'Backspace') onExit?.();
      else return false;
    } else {
      if (k === 'ArrowUp' || k === 'w') S.item = (S.item - 1 + items.length) % items.length;
      else if (k === 'ArrowDown' || k === 's' || k === 'Tab') S.item = (S.item + 1) % items.length;
      else if (k === 'Enter' || k === ' ' || (k === 'ArrowRight' && items[S.item].roles)) openItem(S.item);
      else if (k === 'ArrowLeft' || k === 'Escape' || k === 'Backspace') closeSec();
      else return false;
    }
    return true;
  }
  function hit(px, py) { return regions.find(r => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) || null; }
  /** px, py in canvas pixels (null when the pointer is off the screen). Returns true over something clickable. */
  function pointer(px, py, type) {
    if (!active || time < BOOT_TIME) return false;
    const r = px == null ? null : hit(px, py);
    hover = r;
    if (type === 'click' && r) {
      if (r.kind === 'exit') { onExit?.(); return true; }
      if (r.kind === 'nav') openSec(r.i);
      else if (sections[S.sec].items[r.i].roles || (S.focus === 'list' && S.item === r.i)) openItem(r.i);
      else { S.focus = 'list'; S.item = r.i; }
    }
    return !!r;
  }
  /** one wheel notch: steps through items (or sections, from the nav); the pane scrolls to follow */
  function wheel(dir) {
    if (!active || time < BOOT_TIME) return;
    const items = sections[S.sec].items;
    if (S.focus === 'list') S.item = Math.max(0, Math.min(items.length - 1, S.item + dir));
    else setSec(Math.max(0, Math.min(sections.length - 1, S.sec + dir)));
  }

  draw();
  return {
    canvas, texture, key, pointer, wheel,
    /** The large menu's lines, for the points to settle into. */
    menuLines: () => sections.map((s, i) => { const n = navRow(i, 0); return { text: s.title, x: n.x, y: n.y, font: `600 ${n.size}px ${SANS}` }; }),
    /** Fades the interface in and out (0–1), leaving the bare dark screen. */
    fade(a) { ui = a; },
    /** Back to the large menu, at once. */
    home() { S.focus = 'nav'; S.sec = S.item = 0; S.scroll = S.scrollTo = 0; navK = 0; closeT = -9; hover = null; },
    /** Where item `i`'s title is drawn (baseline start, canvas px), and hiding it while it's off on its own page. */
    titleAt: i => titleAt[i],
    lift(i) { liftedItem = i; hover = null; },
    get state() { return { ...S, active, booting: time < BOOT_TIME } },
    /** `from`: the canvas currently on the screen, which the decode sweeps away (optional) */
    start(from = null, { instant = false } = {}) {
      under = from;
      active = true; drawnOnce = false; lastKey = ''; time = instant ? BOOT_TIME : 0; hover = null;
      // the page is drawn complete under the digits (no per-letter scramble on entry)
      bootT = contentT = itemT = -1e3; openKey = '0:0';
      S.sec = 0; S.focus = 'nav'; S.item = 0; S.scroll = S.scrollTo = 0; navK = 0; closeT = -9;
      draw(); drawnOnce = true;                   // never flash the previous visit's page
    },
    stop() { active = false; hover = null; },
    update(dt) {
      if (!active) return;
      time += dt;
      if (time < BOOT_TIME) stepField(dt);
      const goal = S.focus === 'list' ? 1 : 0, sliding = navK !== goal;
      navK += (goal - navK) * (1 - Math.exp(-dt * 10));
      if (Math.abs(goal - navK) < 0.001) navK = goal;
      S.scroll += (S.scrollTo - S.scroll) * Math.min(1, dt * 14);
      // only redraw (and re-upload the texture) while something is changing
      const key = `${S.sec}|${S.focus}|${S.item}|${hover?.kind}${hover?.i}|${new Date().getMinutes()}|${ui}|${liftedItem}`;
      if (key !== lastKey) { lastKey = key; lastChange = time; }
      const busy = sliding || time < BOOT_TIME + 3 || time - lastChange < 2.5 || Math.abs(S.scrollTo - S.scroll) > 0.5;
      if (busy || !drawnOnce) { draw(); drawnOnce = true; }
    },
  };
}
