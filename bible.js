import * as THREE from 'three';
import { LIGHT } from './device.js';
import { canvasTexture } from './kit.js';
import { contact, filmic } from './shine.js';

/* A black leather Bible with gilt edges that drops onto the table, settles, and falls open at the Psalms (King James Version, public domain).
   Metres. In its own space the spine runs along z, the right-hand half lies at x 0…W and the left-hand half swings over from on top of it
   to x −W…0. The top of the page is at −z. */

const W = 0.152, D = 0.222, C = 0.0026, TP = 0.0165, E = 0.0035;    // a page's width and height, the boards, the paper in each half, the boards' overhang
const HALF = C + TP;                                                   // each half's thickness, closed
const { clamp, smoothstep, lerp } = THREE.MathUtils;
const easeOut = t => 1 - Math.pow(1 - t, 3);

const PSALMS = [
  ['1', ['Blessed is the man that walketh not in the counsel of the ungodly, nor standeth in the way of sinners, nor sitteth in the seat of the scornful.',
    'But his delight is in the law of the LORD; and in his law doth he meditate day and night.',
    'And he shall be like a tree planted by the rivers of water, that bringeth forth his fruit in his season; his leaf also shall not wither; and whatsoever he doeth shall prosper.',
    'The ungodly are not so: but are like the chaff which the wind driveth away.',
    'Therefore the ungodly shall not stand in the judgment, nor sinners in the congregation of the righteous.',
    'For the LORD knoweth the way of the righteous: but the way of the ungodly shall perish.']],
  ['23', ['The LORD is my shepherd; I shall not want.',
    'He maketh me to lie down in green pastures: he leadeth me beside the still waters.',
    'He restoreth my soul: he leadeth me in the paths of righteousness for his name’s sake.',
    'Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.',
    'Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.',
    'Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.']],
  ['100', ['Make a joyful noise unto the LORD, all ye lands.',
    'Serve the LORD with gladness: come before his presence with singing.',
    'Know ye that the LORD he is God: it is he that hath made us, and not we ourselves; we are his people, and the sheep of his pasture.',
    'Enter into his gates with thanksgiving, and into his courts with praise: be thankful unto him, and bless his name.',
    'For the LORD is good; his mercy is everlasting; and his truth endureth to all generations.']],
  ['117', ['O praise the LORD, all ye nations: praise him, all ye people.',
    'For his merciful kindness is great toward us: and the truth of the LORD endureth for ever. Praise ye the LORD.']],
  ['121', ['I will lift up mine eyes unto the hills, from whence cometh my help.',
    'My help cometh from the LORD, which made heaven and earth.',
    'He will not suffer thy foot to be moved: he that keepeth thee will not slumber.',
    'Behold, he that keepeth Israel shall neither slumber nor sleep.',
    'The LORD is thy keeper: the LORD is thy shade upon thy right hand.',
    'The sun shall not smite thee by day, nor the moon by night.',
    'The LORD shall preserve thee from all evil: he shall preserve thy soul.',
    'The LORD shall preserve thy going out and thy coming in from this time forth, and even for evermore.']],
  ['133', ['Behold, how good and how pleasant it is for brethren to dwell together in unity!',
    'It is like the precious ointment upon the head, that ran down upon the beard, even Aaron’s beard: that went down to the skirts of his garments;',
    'As the dew of Hermon, and as the dew that descended upon the mountains of Zion: for there the LORD commanded the blessing, even life for evermore.']],
];

