import * as THREE from 'three';
import { LIGHT } from './device.js';

/* The laptop's menu: sections you can browse with the keyboard (arrows, Enter, Esc, 1-5) or the mouse
   (hover, click, wheel), drawn on a canvas. It's only redrawn while something on it is changing. */

const ACCENT = '#2f6bff', INK = '#f2f4f7', DIM = 'rgba(242,244,247,0.42)', FAINT = 'rgba(242,244,247,0.14)';
const RETRO = '"Prompt", sans-serif';        // the face of the name on the desk page
const GLYPHS = '0123456789';
const RATE = 110, SCRAMBLE = 7;            // chars revealed per second, scrambled chars ahead of the reveal
const SHARP = LIGHT ? 0.75 : 1.25;         // the screen fills the window when zoomed in, so it's drawn extra finely
const heading = (size) => `800 ${size}px ${RETRO}`, label = (size) => `500 ${size}px ${RETRO}`;

export function createOS(CW, CH, profile, sections, { onExit, onDetail } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(CW * SHARP); canvas.height = Math.round(CH * SHARP);
  const g = canvas.getContext('2d');
  g.scale(canvas.width / CW, canvas.height / CH);              // everything below is in CW × CH units
  // left as plain, untagged colours: main.js converts them when it draws the screen, which makes updating far quicker
  const plain = c => Object.assign(new THREE.CanvasTexture(c), { anisotropy: 8 });
  const texture = plain(canvas);
  const empty = backdrop(), blank = plain(empty);

  // The menu has two layouts: alone and large, or small at the left with a section open beside it.
  // `navK` slides between them (0 alone, 1 beside).
  let navK = 0, openT = 0, closeT = -9, paneSec = 0, liftedItem = -1;
  const titleAt = [];
  // The part of the screen the window shows when zoomed in (see main.js): everything is laid out inside it.
  let L = 96, R = CW - 96, T = 0, B = CH, rowH, bigFont;
  function frame(ix, iy) {
    L = ix + 80; R = CW - ix - 80; T = iy; B = CH - iy;
    rowH = (B - T - 320) / sections.length;
    bigFont = Math.min(184, rowH * 0.74, (R - L) / 8.5);
  }
  frame(0, 0);
  const mix = (a, b, k) => a + (b - a) * k;
  const navRow = (i, k) => ({
    x: mix(L + 190, L + 76, k), y: mix(T + 160 + rowH * (i + 0.5) + bigFont * 0.35, T + 330 + i * Math.min(124, (B - T - 500) / (sections.length - 1)), k),
    size: mix(bigFont, 54, k), num: mix(32, 20, k), numX: mix(L + 52, L + 28, k),
  });

  const S = { sec: 0, focus: 'nav', item: 0, scroll: 0, scrollTo: 0 };
  let time = 0, contentT = 0, itemT = 0, openKey = '', hover = null;
  let regions = [], seq = 0, lastHeight = 0, lastKey = '';
  let moving = false;                          // set while drawing, if anything drawn hasn't finished arriving

  // scrambled-text reveal: each piece of text starts a beat after the previous one
  function dec(str, base) {
    const t = time - base - (seq++) * 0.03, shown = Math.floor(t * RATE);
    if (shown >= str.length + SCRAMBLE) return str;
    moving = true;
    if (t <= 0) return '';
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
  /** Cuts a line short so that it fits. */
  function fit(str, font, width) {
    g.font = font;
    if (g.measureText(str).width <= width) return str;
    while (str && g.measureText(str + '…').width > width) str = str.slice(0, -1);
    return str.trimEnd() + '…';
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

  /** The empty screen behind everything: dark, with a faint grid of dots and scanlines. */
  function backdrop() {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = canvas.width; c.height = canvas.height;
    g.scale(c.width / CW, c.height / CH);
    g.fillStyle = '#030405'; g.fillRect(0, 0, CW, CH);
    g.fillStyle = 'rgba(242,244,247,0.035)';
    for (let x = 96; x < CW; x += 64) for (let y = 160; y < CH - 120; y += 64) g.fillRect(x, y, 2, 2);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < CH; y += 4) g.fillRect(0, y, CW, 1);
    return c;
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
    regions = []; seq = 0; moving = false;
    g.textBaseline = 'alphabetic';
    g.globalAlpha = 1;
    g.drawImage(empty, 0, 0, CW, CH);

    // top bar
    text(profile.prompt, L, T + 84, label(26), DIM, -1e3);
    const now = new Date();
    text(now.toTimeString().slice(0, 5), R, T + 84, label(26), DIM, -1e3, 'right');
    g.fillStyle = FAINT; g.fillRect(L, T + 120, R - L, 2);

    // nav
    const beside = S.focus === 'list';
    sections.forEach((s, i) => {
      const n = navRow(i, navK), on = i === S.sec;
      const col = on ? INK : (hover?.kind === 'nav' && hover.i === i ? 'rgba(242,244,247,0.7)' : 'rgba(242,244,247,0.38)');
      if (on) { g.fillStyle = beside ? 'rgba(47,107,255,0.45)' : ACCENT; g.fillRect(L, n.y - n.size * 0.77, 8, n.size * 0.93); }
      text(String(i + 1).padStart(2, '0'), n.numX, n.y - n.size * 0.43, label(n.num), on ? ACCENT : DIM, -1e3);
      text(s.title.toLowerCase(), n.x, n.y, heading(n.size), col, -1e3);
      const h = mix(rowH, 110, navK);
      regions.push({ kind: 'nav', i, x: L, y: n.y - n.size * 0.36 - h / 2, w: mix(R - L, 540, navK), h });
    });

    // content pane
    const paneA = beside ? 1 : 1 - Math.min(1, (time - closeT) / 0.22);      // slides in row by row, fades out together
    const enter = n => { const k = Math.min(1, Math.max(0, (time - openT - 0.12 - n * 0.07) / 0.5)); if (k < 1) moving = true; return 1 - Math.pow(1 - k, 3); };
    if (beside) paneSec = S.sec;
    if (paneA > 0 && paneA < 1) moving = true;
    if (paneA > 0) pane(sections[paneSec], paneA, enter);

    // key hints
    g.globalAlpha = 1;
    g.fillStyle = FAINT; g.fillRect(L, B - 120, R - L, 2);
    const sel = sections[S.sec].items[S.item];
    const hint = beside ? `↑ ↓  item     ${sel.roles ? '↵  view details     ' : sel.link ? '↵  open link     ' : ''}← / esc  back`
      : '↑ ↓  choose     ↵  open     1–5  jump     esc  back to the desk';
    text(fit(hint, label(23), R - L - 170), L, B - 66, label(23), DIM, -1e3);
    // a click target for leaving (touch screens have no Esc)
    g.font = label(23);
    const exitText = '← desk', ew = g.measureText(exitText).width;
    const exitOn = hover?.kind === 'exit';
    text(exitText, R, B - 66, label(23), exitOn ? INK : DIM, -1e3, 'right');
    regions.push({ kind: 'exit', x: R - ew - 24, y: B - 110, w: ew + 48, h: 70 });
    texture.needsUpdate = true;
  }

  /** The open section's items, to the right of the menu. */
  function pane(sec, paneA, enter) {
    const live = S.focus === 'list';
    if (openKey !== S.sec + ':' + S.item) { openKey = S.sec + ':' + S.item; itemT = time - 0.2; }   // a newly opened item decodes its details
    const X0 = L + 650, X1 = R, TOP = T + 250, BOTTOM = B - 150;
    g.globalAlpha = paneA * enter(0);
    text(`${String(sections.indexOf(sec) + 1).padStart(2, '0')} / ${sec.title.toLowerCase()}`, X0, T + 200, label(24), DIM, contentT);
    g.fillStyle = FAINT; g.fillRect(X0, T + 222, (X1 - X0) * enter(0), 2);

    g.save();
    g.beginPath(); g.rect(X0 - 40, TOP, X1 - X0 + 80, BOTTOM - TOP); g.clip();
    let y = TOP + 10 - S.scroll;
    const tops = [];
    sec.items.forEach((it, i) => {
      const e = enter(i + 1);
      g.save();
      g.globalAlpha = paneA * e;
      g.translate((1 - e) * -110, 0);
      const sel = S.focus === 'list' && i === S.item;
      const hot = sel || (hover?.kind === 'item' && hover.i === i);
      const open = !it.roles && i === S.item;                     // the current item shows its text in place
      const bodyFont = `400 28px ${RETRO}`;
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
      g.font = label(21);
      const metaW = it.meta ? g.measureText(it.meta).width + 30 : 0, name = it.title.toLowerCase();
      g.font = heading(40);                                        // a long title is set a little smaller before it's cut
      const titleFont = heading(Math.max(30, Math.min(40, Math.floor(40 * (X1 - X0 - metaW) / g.measureText(name).width))));
      if (i !== liftedItem) text(fit(name, titleFont, X1 - X0 - metaW), X0, y + 56, titleFont, open || (it.roles && hot) ? INK : 'rgba(242,244,247,0.78)', contentT);
      const more = it.roles && hot ? '↵  view details  →' : '';
      if (more) text(more, X1 - 8, y + 92, label(23), ACCENT, -1e3, 'right');
      if (it.meta) text(it.meta, X1, y + 52, label(21), DIM, contentT, 'right');
      const sub = it.sub || it.roles?.map(r => r.title).join('  ·  ');
      if (sub) text(fit(sub, label(23), X1 - X0 - (more ? 290 : 0)), X0, y + 92, label(23), DIM, contentT);
      if (open) {
        let ly = y + 150;
        lines.forEach((l, k) => {
          if (k) ly += l.gap;
          const base = Math.max(contentT, itemT) - seq * 0.03 + k * 0.05;   // details roll in line by line
          if (l.t) text(l.t, X0, ly, bodyFont, ACCENT, base);
          text(l.s, X0 + l.x, ly, bodyFont, 'rgba(242,244,247,0.86)', base);
          ly += 44;
        });
        if (it.link) text(fit(`↵  open ${it.link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}  ↗`, label(23), X1 - X0), X0, ly + 20, label(23), ACCENT, contentT);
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
    g.globalAlpha = paneA * enter(2);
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
    const items = sections[S.sec].items;
    if (S.focus === 'list') S.item = Math.max(0, Math.min(items.length - 1, S.item + dir));
    else setSec(Math.max(0, Math.min(sections.length - 1, S.sec + dir)));
  }

  // draw every section once, out of sight, so their letters are ready
  time = 60; S.focus = 'list';
  sections.forEach((_, i) => { S.sec = i; draw(); });
  S.focus = 'nav'; S.sec = 0;
  draw();
  return {
    texture, blank, key, pointer, wheel, open: openSec, choose: openItem,
    /** The large menu's lines, for the points to settle into: where each is, and the box it's printed in. */
    menuLines: () => sections.map((s, i) => {
      const n = navRow(i, 0), line = { text: s.title.toLowerCase(), x: n.x, y: n.y, font: heading(n.size) };
      g.font = line.font;
      return { ...line, box: [n.x - 6, n.y - n.size * 0.86, n.x + g.measureText(line.text).width + 12, n.y + n.size * 0.36] };
    }),
    /** How much of each side of the screen (canvas units) the window cuts off when zoomed in. True if that changed. */
    setFrame(ix, iy) {
      if (Math.abs(L - 80 - ix) < 1 && Math.abs(T - iy) < 1) return false;
      frame(ix, iy);
      draw();
      return true;
    },
    /** Back to the large menu, at once. */
    home() { S.focus = 'nav'; S.sec = S.item = 0; S.scroll = S.scrollTo = 0; navK = 0; closeT = -9; hover = null; },
    /** Where item `i`'s title is drawn (baseline start, canvas px), and hiding it while it's off on its own page. */
    titleAt: i => titleAt[i],
    lift(i) { liftedItem = i; hover = null; },
    get state() { return { ...S, moving }; },
    update(dt) {
      time += dt;
      const goal = S.focus === 'list' ? 1 : 0, was = navK, wasAt = S.scroll;
      navK += (goal - navK) * (1 - Math.exp(-dt * 10));
      if (Math.abs(goal - navK) < 0.001) navK = goal;
      S.scroll += (S.scrollTo - S.scroll) * (1 - Math.exp(-dt * 14));
      if (Math.abs(S.scrollTo - S.scroll) < 0.5) S.scroll = S.scrollTo;
      const key = `${S.sec}|${S.focus}|${S.item}|${hover?.kind}${hover?.i}|${new Date().getMinutes()}|${liftedItem}`;
      if (moving || navK !== was || S.scroll !== wasAt || key !== lastKey) { lastKey = key; draw(); }
    },
  };
}