/** The two open pages side by side: the left-hand page on the left half of the picture. */
function pages(g, w, h) {
  g.fillStyle = '#efe7d6'; g.fillRect(0, 0, w, h);
  // thin paper: a faint grain, darker into the gutter and at the outer edges
  const px = g.getImageData(0, 0, w, h);
  let r = 5; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < px.data.length; i += 4) { const n = (rnd() - 0.5) * 7; px.data[i] += n; px.data[i + 1] += n; px.data[i + 2] += n; }
  g.putImageData(px, 0, 0);
  const gut = g.createLinearGradient(0, 0, w, 0);
  gut.addColorStop(0, 'rgba(90,70,40,0.10)'); gut.addColorStop(0.04, 'rgba(90,70,40,0)'); gut.addColorStop(0.43, 'rgba(90,70,40,0)');
  gut.addColorStop(0.5, 'rgba(60,45,25,0.28)'); gut.addColorStop(0.57, 'rgba(90,70,40,0)'); gut.addColorStop(0.96, 'rgba(90,70,40,0)'); gut.addColorStop(1, 'rgba(90,70,40,0.10)');
  g.fillStyle = gut; g.fillRect(0, 0, w, h);

  const pw = w / 2, top = h * 0.075, bottom = h * 0.93, size = h * 0.0168, lead = size * 1.24, ink = '#1d1a16';
  const flow = [];                                                    // every line to set, in order: [kind, text]
  for (const [n, verses] of [...PSALMS, ...PSALMS]) { flow.push(['head', `PSALM ${n}`]); verses.forEach((v, i) => flow.push(['verse', v, i + 1])); }
  let item = 0, word = 0;
  const columns = [];
  for (const side of [0, 1]) {
    const outer = side ? pw * 0.92 : pw * 0.08, inner = side ? pw * 0.1 : pw * 0.9;
    const x0 = side * pw + Math.min(outer, inner), x1 = side * pw + Math.max(outer, inner), mid = (x0 + x1) / 2, gap = pw * 0.035;
    columns.push([x0, mid - gap], [mid + gap, x1]);
    g.fillStyle = ink; g.textBaseline = 'alphabetic';
    g.font = `600 ${size * 0.95}px Georgia, "Times New Roman", serif`; g.textAlign = 'center';
    g.fillText('P S A L M S', mid, top - size * 0.6);
    g.textAlign = side ? 'right' : 'left'; g.fillText(side ? '613' : '612', side ? x1 : x0, top - size * 0.6);
    g.fillRect(x0, top - size * 0.1, x1 - x0, Math.max(1, size * 0.06));
    g.fillRect(mid - 0.5, top + size * 0.6, Math.max(1, size * 0.05), bottom - top - size);
  }
  g.textAlign = 'left';
  for (const [x0, x1] of columns) {
    let y = top + size * 1.6;
    while (y < bottom && item < flow.length) {
      const [kind, text, num] = flow[item];
      if (kind === 'head') {
        g.font = `700 ${size * 0.92}px Georgia, serif`; g.textAlign = 'center'; g.fillText(text, (x0 + x1) / 2, y + size * 0.3); g.textAlign = 'left';
        y += lead * 1.7; item++; word = 0; continue;
      }
      const words = text.split(' ');
      let x = x0;
      if (word === 0) {                                               // the verse's number, small and bold
        g.font = `700 ${size * 0.62}px Georgia, serif`; g.fillText(String(num), x, y - size * 0.32); x += g.measureText(String(num)).width + size * 0.22;
      }
      g.font = `${size}px Georgia, "Times New Roman", serif`;
      const space = g.measureText(' ').width;
      while (word < words.length) {
        const wd = g.measureText(words[word]).width;
        if (x + wd > x1 && x > x0) break;
        g.fillText(words[word], x, y); x += wd + space; word++;
      }
      y += lead;
      if (word >= words.length) { item++; word = 0; }
    }
  }
}

/** The front board: the title in gold leaf, inside a blind-tooled border. */
function title(g, w, h) {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = w * 0.006; g.strokeRect(w * 0.06, h * 0.05, w * 0.88, h * 0.9);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `600 ${w * 0.12}px Georgia, "Times New Roman", serif`;
  g.letterSpacing = `${w * 0.02}px`;
  g.fillText('HOLY', w / 2, h * 0.36); g.fillText('BIBLE', w / 2, h * 0.47);
  g.fillRect(w * 0.38, h * 0.565, w * 0.24, w * 0.006);
}

/** The paper in one half, as its top and its three cut edges. `side`: 1 for the right-hand half, −1 for the left. */
function paperBlock(side) {
  const NU = 30, NV = 12;
  const top = new THREE.BufferGeometry(), edge = new THREE.BufferGeometry();
  const tp = new Float32Array((NU + 1) * (NV + 1) * 3), tuv = new Float32Array((NU + 1) * (NV + 1) * 2), ti = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const u = i / NU, v = j / NV, k = j * (NU + 1) + i;
    tuv[k * 2] = side > 0 ? 0.5 + 0.5 * u : 0.5 - 0.5 * u; tuv[k * 2 + 1] = 1 - v;
    if (i < NU && j < NV) { const a = k, b = k + 1, c = k + NU + 1, d = c + 1; side > 0 ? ti.push(a, c, b, b, c, d) : ti.push(a, b, c, b, d, c); }
  }
  top.setAttribute('position', new THREE.BufferAttribute(tp, 3)); top.setAttribute('uv', new THREE.BufferAttribute(tuv, 2)); top.setIndex(ti);
  // the edges: the outer one (u = 1), then the head and the tail (v = 0, 1), each a strip from the boards up to the top
  const rim = [...Array.from({ length: NV + 1 }, (_, j) => [1, j / NV]), null, ...Array.from({ length: NU + 1 }, (_, i) => [i / NU, 0]), null, ...Array.from({ length: NU + 1 }, (_, i) => [i / NU, 1])];
  const runs = []; let run = [];
  for (const p of rim) { if (p) run.push(p); else { runs.push(run); run = []; } }
  runs.push(run);
  const n = runs.reduce((a, r) => a + r.length * 2, 0), ep = new Float32Array(n * 3), euv = new Float32Array(n * 2), ei = [];
  let o = 0;
  for (const r of runs) {
    r.forEach((_, q) => { euv.set([q / (r.length - 1), 0], (o + q * 2) * 2); euv.set([q / (r.length - 1), 1], (o + q * 2 + 1) * 2); if (q) { const a = o + q * 2 - 2; ei.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
    o += r.length * 2;
  }
  edge.setAttribute('position', new THREE.BufferAttribute(ep, 3)); edge.setAttribute('uv', new THREE.BufferAttribute(euv, 2)); edge.setIndex(ei);
  const x = u => side * (0.0015 + u * (W - 0.002)), z = v => (v - 0.5) * D;
  /** How high the paper stands at u across the page, `s` of the way from closed (flat) to lying open (rising to the gutter, then dipping into it). */
  const height = (u, s) => C + TP * (1 + s * (0.68 + 0.44 * Math.pow(1 - u, 0.55) * (1 - Math.exp(-u / 0.045)) - 1));
  function shape(s) {
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const u = i / NU, k = j * (NU + 1) + i; tp.set([x(u), height(u, s), z(j / NV)], k * 3); }
    let o = 0;
    for (const r of runs) { r.forEach(([u, v], q) => { ep.set([x(u), C * 0.5, z(v)], (o + q * 2) * 3); ep.set([x(u), height(u, s), z(v)], (o + q * 2 + 1) * 3); }); o += r.length * 2; }
    for (const g of [top, edge]) { g.attributes.position.needsUpdate = true; g.computeVertexNormals(); }
  }
  return { top, edge, shape, height };
}

/** `rest`: where it ends up on the table, { x, z, yaw }. */
export function createBible(env, deskY, rest) {
  const paper = filmic(new THREE.MeshStandardMaterial({ map: canvasTexture(LIGHT ? 1024 : 2048, Math.round((LIGHT ? 1024 : 2048) * D / (2 * W)), pages, true), roughness: 0.82, envMap: env, envMapIntensity: 0.55, side: THREE.DoubleSide }));
  const lines = canvasTexture(4, 128, (g, w, h) => { for (let y = 0; y < h; y++) { const k = 150 + ((y * 7919) % 97); g.fillStyle = `rgb(${k},${k},${k})`; g.fillRect(0, y, w, 1); } });
  lines.wrapS = lines.wrapT = THREE.RepeatWrapping;
  const gilt = filmic(new THREE.MeshStandardMaterial({ color: 0xdcb562, metalness: 0.9, roughness: 0.3, roughnessMap: lines, bumpMap: lines, bumpScale: 0.3, envMap: env, envMapIntensity: 1.5, side: THREE.DoubleSide }));
  const leather = filmic(new THREE.MeshPhysicalMaterial({ color: 0x060607, roughness: 0.72, specularIntensity: 0.25, sheen: 0.25, sheenRoughness: 0.7, sheenColor: 0x262624, envMap: env, envMapIntensity: 0.25 }));
  const goldLeaf = filmic(new THREE.MeshStandardMaterial({ color: 0xd8b25e, metalness: 1, roughness: 0.3, alphaMap: canvasTexture(512, 740, title), transparent: true, depthWrite: false, envMap: env, envMapIntensity: 1.3 }));
  const shadowy = m => { m.castShadow = m.receiveShadow = true; return m; };

  const board = side => shadowy(new THREE.Mesh(new THREE.BoxGeometry(W + E, C, D + 2 * E), leather)).translateX(side * (W + E) / 2).translateY(C / 2);
  const right = paperBlock(1), left = paperBlock(-1);
  const rightHalf = new THREE.Group().add(board(1), shadowy(new THREE.Mesh(right.top, paper)), shadowy(new THREE.Mesh(right.edge, gilt)));
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.86, (W * 0.86) * 740 / 512).rotateX(Math.PI / 2).rotateY(Math.PI), goldLeaf);
  front.position.set(-(W + E) / 2, -0.0002, 0);
  const leftHalf = new THREE.Group().add(board(-1), shadowy(new THREE.Mesh(left.top, paper)), shadowy(new THREE.Mesh(left.edge, gilt)), front);
  leftHalf.position.y = -HALF;
  const hinge = new THREE.Group().add(leftHalf); hinge.position.y = HALF;
  // the spine, round when it's shut and pressed flat under the gutter when it's open
  const spine = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(HALF + 0.0006, HALF + 0.0006, D + 2 * E, 24, 1, true, Math.PI, Math.PI).rotateX(Math.PI / 2), leather));

  // a few leaves that follow the board over, a beat behind it
  const LEAVES = 3, leaves = Array.from({ length: LEAVES }, () => {
    const g = new THREE.BufferGeometry(), N = 16, p = new Float32Array((N + 1) * 2 * 3), uv = new Float32Array((N + 1) * 2 * 2), idx = [];
    for (let i = 0; i <= N; i++) { uv.set([0.5 + 0.5 * i / N, 1, 0.5 + 0.5 * i / N, 0], i * 4); if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = shadowy(new THREE.Mesh(g, paper)); m.visible = false; m.frustumCulled = false;
    return { m, p, N };
  });
  function leaf({ m, p, N }, k, lift) {                               // k: 0 lying on the right, 1 on the left; it bows as it goes over
    const a0 = Math.PI * k, bow = 1.1 * Math.sin(Math.PI * k), y0 = C + TP * 0.73 + lift;
    let x = 0, y = y0;
    for (let i = 0; i <= N; i++) {
      const a = a0 + bow * (i / N) * (k < 0.5 ? 1 : -1) * 0.5, step = W / N;
      p.set([x, y, -D / 2], i * 6); p.set([x, y, D / 2], i * 6 + 3);
      x += Math.cos(a) * step; y += Math.sin(a) * step;
    }
    m.geometry.attributes.position.needsUpdate = true; m.geometry.computeVertexNormals();
  }

  // the ribbon, along the gutter and out over the foot of the page onto the table
  const ribbonGeo = new THREE.BufferGeometry(), RP = [[0.002, -0.42], [0.002, 0.5], [0.0035, 0.56], [0.006, 0.62], [0.009, 0.75]];
  const ribbon = shadowy(new THREE.Mesh(ribbonGeo, new THREE.MeshStandardMaterial({ color: 0x7c1418, roughness: 0.55, envMap: env, envMapIntensity: 0.6, side: THREE.DoubleSide })));
  {
    const pos = [], idx = [];
    RP.forEach(([dx, v], i) => {
      const z = v * D, y = i === 0 || i === 1 ? right.height(0.02, 1) + 0.0004 : i === 2 ? C * 0.6 + 0.004 : i === 3 ? 0.0012 : 0.0004;
      pos.push(dx - 0.0032, y, z, dx + 0.0032, y, z);
      if (i) { const a = i * 2 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
    ribbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ribbonGeo.setIndex(idx); ribbonGeo.computeVertexNormals();
  }

  const book = new THREE.Group().add(rightHalf, hinge, spine, ribbon, ...leaves.map(l => l.m));
  const under = contact(1, 1, 0.85);
  const group = new THREE.Group().add(book, under);
  group.position.set(rest.x, deskY, rest.z); group.rotation.y = rest.yaw;
  under.position.y = 0.0006;

  /** Lays it out `k` of the way from shut to open. */
  function open(k) {
    const s = smoothstep(k, 0, 1);
    hinge.rotation.z = Math.PI * (1 + Math.min(k, 1));
    right.shape(s); left.shape(s);
    spine.scale.set(lerp(1, 0.08, s), lerp(1, 0.2, s), 1); spine.position.y = lerp(HALF, C * 0.6, s);
    ribbon.visible = k > 0.98;
    under.scale.set(lerp(W + 0.01, 2 * W + 0.02, s), 1, D + 0.02); under.position.x = lerp((W + E) / 2, 0, s);
  }

  // the timing, from when it's let go: a drop with a little turn, a small bounce, a breath, then open
  const DROP = 0.46, HIGH = 0.62, OPEN_AT = DROP + 0.42, OPENING = 1.05, END = OPEN_AT + OPENING + 0.25;
  let opened = -1;
  function fall(t) {
    if (t < 0) { group.visible = false; return; }
    group.visible = true;
    const f = clamp(t / DROP, 0, 1);
    const bounce = t > DROP ? 0.011 * Math.max(0, Math.sin((t - DROP) / 0.2 * Math.PI)) * (t - DROP < 0.2) : 0;
    book.position.set(0.03 * (1 - f), HIGH * (1 - f * f) + bounce, -0.05 * (1 - f));
    book.rotation.set(0.5 * (1 - f) * (1 - f), -0.6 * (1 - f), 0.12 * Math.sin(f * Math.PI) * (1 - f));
    const lift = book.position.y;
    under.material.opacity = 0.85 * clamp(1 - lift / 0.12, 0, 1);
    const k = t < OPEN_AT ? 0 : (() => { const x = clamp((t - OPEN_AT) / OPENING, 0, 1); return x < 0.82 ? easeOut(x / 0.82) * 1.04 : 1.04 - 0.04 * smoothstep(x, 0.82, 1); })();
    if (k !== opened) { open(k); opened = k; }
    leaves.forEach((l, i) => {
      const x = clamp((t - OPEN_AT - 0.1 - i * 0.09) / (OPENING * 0.95), 0, 1), kk = easeOut(x);
      l.m.visible = x > 0 && x < 1;
      if (l.m.visible) leaf(l, kk, 0.0004 * (i + 1));
    });
  }
  fall(99);
  return { group, fall, END };
}
