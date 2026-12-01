/* Hades Arcade: eight games, ten levels each. Plain JavaScript, no libraries. */
(() => {
'use strict';

/* ==========================================================================
   Core: palette, drawing helpers, seeded random numbers, the game registry.
   Every game plays on the same 480 x 640 board. Nothing here touches the page.
   ========================================================================== */
const W = 480, H = 640;
const C = {
  ink: '#1d1a16', paper: '#f3e8cf', cream: '#fff8e6', red: '#e0472c', deep: '#a82f1c', yellow: '#f4b52e',
  teal: '#1f7a69', mint: '#8cc9a8', blue: '#2756a3', sky: '#9cc7e4', pink: '#ea8f9d', green: '#5e9a45',
  leaf: '#3f7a35', brown: '#9a5d33', wood: '#c98a4b', gray: '#8c857a', stone: '#c9c0ae', night: '#232838'
};
const FONT = { slab: '"Alfa Slab One", Georgia, serif', sans: '"Karla", system-ui, sans-serif' };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const hypot = Math.hypot;
function rng(seed) { // mulberry32: the same level always builds the same way
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = (n) => Math.floor(f() * n);
  f.pick = (list) => list[Math.floor(f() * list.length)];
  f.range = (a, b) => a + f() * (b - a);
  return f;
}

/* ---------- drawing: flat colour, ink outlines ---------- */
function path(g, fill, line = 3, stroke = C.ink) {
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (line) { g.lineWidth = line; g.strokeStyle = stroke; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(); }
}
function rr(g, x, y, w, h, r = 0) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath(); g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function box(g, x, y, w, h, r, fill, line = 3, stroke) { rr(g, x, y, w, h, r); path(g, fill, line, stroke); }
function dot(g, x, y, r, fill, line = 3, stroke) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); path(g, fill, line, stroke); }
function oval(g, x, y, rx, ry, fill, line = 3, rot = 0) { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); path(g, fill, line); }
function poly(g, pts, fill, line = 3, stroke) {
  g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); path(g, fill, line, stroke);
}
function seg(g, x1, y1, x2, y2, color = C.ink, w = 3) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); path(g, null, w, color); }
function star(g, x, y, r, fill, line = 2.5) {
  const pts = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r * 0.46 : r; pts.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); }
  poly(g, pts, fill, line);
}
function heart(g, x, y, s, fill, line = 2.5) {
  g.beginPath(); g.moveTo(x, y + s * 0.85);
  g.bezierCurveTo(x - s * 1.35, y - s * 0.05, x - s * 0.75, y - s * 1.1, x, y - s * 0.4);
  g.bezierCurveTo(x + s * 0.75, y - s * 1.1, x + s * 1.35, y - s * 0.05, x, y + s * 0.85);
  path(g, fill, line);
}
function text(g, str, x, y, size, color = C.ink, align = 'center', font = 'slab', weight = '') {
  g.font = `${weight || (font === 'slab' ? 400 : 700)} ${size}px ${FONT[font]}`;
  g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(str, x, y);
}
function bg(g, color) { g.fillStyle = color; g.fillRect(0, 0, W, H); }
/* a flat tag on the board, used for short in-game messages */
function tag(g, str, x, y, fill = C.cream, color = C.ink, size = 15) {
  g.font = `400 ${size}px ${FONT.slab}`; const w = g.measureText(str).width + 24;
  box(g, x - w / 2 + 3, y - size + 3, w, size * 2, 6, C.ink, 0);
  box(g, x - w / 2, y - size, w, size * 2, 6, fill, 2.5);
  text(g, str, x, y + 1, size, color);
}

/* ---------- registry ---------- */
const GAMES = [];
function addGame(def) { GAMES.push(def); return def; }

/* ==========================================================================
   1. Karton Kart: lane racing across a kitchen floor.
   The whole track is built before the race. One lane in every row is always
   open, and it never moves more than one lane from the row before, so every
   level can be finished without being hit.
   ========================================================================== */
const KART = (() => {
  const ROAD_X = 48, ROAD_W = 384, KY = 520;
  const LEVELS = [
    // lanes, speed (px/s), length (m), seconds between rows, most blocked lanes in a row, sliding obstacles (chance)
    [3, 250, 450, 0.95, 1, 0], [3, 275, 580, 0.9, 1, 0], [3, 295, 680, 0.84, 2, 0], [3, 320, 780, 0.76, 2, 0], [3, 335, 880, 0.74, 2, 0.18],
    [4, 330, 950, 0.74, 2, 0.1], [4, 355, 1060, 0.68, 3, 0.15], [4, 380, 1200, 0.64, 3, 0.22], [4, 405, 1320, 0.58, 3, 0.26], [4, 435, 1500, 0.54, 3, 0.3]
  ].map(([lanes, speed, goal, gap, block, move]) => ({ lanes, speed, goal, gap, block, move }));

  function build(L, seed) {
    const r = rng(seed), rows = [], caps = [], gapPx = L.speed * L.gap, end = L.goal * 10 - 260;
    let safe = Math.floor(L.lanes / 2);
    for (let p = 640, n = 0; p < end; p += gapPx, n++) {
      safe = clamp(safe + r.int(3) - 1, 0, L.lanes - 1);
      const others = [...Array(L.lanes).keys()].filter((l) => l !== safe).sort(() => r() - 0.5);
      const count = 1 + r.int(Math.min(L.block, others.length));
      const items = others.slice(0, count).map((lane) => ({ lane, x: lane, from: lane, kind: r.pick(['mug', 'egg', 'can', 'sponge']) }));
      // a sliding obstacle starts in another blocked-free lane; neither end is ever the open lane
      const free = others.slice(count);
      if (free.length && r() < L.move) { const it = items[0]; const near = free.filter((l) => Math.abs(l - it.lane) === 1); if (near.length) { it.from = near[0]; it.x = near[0]; } }
      rows.push({ p, safe, items });
      if (n % 2 === 1) caps.push({ p: p + gapPx / 2, lane: safe, got: false });
    }
    return { rows, caps };
  }

  function drawThing(g, x, y, kind) {
    g.save(); g.translate(x, y);
    oval(g, 3, 20, 27, 8, 'rgba(29,26,22,.22)', 0);
    if (kind === 'mug') { dot(g, 24, 0, 12, null, 8); dot(g, 24, 0, 12, null, 3, C.blue); dot(g, 0, 0, 25, C.blue); dot(g, 0, 0, 17, C.brown); dot(g, -5, -5, 4, C.wood, 0); }
    else if (kind === 'egg') { box(g, -29, -21, 58, 42, 8, C.stone); for (const ex of [-14, 14]) for (const ey of [-9, 9]) oval(g, ex, ey, 10, 8, C.cream, 2.5); }
    else if (kind === 'can') { dot(g, 0, 0, 25, C.gray); dot(g, 0, 0, 19, C.stone, 2); box(g, -4, -13, 8, 16, 4, C.gray, 2.5); }
    else { box(g, -28, -20, 56, 40, 10, C.yellow); box(g, -28, 6, 56, 14, 7, C.green); for (const [a, b] of [[-14, -9], [4, -4], [17, -11], [-3, -14]]) dot(g, a, b, 2.6, C.wood, 0); }
    g.restore();
  }
  function drawKart(g, x, y, lean = 0, boost = false) {
    g.save(); g.translate(x, y); g.rotate(lean);
    if (boost) { poly(g, [[-16, 32], [-8, 66], [0, 40], [8, 66], [16, 32]], C.yellow); poly(g, [[-8, 34], [0, 54], [8, 34]], C.red, 0); }
    for (const [wx, wy] of [[-32, -20], [20, -20], [-34, 12], [22, 12]]) box(g, wx, wy, 13, 22, 5, C.ink, 0);
    poly(g, [[-16, -36], [16, -36], [24, -8], [26, 30], [-26, 30], [-24, -8]], C.wood);
    seg(g, -20, -10, 20, -10, C.brown, 3);
    box(g, -26, 24, 52, 10, 4, C.red);
    dot(g, 0, 4, 14, C.red); dot(g, 0, 0, 7, C.cream, 2.5);
    box(g, -9, -30, 18, 12, 3, C.cream, 2);
    g.restore();
  }
  function drawCap(g, x, y) { dot(g, x, y, 14, C.red); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5; seg(g, x + Math.cos(a) * 9, y + Math.sin(a) * 9, x + Math.cos(a) * 13, y + Math.sin(a) * 13, C.cream, 2); } star(g, x, y, 6, C.yellow, 0); }

  function floor(g, off) {
    bg(g, C.teal);
    g.fillStyle = '#26897a';
    for (let y = -60 + (off % 60); y < H; y += 60) for (let x = 0; x < W; x += 60) if (((x / 60) + Math.floor((y - off) / 60 + 1000)) % 2 === 0) g.fillRect(x, y, 60, 60);
    box(g, ROAD_X - 12, -10, ROAD_W + 24, H + 20, 0, C.cream);
    g.fillStyle = C.wood; g.fillRect(ROAD_X, 0, ROAD_W, H);
    for (let x = ROAD_X + 48; x < ROAD_X + ROAD_W; x += 48) { g.fillStyle = 'rgba(29,26,22,.09)'; g.fillRect(x, 0, 2, H); }
  }

  function make(L, api, level) {
    const track = build(L, 100 + level);
    const lw = ROAD_W / L.lanes, laneX = (l) => ROAD_X + (l + 0.5) * lw;
    const s = { lane: Math.floor(L.lanes / 2), x: 0, run: 0, lives: 3, inv: 0, boost: 0, charges: 1, caps: 0, done: false, flung: [], t: 0 };
    s.x = laneX(s.lane);
    let touch = null;
    const steer = (d) => { const n = clamp(s.lane + d, 0, L.lanes - 1); if (n !== s.lane) { s.lane = n; api.sfx('tick'); } };
    const boost = () => { if (s.boost <= 0 && s.charges > 0) { s.charges--; s.boost = 1.5; api.sfx('boost'); } };
    return {
      state: s, track, laneX,
      press(k) { if (k === 'left') steer(-1); else if (k === 'right') steer(1); else if (k === 'a' || k === 'up') boost(); },
      point(type, x, y) {
        if (type === 'cancel') touch = null;
        else if (type === 'down') touch = { x, y, used: false };
        else if (type === 'move' && touch && !touch.used) {
          if (Math.abs(x - touch.x) > 30) { steer(Math.sign(x - touch.x)); touch.used = true; }
          else if (touch.y - y > 40) { boost(); touch.used = true; }
        } else if (type === 'up' && touch) { if (!touch.used) steer(x < s.x ? -1 : 1); touch = null; }
      },
      update(dt) {
        if (s.done) return;
        s.t += dt; s.inv = Math.max(0, s.inv - dt); s.boost = Math.max(0, s.boost - dt);
        const v = L.speed * (s.boost > 0 ? 1.7 : 1);
        s.run += v * dt;
        const tx = laneX(s.lane); s.x += clamp(tx - s.x, -900 * dt, 900 * dt);
        for (const row of track.rows) {
          const y = KY - (row.p - s.run);
          if (y < -80 || y > KY + 80) continue;
          for (const it of row.items) {
            if (it.gone) continue;
            if (it.x !== it.lane && y > 140) it.x += clamp(it.lane - it.x, -2.6 * dt, 2.6 * dt);
            if (Math.abs(y - KY) < 46 && Math.abs(laneX(it.x) - s.x) < 44) {
              if (s.boost > 0) { it.gone = true; s.flung.push({ x: laneX(it.x), y, kind: it.kind, vx: (laneX(it.x) < W / 2 ? -1 : 1) * 420, a: 0 }); api.sfx('hit'); }
              else if (s.inv <= 0) { it.gone = true; s.lives--; s.inv = 1.3; s.flung.push({ x: laneX(it.x), y, kind: it.kind, vx: (laneX(it.x) < s.x ? -1 : 1) * 320, a: 0 }); api.sfx('crash'); if (s.lives <= 0) { s.done = true; api.lose(`You made it ${Math.floor(s.run / 10)} of ${L.goal} m.`); return; } }
            }
          }
        }
        for (const c of track.caps) if (!c.got && Math.abs(KY - (c.p - s.run)) < 34 && Math.abs(laneX(c.lane) - s.x) < 34) {
          c.got = true; s.caps++; api.sfx('coin'); if (s.caps >= 3) { s.caps = 0; s.charges = Math.min(3, s.charges + 1); api.sfx('power'); }
        }
        for (const f of s.flung) { f.x += f.vx * dt; f.y += 120 * dt; f.a += 9 * dt; }
        s.flung = s.flung.filter((f) => f.x > -60 && f.x < W + 60);
        if (s.run >= L.goal * 10) { s.done = true; api.win(s.lives, `${L.goal} m with ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left.`); }
      },
      draw(g) {
        floor(g, s.run);
        g.setLineDash([22, 24]); g.lineDashOffset = -s.run;
        for (let l = 1; l < L.lanes; l++) seg(g, ROAD_X + l * lw, -50, ROAD_X + l * lw, H + 50, C.cream, 4);
        g.setLineDash([]);
        const fy = KY - (L.goal * 10 - s.run);
        if (fy > -60) { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? C.ink : C.cream; g.fillRect(ROAD_X + i * 24, fy - 24 + j * 24, 24, 24); } tag(g, 'FINISH', W / 2, fy - 46, C.yellow); }
        for (const c of track.caps) { const y = KY - (c.p - s.run); if (!c.got && y > -30 && y < H + 30) drawCap(g, laneX(c.lane), y); }
        for (const row of track.rows) {
          const y = KY - (row.p - s.run); if (y < -120 || y > H + 60) continue;
          for (const it of row.items) {
            if (it.gone) continue;
            drawThing(g, laneX(it.x), y, it.kind);
            if (Math.abs(it.lane - it.x) > 0.05 && Math.floor(s.t * 8) % 2 === 0) { const d = Math.sign(it.lane - it.x), ax = laneX(it.x) + d * 40; poly(g, [[ax - d * 7, y - 11], [ax + d * 9, y], [ax - d * 7, y + 11]], C.yellow, 2.5); }
          }
        }
        for (const f of s.flung) { g.save(); g.translate(f.x, f.y); g.rotate(f.a); drawThing(g, 0, 0, f.kind); g.restore(); }
        if (!(s.inv > 0 && Math.floor(s.inv * 10) % 2 === 0)) drawKart(g, s.x, KY, (laneX(s.lane) - s.x) * 0.0022, s.boost > 0);
      },
      hud() { return { lives: s.lives, items: [['Distance', `${Math.min(L.goal, Math.floor(s.run / 10))} / ${L.goal} m`], ['Boost', `${s.charges} · caps ${s.caps}/3`]], progress: s.run / (L.goal * 10) }; }
    };
  }

  return addGame({
    id: 'kart', name: 'Karton Kart', kind: 'Racing', color: C.red,
    blurb: 'Race a cardboard kart across the kitchen floor.',
    how: 'Reach the finish line without losing all three lives. Three bottle caps give you another boost, and a boost smashes through anything.',
    keys: '← → or A D to change lane · Space to boost', touch: 'Tap or swipe left and right · swipe up to boost',
    pad: [['left', 'Left', 'left'], ['a', 'Boost', 'bolt'], ['right', 'Right', 'right']],
    levels: LEVELS, goal: (L) => `${L.goal} m · ${L.lanes} lanes`, make, build,
    cover(g) { floor(g, 14); g.setLineDash([22, 24]); for (let l = 1; l < 3; l++) seg(g, ROAD_X + l * 128, 0, ROAD_X + l * 128, H, C.cream, 4); g.setLineDash([]); g.save(); g.translate(240, 320); g.scale(2, 2); drawThing(g, -64, -62, 'mug'); drawThing(g, 66, -20, 'sponge'); drawCap(g, 0, -64); drawKart(g, 0, 26, -0.12, true); g.restore(); }
  });
})();

/* ==========================================================================
   2. Basket ng Swerte: catch fruit, dodge paputok.
   Fruit is dealt so the basket can always travel from one landing spot to the
   next, and no paputok ever lands on that route.
   ========================================================================== */
const CATCH = (() => {
  const BY = 548, SPEED = 430, HALF = 48;
  const LEVELS = [
    // fruit points to win, seconds between fruit, fall speed, paputok chance, wind, sway
    [12, 1.15, 190, 0.12, 0, 0], [18, 1.05, 205, 0.18, 0, 0], [24, 0.96, 220, 0.25, 0, 0], [30, 0.9, 240, 0.3, 0, 0], [34, 0.86, 245, 0.3, 70, 0],
    [40, 0.78, 260, 0.35, 90, 0], [48, 0.74, 275, 0.4, 0, 46], [56, 0.68, 290, 0.45, 100, 30], [64, 0.62, 310, 0.5, 110, 40], [80, 0.56, 330, 0.55, 120, 46]
  ].map(([target, gap, fall, bomb, wind, sway]) => ({ target, gap, fall, bomb, wind, sway }));
  const KINDS = ['apple', 'orange', 'banana', 'melon', 'calamansi'];

  /* endless but fair: items are listed by the moment they reach the basket */
  function dealer(L, seed) {
    const r = rng(seed); let t = 2.4, x = W / 2, n = 0;
    return () => {
      const gap = L.gap * r.range(0.88, 1.15), nt = t + gap;
      const reach = Math.min(330, SPEED * 0.62 * gap);
      let nx = x + r.range(-reach, reach); if (nx < 52) nx = 104 - nx; if (nx > W - 52) nx = 2 * (W - 52) - nx; nx = clamp(nx, 52, W - 52);
      const kind = ++n % 9 === 0 ? 'mango' : r.pick(KINDS);
      const out = [{ at: nt, x: nx, kind, v: L.fall * r.range(0.94, 1.08), side: r() < 0.5 ? -1 : 1 }];
      if (r() < L.bomb) {
        const k = r.range(0.35, 0.65), at = lerp(t, nt, k), route = lerp(x, nx, k);
        const spots = [route - r.range(120, 190), route + r.range(120, 190)].filter((v) => v > 40 && v < W - 40);
        if (spots.length) {
          const bx = r.pick(spots);
          if (Math.abs(bx - x) > 92 && Math.abs(bx - nx) > 92) out.push({ at, x: bx, kind: 'bomb', v: out[0].v, side: out[0].side });
        }
      }
      t = nt; x = nx; return out;
    };
  }

  function fruit(g, x, y, kind, spin = 0) {
    g.save(); g.translate(x, y); g.rotate(spin);
    if (kind === 'apple') { dot(g, -7, 2, 16, C.red); dot(g, 7, 2, 16, C.red); dot(g, 0, 3, 13, C.red, 0); seg(g, 0, -11, 3, -21, C.ink, 3.5); oval(g, 10, -18, 8, 4.5, C.green, 2, -0.4); oval(g, -10, -4, 3, 6, C.pink, 0, 0.5); }
    else if (kind === 'orange') { dot(g, 0, 0, 21, '#f28a2a'); oval(g, -1, -20, 7, 3.5, C.green, 2); for (const [a, b] of [[-7, -5], [6, 4], [-3, 9], [9, -8]]) dot(g, a, b, 1.6, C.deep, 0); }
    else if (kind === 'calamansi') { dot(g, 0, 0, 16, C.green); oval(g, 8, -15, 9, 4.5, C.leaf, 2, -0.5); oval(g, -6, -6, 3, 5, C.mint, 0, 0.6); }
    else if (kind === 'banana' || kind === 'mango') {
      if (kind === 'banana') { g.beginPath(); g.moveTo(-23, -10); g.quadraticCurveTo(-4, 24, 24, 4); g.quadraticCurveTo(2, 8, -15, -15); g.closePath(); path(g, C.yellow); seg(g, -23, -10, -21, -19, C.ink, 5); }
      else { star(g, 0, 0, 33, C.cream, 0); g.beginPath(); g.moveTo(-4, -20); g.bezierCurveTo(27, -20, 24, 22, -3, 21); g.bezierCurveTo(-24, 18, -18, -18, -4, -20); path(g, C.yellow); seg(g, -3, -20, -1, -28, C.ink, 3.5); oval(g, 9, -23, 9, 4.5, C.green, 2, -0.3); oval(g, -7, -4, 3, 7, C.cream, 0, 0.4); }
    } else if (kind === 'melon') { g.beginPath(); g.arc(0, -8, 25, 0, Math.PI); g.closePath(); path(g, C.leaf); g.beginPath(); g.arc(0, -8, 19, 0, Math.PI); g.closePath(); path(g, C.red, 0); for (const sx of [-9, 0, 9]) oval(g, sx, 2, 2, 3.4, C.ink, 0); seg(g, -25, -8, 25, -8); }
    else { // paputok: a bundle of firecrackers with a lit fuse
      for (const o of [-11, 0, 11]) { box(g, o - 6, -14, 12, 34, 3, C.deep, 2.5); box(g, o - 6, -2, 12, 7, 0, C.yellow, 2); }
      g.beginPath(); g.moveTo(0, -14); g.quadraticCurveTo(2, -27, 15, -25); path(g, null, 3); star(g, 18, -25, 10, C.yellow, 2); dot(g, 18, -25, 3, C.red, 0);
    }
    g.restore();
  }
  function basket(g, x, squash = 0) {
    g.save(); g.translate(x, BY); g.scale(1 + squash * 0.12, 1 - squash * 0.12);
    poly(g, [[-HALF, 0], [HALF, 0], [HALF - 13, 46], [-HALF + 13, 46]], C.wood);
    for (let i = -2; i <= 2; i++) seg(g, i * 17, 2, i * 13, 44, C.brown, 3);
    seg(g, -HALF + 4, 16, HALF - 4, 16, C.brown, 3); seg(g, -HALF + 9, 31, HALF - 9, 31, C.brown, 3);
    box(g, -HALF - 5, -7, HALF * 2 + 10, 13, 6, C.yellow);
    g.restore();
  }
  function stall(g, t = 0) {
    bg(g, C.sky);
    for (const [cx, cy, s] of [[90, 120, 1], [340, 70, 0.8], [420, 210, 0.6]]) { const x = ((cx + t * 6 * s) % (W + 140)) - 70; oval(g, x, cy, 46 * s, 17 * s, C.cream, 0); oval(g, x + 22 * s, cy - 11 * s, 27 * s, 19 * s, C.cream, 0); }
    // market stalls behind
    for (let i = 0; i < 4; i++) { const x = i * 130 - 20; box(g, x + 8, 430, 100, 170, 0, i % 2 ? C.brown : C.wood); for (let k = 0; k < 5; k++) poly(g, [[x + k * 23.2, 386], [x + (k + 1) * 23.2, 386], [x + (k + 1) * 23.2, 428], [x + k * 23.2 + 11.6, 440], [x + k * 23.2, 428]], k % 2 ? C.cream : i % 2 ? C.teal : C.red, 2.5); }
    g.fillStyle = C.stone; g.fillRect(0, 596, W, 44); seg(g, 0, 596, W, 596);
  }

  function make(L, api, level) {
    const deal = dealer(L, 200 + level);
    const s = { x: W / 2, goal: null, lives: 3, score: 0, streak: 0, t: 0, items: [], queue: [], done: false, squash: 0, pops: [] };
    const fill = () => { while (!s.queue.length || s.queue[s.queue.length - 1].at < s.t + 6) { s.queue.push(...deal()); s.queue.sort((a, b) => a.at - b.at); } };
    const posOf = (o) => { const left = o.at - s.t, y = BY - left * o.v; const drift = L.wind ? o.side * L.wind * Math.max(0, left) : 0; const sway = L.sway ? Math.sin(left * 4.2) * L.sway * clamp(left, 0, 1) : 0; return [o.x - drift + sway, y]; };
    const pop = (str, x, color) => s.pops.push({ str, x, t: 0.8, color });
    const hurt = (why) => { s.lives--; s.streak = 0; api.sfx(why); if (s.lives <= 0) { s.done = true; api.lose(`${s.score} of ${L.target} points.`); } };
    return {
      state: s, posOf,
      point(type, x) { if (type === 'up' || type === 'cancel') return; s.goal = clamp(x, HALF, W - HALF); },
      press(k) { if (k === 'left' || k === 'right') s.goal = null; },
      update(dt) {
        if (s.done) return;
        s.t += dt; s.squash = Math.max(0, s.squash - dt * 5); fill();
        const dir = (api.held.has('right') ? 1 : 0) - (api.held.has('left') ? 1 : 0);
        if (dir) { s.x += dir * SPEED * dt; s.goal = null; } else if (s.goal !== null) s.x += clamp(s.goal - s.x, -900 * dt, 900 * dt);
        s.x = clamp(s.x, HALF, W - HALF);
        while (s.queue.length && BY - (s.queue[0].at - s.t) * s.queue[0].v > -50) s.items.push(s.queue.shift());
        // slower items may still be waiting further back in the queue
        for (let i = s.queue.length - 1; i >= 0; i--) if (BY - (s.queue[i].at - s.t) * s.queue[i].v > -50) s.items.push(...s.queue.splice(i, 1));
        for (const o of s.items) {
          if (o.gone || s.done) continue;
          const [x, y] = posOf(o);
          if (y >= BY - 14 && y <= BY + 22 && Math.abs(x - s.x) < HALF + (o.kind === 'bomb' ? -6 : 8)) {
            o.gone = true; s.squash = 1;
            if (o.kind === 'bomb') { pop('BOOM!', s.x, C.red); hurt('boom'); }
            else {
              s.streak++; const pts = (o.kind === 'mango' ? 3 : 1) + (s.streak >= 8 ? 1 : 0); s.score += pts; pop(`+${pts}`, s.x, o.kind === 'mango' ? C.yellow : C.cream); api.sfx(o.kind === 'mango' ? 'power' : 'coin');
              if (s.score >= L.target) { s.done = true; api.win(s.lives, `${s.score} points with ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left.`); }
            }
          } else if (y > 600) { o.gone = true; if (o.kind !== 'bomb') { pop('missed', x, C.stone); hurt('miss'); } }
        }
        s.items = s.items.filter((o) => !o.gone);
        for (const p of s.pops) p.t -= dt; s.pops = s.pops.filter((p) => p.t > 0);
      },
      draw(g) {
        stall(g, s.t);
        for (const o of s.items) { const [x, y] = posOf(o); fruit(g, x, y, o.kind, o.kind === 'bomb' ? Math.sin(s.t * 6) * 0.12 : (y / 140) * o.side * 0.5); }
        basket(g, s.x, s.squash);
        for (const p of s.pops) tag(g, p.str, clamp(p.x, 50, W - 50), BY - 40 - (0.8 - p.t) * 60, p.color, p.color === C.red ? C.cream : C.ink, 14);
        if (s.streak >= 8) tag(g, 'STREAK! +1', W / 2, 34, C.yellow);
        if (L.wind) tag(g, 'WINDY', 52, 34, C.cream, C.blue, 13);
      },
      hud() { return { lives: s.lives, items: [['Points', `${s.score} / ${L.target}`], ['Streak', `${s.streak}`]], progress: s.score / L.target }; }
    };
  }

  return addGame({
    id: 'catch', name: 'Basket ng Swerte', kind: 'Catching', color: C.yellow,
    blurb: 'Catch the fruit. Leave the paputok alone.',
    how: 'Fill the points goal. A dropped fruit or a caught paputok costs a life. The golden mango is worth three, and a streak of eight adds a bonus point.',
    keys: '← → or A D, or drag with the mouse', touch: 'Drag anywhere to move the basket',
    pad: [['left', 'Left', 'left'], ['right', 'Right', 'right']],
    levels: LEVELS, goal: (L) => `${L.target} points${L.wind ? ' · wind' : ''}${L.sway ? ' · swaying' : ''}`, make, dealer,
    cover(g) { stall(g, 12); g.save(); g.translate(240, 330); g.scale(2.1, 2.1); fruit(g, -62, -58, 'apple', -0.3); fruit(g, 4, -80, 'mango', 0.2); fruit(g, 66, -40, 'bomb', 0.2); g.translate(-240, -BY + 22); basket(g, 240); g.restore(); }
  });
})();

/* ==========================================================================
   3. Bouncy Buko: break every crate. Ten hand-made walls.
   1 = crate, 2 = strong crate (two hits), B = firecracker crate (takes its
   neighbours with it), # = steel (cannot break, not needed to win).
   The ball moves in small steps so it never skips through a crate.
   ========================================================================== */
const BUKO = (() => {
  const COLS = 8, CW = 56, CH = 26, OX = (W - COLS * CW) / 2, OY = 64, PY = 578, R = 10;
  const WALLS = [
    ['', '..1111..', '.111111.', '11111111'],
    ['1.1.1.1.', '.1.1.1.1', '1.1.1.1.', '.1.1.1.1', '1.1.1.1.'],
    ['22222222', '11111111', '111BB111', '11111111'],
    ['...22...', '..2112..', '.211112.', '21111112', '11B11B11'],
    ['11111111', '1......1', '1.2222.1', '1.2BB2.1', '##.11.##'],
    ['2.2..2.2', '1111111.', '.1111111', '##....##', '11111111', '1B1111B1'],
    ['22#22#22', '11#11#11', '11111111', '.B.11.B.', '11111111'],
    ['B111111B', '1#2222#1', '1#2BB2#1', '1#2222#1', '1..11..1', '11111111'],
    ['22222222', '2#.##.#2', '21111112', '#11BB11#', '.222222.', '11....11'],
    ['2B2222B2', '22222222', '#.#..#.#', '11111111', '1B1111B1', '##.22.##', '22222222']
  ];
  const LEVELS = WALLS.map((rows, i) => ({ rows, speed: 330 + i * 13, drop: 0.16 - i * 0.006 }));
  const parse = (rows) => { const out = []; rows.forEach((line, r) => [...line].forEach((ch, c) => { if (ch !== '.') out.push({ c, r, x: OX + c * CW + 2, y: OY + r * CH + 2, w: CW - 4, h: CH - 4, type: ch, hp: ch === '2' ? 2 : 1, on: true }); })); return out; };
  const COLOR = ['#e0472c', '#f4b52e', '#5e9a45', '#2756a3', '#ea8f9d', '#1f7a69', '#c98a4b'];

  function crate(g, b) {
    if (b.type === '#') { box(g, b.x, b.y, b.w, b.h, 3, C.gray); for (const dx of [7, b.w - 7]) dot(g, b.x + dx, b.y + b.h / 2, 2.4, C.stone, 1.5); return; }
    if (b.type === 'B') { box(g, b.x, b.y, b.w, b.h, 3, C.ink, 2.5); star(g, b.x + b.w / 2, b.y + b.h / 2, 10, C.yellow, 0); return; }
    box(g, b.x, b.y, b.w, b.h, 3, COLOR[b.r % COLOR.length]);
    seg(g, b.x + 6, b.y + b.h / 2, b.x + b.w - 6, b.y + b.h / 2, 'rgba(29,26,22,.35)', 2);
    if (b.type === '2') { if (b.hp === 2) box(g, b.x + 5, b.y + 5, b.w - 10, b.h - 10, 2, null, 2.5, C.cream); else seg(g, b.x + 14, b.y + 3, b.x + b.w / 2, b.y + b.h - 4, C.ink, 2.5); }
  }
  function ball(g, x, y, a) { g.save(); g.translate(x, y); g.rotate(a); dot(g, 0, 0, R + 1, C.brown, 2.5); for (const [dx, dy] of [[-3, -3], [4, -2], [0, 4]]) dot(g, dx, dy, 1.7, C.ink, 0); g.restore(); }
  function paddle(g, x, w) { box(g, x - w / 2, PY, w, 15, 7, C.cream); box(g, x - w / 2, PY, 17, 15, 7, C.red); box(g, x + w / 2 - 17, PY, 17, 15, 7, C.red); }
  const POWER = { W: ['WIDE', C.teal], M: ['x3', C.red], S: ['SLOW', C.blue], L: ['+1', C.pink] };
  function room(g) { bg(g, C.night); g.fillStyle = '#2b3145'; for (let y = 0; y < H; y += 40) for (let x = (y / 40) % 2 ? 20 : 0; x < W; x += 80) g.fillRect(x, y, 40, 40); }

  function make(L, api, level) {
    const r = rng(300 + level);
    const s = { px: W / 2, goal: null, pw: 96, lives: 3, bricks: parse(L.rows), balls: [], drops: [], wide: 0, slow: 0, ready: true, done: false, t: 0, broken: 0, dull: 0, bits: [] };
    const total = s.bricks.filter((b) => b.type !== '#').length;
    const seat = () => { s.balls = [{ x: s.px, y: PY - R - 1, vx: 0, vy: 0, a: 0 }]; s.ready = true; };
    seat();
    const speed = () => (L.speed + Math.min(70, s.broken * 1.6)) * (s.slow > 0 ? 0.72 : 1);
    const aim = (b, angle) => { const v = speed(); b.vx = Math.sin(angle) * v; b.vy = -Math.cos(angle) * v; };
    const serve = () => { if (!s.ready || s.done) return; s.ready = false; aim(s.balls[0], r.range(-0.45, 0.45)); api.sfx('hit'); };
    function smash(b, chain) {
      if (!b.on || b.type === '#') return;
      if (!chain && --b.hp > 0) { api.sfx('tick'); return; }
      b.on = false; s.broken++; s.dull = 0; api.sfx(b.type === 'B' ? 'boom' : 'coin');
      for (let i = 0; i < 4; i++) s.bits.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, vx: (i < 2 ? -1 : 1) * r.range(40, 130), vy: r.range(-160, -30), t: 0.5, color: b.type === 'B' ? C.yellow : COLOR[b.r % COLOR.length] });
      if (b.type === 'B') for (const o of s.bricks) if (o.on && Math.abs(o.c - b.c) <= 1 && Math.abs(o.r - b.r) <= 1) smash(o, true);
      if (!chain && r() < L.drop) s.drops.push({ x: b.x + b.w / 2, y: b.y, kind: r.pick(['W', 'W', 'M', 'M', 'S', 'L']) });
    }
    function step(b, dt) {
      const ox = b.x, oy = b.y;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx); s.dull++; }
      if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx); s.dull++; }
      if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy); s.dull++; }
      for (const k of s.bricks) {
        if (!k.on) continue;
        const nx = clamp(b.x, k.x, k.x + k.w), ny = clamp(b.y, k.y, k.y + k.h);
        if ((b.x - nx) ** 2 + (b.y - ny) ** 2 >= R * R) continue;
        const side = ox + R <= k.x || ox - R >= k.x + k.w, flat = oy + R <= k.y || oy - R >= k.y + k.h;
        const horizontal = side && !flat ? true : flat && !side ? false : Math.abs(b.x - (k.x + k.w / 2)) / k.w > Math.abs(b.y - (k.y + k.h / 2)) / k.h;
        if (horizontal) b.vx = (b.x < k.x + k.w / 2 ? -1 : 1) * Math.abs(b.vx);
        else b.vy = (b.y < k.y + k.h / 2 ? -1 : 1) * Math.abs(b.vy);
        b.x = ox; b.y = oy;
        if (k.type === '#') { s.dull++; api.sfx('tick'); } else smash(k, false);
        break;
      }
      if (b.vy > 0 && b.y + R >= PY && oy + R <= PY + 8 && Math.abs(b.x - s.px) <= s.pw / 2 + R * 0.8) {
        b.y = PY - R; aim(b, clamp((b.x - s.px) / (s.pw / 2), -1, 1) * 1.08); s.dull = 0; api.sfx('hit');
      }
    }
    return {
      state: s, total,
      press(k) { if (k === 'a' || k === 'up') serve(); if (k === 'left' || k === 'right') s.goal = null; },
      point(type, x) { if (type === 'cancel') return; s.goal = x; if (type === 'up') serve(); },
      update(dt) {
        if (s.done) return;
        s.t += dt; s.wide = Math.max(0, s.wide - dt); s.slow = Math.max(0, s.slow - dt);
        s.pw += clamp((s.wide > 0 ? 144 : 96) - s.pw, -200 * dt, 200 * dt);
        const dir = (api.held.has('right') ? 1 : 0) - (api.held.has('left') ? 1 : 0);
        if (dir) { s.px += dir * 520 * dt; s.goal = null; } else if (s.goal !== null) s.px += clamp(s.goal - s.px, -1400 * dt, 1400 * dt);
        s.px = clamp(s.px, s.pw / 2, W - s.pw / 2);
        if (s.ready) { const b = s.balls[0]; b.x = s.px; b.y = PY - R - 1; }
        else for (const b of s.balls) {
          // keep the pace constant, and never let the ball travel almost flat
          const v = speed(); let vx = b.vx, vy = b.vy; const m = hypot(vx, vy) || 1; vx *= v / m; vy *= v / m;
          if (Math.abs(vy) < v * 0.28) { vy = (vy < 0 ? -1 : 1) * v * 0.28; vx = (vx < 0 ? -1 : 1) * v * 0.96; }
          // bouncing between steel for too long: change the angle a little
          if (s.dull > 14) { s.dull = 0; const a = Math.atan2(vx, Math.abs(vy)) + r.range(-0.4, 0.4); vx = Math.sin(a) * v; vy = (vy < 0 ? -1 : 1) * Math.cos(a) * v; }
          b.vx = vx; b.vy = vy;
          const n = Math.ceil((v * dt) / 4); for (let i = 0; i < n; i++) step(b, dt / n);
          b.a += dt * 9;
        }
        if (!s.bricks.some((b) => b.on && b.type !== '#')) { s.done = true; api.win(s.lives, `Wall cleared with ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left.`); return; }
        for (const d of s.drops) {
          d.y += 150 * dt;
          if (d.y + 12 >= PY && d.y - 12 <= PY + 15 && Math.abs(d.x - s.px) < s.pw / 2 + 18) {
            d.gone = true; api.sfx('power');
            if (d.kind === 'W') s.wide = 14; else if (d.kind === 'S') s.slow = 9; else if (d.kind === 'L') s.lives = Math.min(3, s.lives + 1);
            else if (!s.ready && s.balls.length < 6) { const b = s.balls[0]; for (const a of [-0.6, 0.6]) { const nb = { x: b.x, y: b.y, vx: 0, vy: 0, a: 0 }; aim(nb, a); if (b.vy > 0) nb.vy = -nb.vy; s.balls.push(nb); } }
          }
        }
        s.drops = s.drops.filter((d) => !d.gone && d.y < H + 20);
        s.balls = s.balls.filter((b) => b.y < H + 30);
        if (!s.balls.length) { s.lives--; s.drops = []; s.wide = s.slow = 0; api.sfx('miss'); if (s.lives <= 0) { s.done = true; api.lose(`${s.broken} of ${total} crates broken.`); } else seat(); }
        for (const p of s.bits) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.t -= dt; } s.bits = s.bits.filter((p) => p.t > 0);
      },
      draw(g) {
        room(g);
        for (const b of s.bricks) if (b.on) crate(g, b);
        for (const p of s.bits) box(g, p.x - 4, p.y - 4, 9, 9, 1, p.color, 1.5);
        for (const d of s.drops) { const [label, color] = POWER[d.kind]; box(g, d.x - 24, d.y - 11, 48, 22, 11, color, 2.5, C.cream); text(g, label, d.x, d.y + 1, 12, C.cream); }
        paddle(g, s.px, s.pw);
        for (const b of s.balls) ball(g, b.x, b.y, b.a);
        if (s.ready) tag(g, 'TAP OR PRESS SPACE TO SERVE', W / 2, 470, C.yellow, C.ink, 13);
      },
      hud() { const left = s.bricks.filter((b) => b.on && b.type !== '#').length; return { lives: s.lives, items: [['Crates left', `${left}`]], progress: 1 - left / total }; }
    };
  }

  return addGame({
    id: 'buko', name: 'Bouncy Buko', kind: 'Breakout', color: C.teal,
    blurb: 'Bounce a buko through ten walls of crates.',
    how: 'Break every crate. Grey steel cannot be broken and does not count. Catch the falling tags for a wider paddle, three balls, a slower ball or an extra life.',
    keys: '← → or A D, or move the mouse · Space to serve', touch: 'Drag to move · lift your finger to serve',
    pad: [['left', 'Left', 'left'], ['a', 'Serve', 'dot'], ['right', 'Right', 'right']],
    levels: LEVELS, goal: (L) => `${parse(L.rows).filter((b) => b.type !== '#').length} crates`, make, parse, COLS,
    cover(g) { room(g); g.save(); g.translate(240, 320); g.scale(1.1, 1.1); g.translate(-240, -240); parse(['11111111', '22222222', '111BB111', '1.1..1.1']).forEach(crate.bind(null, g)); g.restore(); g.save(); g.translate(240, 420); g.scale(2.2, 2.2); ball(g, 18, -30, 0.5); g.translate(-240, -PY); paddle(g, 240, 96); g.restore(); }
  });
})();

/* ==========================================================================
   4. Magnet Mayhem: collect every bolt in the workshop, then use the door.
   Platforms can be jumped through from below. The magnet pulls bolts from far
   away but drains its battery, which fills up again while it is off.
   ========================================================================== */
const MAGNET = (() => {
  const GRAV = 1500, JUMP = 620, RUN = 215, PW = 28, PH = 36, REACH = 122, FLOOR = 606;
  /* p: platforms [x, y, width] · b: bolts [x, y] · s: spikes [x, y, width] (y = surface)
     w: saws [x1, y1, x2, y2, radius, seconds per round trip] · door [x, surface y] */
  const LEVELS = [
    { p: [[60, 510, 120], [250, 420, 130]], b: [[120, 480], [315, 390], [420, 575]], s: [], w: [], door: [430, FLOOR] },
    { p: [[290, 510, 130], [90, 415, 130], [270, 320, 140]], b: [[355, 480], [155, 385], [340, 290], [60, 570]], s: [[200, FLOOR, 60]], w: [], door: [310, 320] },
    { p: [[40, 510, 110], [200, 430, 90], [340, 350, 110], [150, 260, 110]], b: [[95, 480], [245, 400], [395, 320], [205, 230], [200, 190]], s: [[270, FLOOR, 90]], w: [], door: [170, 260] },
    { p: [[120, 510, 240], [20, 410, 100], [360, 410, 100], [170, 320, 140]], b: [[70, 380], [410, 380], [240, 290], [240, 480], [440, 575]], s: [[180, 510, 50]], w: [[150, 596, 330, 596, 15, 4.2]], door: [240, 320] },
    { p: [[300, 515, 150], [120, 430, 120], [310, 340, 120], [80, 250, 150], [300, 165, 150]], b: [[375, 485], [180, 400], [370, 310], [155, 220], [420, 135], [150, 120]], s: [[150, FLOOR, 110]], w: [[240, 200, 240, 470, 15, 5]], door: [340, 165] },
    { p: [[30, 515, 130], [210, 515, 90], [350, 440, 100], [200, 350, 100], [40, 270, 120], [220, 190, 120]], b: [[95, 485], [255, 485], [400, 410], [250, 320], [100, 240], [280, 160], [60, 190]], s: [[355, FLOOR, 80], [100, 515, 40]], w: [[40, 430, 300, 430, 15, 5.2]], door: [315, 190] },
    { p: [[180, 520, 120], [350, 440, 110], [180, 360, 100], [20, 280, 110], [180, 200, 120], [350, 120, 110]], b: [[240, 490], [405, 410], [230, 330], [75, 250], [240, 170], [440, 90], [50, 150], [440, 300]], s: [[60, FLOOR, 90], [230, 360, 36]], w: [[330, 250, 450, 250, 14, 3.4], [60, 450, 160, 450, 15, 3.8]], door: [375, 120] },
    { p: [[40, 520, 90], [200, 480, 80], [350, 420, 90], [210, 330, 80], [60, 270, 90], [200, 180, 80], [350, 120, 100]], b: [[85, 490], [240, 450], [395, 390], [250, 300], [105, 240], [240, 150], [400, 90], [440, 240], [40, 400]], s: [[130, FLOOR, 260]], w: [[330, 300, 330, 180, 15, 3.6], [130, 380, 330, 380, 14, 4.4]], door: [425, 120] },
    { p: [[100, 515, 100], [300, 515, 100], [195, 420, 90], [30, 340, 100], [350, 340, 100], [190, 260, 100], [60, 175, 100], [320, 175, 100]], b: [[150, 485], [350, 485], [240, 390], [80, 310], [400, 310], [240, 230], [110, 145], [370, 145], [240, 110], [30, 480]], s: [[160, FLOOR, 160], [215, 260, 40]], w: [[40, 440, 160, 440, 15, 3], [320, 440, 440, 440, 15, 3], [160, 160, 320, 160, 13, 4]], door: [345, 175] },
    { p: [[330, 520, 100], [170, 450, 90], [20, 380, 100], [180, 300, 100], [350, 250, 100], [200, 170, 90], [30, 110, 110]], b: [[380, 490], [215, 420], [70, 350], [230, 270], [400, 220], [245, 140], [85, 80], [440, 380], [30, 240], [420, 120], [140, 570]], s: [[190, FLOOR, 130], [60, 380, 30]], w: [[300, 360, 460, 360, 15, 3.2], [60, 210, 260, 230, 15, 4], [150, 520, 150, 640, 14, 2.6], [330, 80, 330, 190, 13, 3]], door: [55, 110] }
  ];

  function sawAt(w, t) { const k = (1 - Math.cos((t / w[5]) * Math.PI * 2)) / 2; return [lerp(w[0], w[2], k), lerp(w[1], w[3], k)]; }

  function bolt(g, x, y, a = 0) { g.save(); g.translate(x, y); g.rotate(a); const pts = []; for (let i = 0; i < 6; i++) { const q = (i * Math.PI) / 3; pts.push([Math.cos(q) * 12, Math.sin(q) * 12]); } poly(g, pts, C.yellow); dot(g, 0, 0, 4.5, C.brown, 2.5); g.restore(); }
  function saw(g, x, y, r, a) { g.save(); g.translate(x, y); g.rotate(a); const pts = []; for (let i = 0; i < 20; i++) { const q = (i * Math.PI) / 10, d = i % 2 ? r - 2 : r + 6; pts.push([Math.cos(q) * d, Math.sin(q) * d]); } poly(g, pts, C.stone, 2.5); dot(g, 0, 0, r * 0.4, C.red, 2.5); g.restore(); }
  function spikes(g, x, y, w) { const n = Math.max(2, Math.round(w / 14)), s = w / n; for (let i = 0; i < n; i++) poly(g, [[x + i * s, y], [x + i * s + s / 2, y - 14], [x + (i + 1) * s, y]], C.red, 2.5); }
  function plank(g, x, y, w) { box(g, x, y, w, 15, 4, C.wood); for (const dx of [8, w - 8]) dot(g, x + dx, y + 7, 2.5, C.gray, 1.5); seg(g, x + 20, y + 7, x + w - 20, y + 7, C.brown, 2); }
  function door(g, x, y, open) { box(g, x - 24, y - 56, 48, 56, 4, open ? C.night : C.teal); if (open) { box(g, x - 24, y - 56, 14, 56, 2, C.teal); dot(g, x - 14, y - 28, 2.5, C.yellow, 0); poly(g, [[x + 2, y - 36], [x + 14, y - 28], [x + 2, y - 20]], C.yellow, 2); } else { dot(g, x + 12, y - 28, 3.5, C.yellow, 2); box(g, x - 14, y - 46, 28, 14, 3, C.mint, 2); } }
  function robot(g, x, y, face, mag, walk) {
    g.save(); g.translate(x, y); const st = Math.sin(walk) * 4;
    box(g, -12, -10 + Math.max(0, st), 9, 10 - Math.max(0, st), 3, C.ink, 0); box(g, 3, -10 + Math.max(0, -st), 9, 10 - Math.max(0, -st), 3, C.ink, 0);
    box(g, -14, -32, 28, 25, 7, C.blue); box(g, -7, -26, 14, 11, 3, C.sky, 2);
    box(g, -13, -50, 26, 19, 7, C.cream); dot(g, -5 + face * 3, -41, 2.8, C.ink, 0); dot(g, 6 + face * 3, -41, 2.8, C.ink, 0);
    seg(g, 0, -50, 0, -57); dot(g, 0, -59, 4, mag ? C.yellow : C.red, 2);
    g.translate(face * 17, -22); g.scale(face, 1); g.beginPath(); g.arc(0, 0, 9, -1.9, 1.9); path(g, null, 9, C.ink); g.beginPath(); g.arc(0, 0, 9, -1.9, 1.9); path(g, null, 4.5, C.red);
    g.restore();
  }
  function shop(g) {
    bg(g, '#e9dcc0'); g.fillStyle = '#ddceae'; for (let y = 24; y < H; y += 32) for (let x = 24; x < W; x += 32) g.fillRect(x, y, 4, 4);
    // a few tools hung on the wall
    g.globalAlpha = 0.16; seg(g, 52, 70, 52, 150, C.ink, 10); box(g, 32, 56, 40, 24, 4, C.ink, 0); dot(g, 420, 520, 30, null, 10); seg(g, 420, 520, 420, 420, C.ink, 8); g.globalAlpha = 1;
    g.fillStyle = C.brown; g.fillRect(0, FLOOR, W, H - FLOOR); seg(g, 0, FLOOR, W, FLOOR, C.ink, 4);
  }

  function make(L, api) {
    const start = { x: 24, y: FLOOR };
    const s = { x: start.x, y: start.y, vx: 0, vy: 0, ground: true, face: 1, mag: false, power: 1, lives: 3, inv: 0, t: 0, walk: 0, coyote: 0, buffer: 0, bolts: L.b.map(([x, y]) => ({ x, y, got: false })), done: false, drop: 0 };
    let touch = null;
    const jump = () => { s.buffer = 0.12; };
    const toggle = () => { if (!s.mag && s.power < 0.12) { api.sfx('miss'); return; } s.mag = !s.mag; api.sfx(s.mag ? 'power' : 'tick'); };
    const hurt = () => { s.lives--; api.sfx('crash'); if (s.lives <= 0) { s.done = true; api.lose(`${s.bolts.filter((b) => b.got).length} of ${s.bolts.length} bolts collected.`); return; } Object.assign(s, { x: start.x, y: start.y, vx: 0, vy: 0, ground: true, inv: 1.5, mag: false }); };
    return {
      state: s,
      press(k) { if (k === 'a' || k === 'up') jump(); else if (k === 'b' || k === 'down') toggle(); },
      release(k) { if ((k === 'a' || k === 'up') && s.vy < -180) s.vy *= 0.6; },
      /* touching the board: hold left or right of the robot to walk, flick up to jump */
      point(type, x, y) {
        if (type === 'down') touch = { x, y, px: x, jumped: false };
        else if (type === 'move' && touch) { touch.px = x; if (!touch.jumped && touch.y - y > 36) { jump(); touch.jumped = true; } }
        else if (type === 'up' || type === 'cancel') touch = null;
      },
      update(dt) {
        if (s.done) return;
        s.t += dt; s.inv = Math.max(0, s.inv - dt);
        let dir = (api.held.has('right') ? 1 : 0) - (api.held.has('left') ? 1 : 0);
        if (!dir && touch && Math.abs(touch.px - s.x) > 22) dir = Math.sign(touch.px - s.x);
        s.vx = dir * RUN; if (dir) { s.face = dir; s.walk += dt * 18; } else s.walk = 0;
        s.x = clamp(s.x + s.vx * dt, PW / 2, W - PW / 2);
        s.coyote = s.ground ? 0.09 : Math.max(0, s.coyote - dt); s.buffer = Math.max(0, s.buffer - dt);
        if (s.buffer > 0 && s.coyote > 0) { s.vy = -JUMP; s.ground = false; s.coyote = s.buffer = 0; api.sfx('jump'); }
        const oy = s.y; s.vy = Math.min(900, s.vy + GRAV * dt); s.y += s.vy * dt; s.ground = false;
        if (s.vy >= 0) {
          if (s.y >= FLOOR) { s.y = FLOOR; s.vy = 0; s.ground = true; }
          else for (const [px, py, pw] of L.p) if (oy <= py + 0.5 && s.y >= py && s.x + PW / 2 - 5 > px && s.x - PW / 2 + 5 < px + pw) { s.y = py; s.vy = 0; s.ground = true; break; }
        }
        if (s.mag) { s.power = Math.max(0, s.power - dt / 3); if (s.power <= 0) { s.mag = false; api.sfx('miss'); } } else s.power = Math.min(1, s.power + dt / 4);
        for (const b of s.bolts) {
          if (b.got) continue;
          const dx = s.x - b.x, dy = s.y - PH / 2 - b.y, d = hypot(dx, dy);
          if (s.mag && d < REACH && d > 1) { const v = 330 * dt; b.x += (dx / d) * v; b.y += (dy / d) * v; }
          if (hypot(s.x - b.x, s.y - PH / 2 - b.y) < 27) { b.got = true; api.sfx('coin'); }
        }
        if (s.inv <= 0) {
          for (const [x, y, w] of L.s) if (s.x + PW / 2 - 6 > x && s.x - PW / 2 + 6 < x + w && s.y > y - 11 && s.y - PH < y) { hurt(); return; }
          for (const w of L.w) { const [x, y] = sawAt(w, s.t); const nx = clamp(x, s.x - PW / 2 + 4, s.x + PW / 2 - 4), ny = clamp(y, s.y - PH - 6, s.y - 3); if (hypot(x - nx, y - ny) < w[4]) { hurt(); return; } }
        }
        if (s.bolts.every((b) => b.got) && Math.abs(s.x - L.door[0]) < 18 && Math.abs(s.y - L.door[1]) < 30 && s.ground) { s.done = true; api.win(s.lives, `All ${s.bolts.length} bolts, ${Math.ceil(s.t)} seconds.`); }
      },
      draw(g) {
        shop(g);
        for (const [x, y, w] of L.p) plank(g, x, y, w);
        for (const [x, y, w] of L.s) spikes(g, x, y, w);
        door(g, L.door[0], L.door[1], s.bolts.every((b) => b.got));
        for (const w of L.w) { seg(g, w[0], w[1], w[2], w[3], 'rgba(29,26,22,.18)', 4); const [x, y] = sawAt(w, s.t); saw(g, x, y, w[4], s.t * 7); }
        if (s.mag) { g.setLineDash([6, 9]); g.lineDashOffset = s.t * 60; dot(g, s.x, s.y - PH / 2, REACH, null, 3, C.blue); g.setLineDash([]); }
        for (const b of s.bolts) if (!b.got) bolt(g, b.x, b.y, Math.sin(s.t * 3 + b.x) * 0.25);
        if (!(s.inv > 0 && Math.floor(s.inv * 10) % 2 === 0)) robot(g, s.x, s.y, s.face, s.mag, s.walk);
        // battery
        box(g, 12, 614, 132, 18, 5, C.cream, 2.5); if (s.power > 0.02) box(g, 16, 618, 124 * s.power, 10, 3, s.power < 0.25 ? C.red : C.blue, 0); text(g, 'MAGNET', 152, 624, 12, C.cream, 'left');
        if (s.bolts.every((b) => b.got)) tag(g, 'GO TO THE DOOR', W / 2, 30, C.yellow, C.ink, 13);
      },
      hud() { const got = s.bolts.filter((b) => b.got).length; return { lives: s.lives, items: [['Bolts', `${got} / ${s.bolts.length}`], ['Magnet', s.mag ? 'ON' : `${Math.round(s.power * 100)}%`]], progress: got / s.bolts.length }; }
    };
  }

  return addGame({
    id: 'magnet', name: 'Magnet Mayhem', kind: 'Platformer', color: C.blue,
    blurb: 'A little robot, a messy workshop and a lot of loose bolts.',
    how: 'Collect every bolt to open the door, then walk in. Platforms can be jumped through from below. The magnet pulls bolts to you but runs on a battery.',
    keys: '← → to walk · Space or ↑ to jump · M for the magnet', touch: 'Use the buttons below · hold jump to go higher',
    pad: [['left', 'Left', 'left'], ['right', 'Right', 'right'], ['b', 'Magnet', 'magnet'], ['a', 'Jump', 'up']],
    levels: LEVELS, goal: (L) => `${L.b.length} bolts${L.w.length ? ` · ${L.w.length} saw${L.w.length > 1 ? 's' : ''}` : ''}`, make, sawAt, REACH, FLOOR,
    cover(g) { shop(g); g.save(); g.translate(240, 330); g.scale(2.2, 2.2); plank(g, -105, 30, 100); bolt(g, -55, -4, 0.3); bolt(g, 70, -68, 0.8); g.setLineDash([6, 9]); dot(g, 24, 10, 62, null, 2.5, C.blue); g.setLineDash([]); robot(g, 20, 36, 1, true, 1); saw(g, -64, -66, 18, 0.4); g.restore(); }
  });
})();

/* ==========================================================================
   5. Tumbang Preso: throw your tsinelas and knock down every can.
   Drag back like a slingshot, or set the aim with the buttons.
   Cans that lose their support fall, so aim low to bring down a stack.
   ========================================================================== */
const PRESO = (() => {
  const GROUND = 566, HX = 62, HY = 468, G = 900, CW = 28, CH = 40, VMIN = 260, VMAX = 900;
  /* cans [x, y of the bottom] · stands [x, y, w, h] (solid) · guard [x1, x2, seconds per trip, height] · wind (px/s²) */
  const S = (x, y, w) => [x, y, w, GROUND - y];
  const LEVELS = [
    { throws: 4, cans: [[330, GROUND]], stands: [], guard: null, wind: 0 },
    { throws: 4, cans: [[290, GROUND], [390, GROUND]], stands: [], guard: null, wind: 0 },
    { throws: 4, cans: [[305, GROUND], [335, GROUND], [320, GROUND - CH]], stands: [], guard: null, wind: 0 },
    { throws: 4, cans: [[270, GROUND], [385, 470], [385, 430]], stands: [S(350, 470, 70)], guard: null, wind: 0 },
    { throws: 4, cans: [[385, GROUND], [415, GROUND], [400, GROUND - CH]], stands: [S(250, 480, 26)], guard: null, wind: 0 },
    { throws: 4, cans: [[320, GROUND], [420, 440], [420, 400]], stands: [S(385, 440, 70)], guard: [200, 262, 3.4, 92], wind: 0 },
    { throws: 4, cans: [[250, 460], [400, 380], [400, 340], [345, GROUND]], stands: [S(222, 460, 56), S(372, 380, 56)], guard: null, wind: -110 },
    { throws: 5, cans: [[285, GROUND], [315, GROUND], [345, GROUND], [300, GROUND - CH], [330, GROUND - CH], [315, GROUND - CH * 2], [430, 420]], stands: [S(405, 420, 50)], guard: [180, 232, 2.8, 100], wind: 0 },
    { throws: 5, cans: [[240, GROUND], [380, GROUND], [410, GROUND], [395, GROUND - CH], [300, 330]], stands: [[272, 330, 56, 18], S(335, 505, 18)], guard: [165, 215, 3, 110], wind: 80 },
    { throws: 5, cans: [[290, 450], [290, 410], [420, 360], [420, 320], [345, GROUND], [375, GROUND], [360, GROUND - CH]], stands: [S(262, 450, 56), S(392, 360, 56)], guard: [165, 225, 2.4, 118], wind: -90 }
  ];

  const overlap = (a, b, slack = 0) => Math.abs(a.x - b.x) < (CW - slack) && Math.abs(a.y - b.y) < (CH - slack);
  function newWorld(L) { return { t: 0, cans: L.cans.map(([x, y]) => ({ x, y, vx: 0, vy: 0, a: 0, spin: 0, down: false, moving: false, rest: false })), slipper: null }; }
  const guardAt = (L, t) => { if (!L.guard) return null; const [a, b, period, h] = L.guard; return { x: lerp(a, b, (1 - Math.cos((t / period) * Math.PI * 2)) / 2), w: 34, h }; };
  const velocity = (angle, power) => { const v = lerp(VMIN, VMAX, power); return [Math.cos(angle) * v, -Math.sin(angle) * v]; };
  const launch = (angle, power) => { const [vx, vy] = velocity(angle, power); return { x: HX, y: HY, vx, vy, a: 0, t: 0, alive: true }; };

  const over = (c, x, sw) => c.x > x - 6 && c.x < x + sw + 6;
  /* can bottoms are at y; stands are solid boxes; cans stand on ground, stands and each other */
  function supported(w, L, c) {
    if (c.y >= GROUND - 0.5) return true;
    for (const [x, y, sw] of L.stands) if (Math.abs(c.y - y) < 1.5 && over(c, x, sw)) return true;
    return w.cans.some((o) => o !== c && !o.moving && !o.down && Math.abs(c.y - (o.y - CH)) < 1.5 && Math.abs(c.x - o.x) < CW - 5);
  }
  function knock(c, vx, vy, sfx) { if (!c.moving) { c.moving = true; c.air = 0; sfx && sfx('can'); } c.down = true; c.rest = false; c.vx = vx; c.vy = vy; c.spin = vx / 45 + (vx >= 0 ? 2 : -2); }

  function stepWorld(w, L, dt, sfx) {
    w.t += dt;
    const p = w.slipper;
    if (p && p.alive) {
      p.t += dt; const ox = p.x, oy = p.y;
      p.vy += G * dt; p.vx += L.wind * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += dt * (p.vx / 22);
      for (const [x, y, sw, sh] of L.stands) if (p.x + 10 > x && p.x - 10 < x + sw && p.y + 8 > y && p.y - 8 < y + sh) {
        if (oy + 8 <= y) { p.y = y - 8; p.vy = -Math.abs(p.vy) * 0.35; p.vx *= 0.75; } else if (oy - 8 >= y + sh) { p.y = y + sh + 8; p.vy = Math.abs(p.vy) * 0.35; } else { p.x = ox < x ? x - 10 : x + sw + 10; p.vx = -p.vx * 0.35; }
        sfx && p.t > 0.05 && Math.abs(p.vx) + Math.abs(p.vy) > 160 && sfx('tick');
      }
      const gd = guardAt(L, w.t);
      if (gd && p.x + 10 > gd.x - gd.w / 2 && p.x - 10 < gd.x + gd.w / 2 && p.y + 8 > GROUND - gd.h) { p.x = ox < gd.x ? gd.x - gd.w / 2 - 10 : gd.x + gd.w / 2 + 10; p.vx = -p.vx * 0.3; p.vy *= 0.5; sfx && sfx('hit'); }
      for (const c of w.cans) {
        if (Math.abs(p.x - c.x) < CW / 2 + 12 && p.y > c.y - CH - 9 && p.y < c.y + 9) {
          const sp = hypot(p.vx, p.vy);
          if (sp > 90) { knock(c, p.vx * 0.72 + 25, Math.min(p.vy * 0.4, 0) - 150, sfx); p.vx *= 0.55; p.vy *= 0.55; }
        }
      }
      if (p.y > GROUND - 8) { p.y = GROUND - 8; if (Math.abs(p.vy) > 120) { p.vy = -p.vy * 0.32; p.vx *= 0.65; } else { p.vy = 0; p.vx *= Math.pow(0.02, dt); } }
      if (p.x > W + 40 || p.x < -40 || p.t > 5 || (p.y >= GROUND - 9 && Math.abs(p.vx) < 25)) p.alive = false;
    }
    for (const c of w.cans) {
      if (!c.moving) { if (!c.rest && !supported(w, L, c)) knock(c, 0, 0, sfx); continue; }
      // nothing keeps rolling for ever
      c.air = (c.air || 0) + dt; if (c.air > 6) { c.moving = false; c.rest = true; continue; }
      const ox = c.x, oy = c.y;
      c.vy += G * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.spin * dt;
      for (const o of w.cans) if (o !== c && !o.moving && !o.down && overlap(c, o, 3) && hypot(c.vx, c.vy) > 60) { knock(o, c.vx * 0.75, Math.min(c.vy * 0.3, 0) - 90, sfx); c.vx *= 0.6; c.vy *= 0.6; }
      for (const [x, y, sw, sh] of L.stands) if (c.x + CW / 2 > x && c.x - CW / 2 < x + sw && c.y > y && c.y - CH < y + sh) {
        const side = c.x < x + sw / 2 ? -1 : 1;
        if (oy <= y + 1 && over(c, x, sw)) { c.y = y; c.vy = -c.vy * 0.25; c.vx *= 0.82; }
        else if (oy <= y + 1) { c.x = side < 0 ? x - CW / 2 : x + sw + CW / 2; c.vx = side * Math.max(35, Math.abs(c.vx)); } // only the rim caught it: it tips off
        else { c.x = ox < x + sw / 2 ? x - CW / 2 : x + sw + CW / 2; c.vx = -c.vx * 0.4; }
      }
      if (c.y > GROUND) { c.y = GROUND; c.vy = -c.vy * 0.25; c.vx *= 0.82; }
      if (c.x > W + 40) { c.moving = false; c.rest = true; }
      const grounded = c.y >= GROUND - 1 || L.stands.some(([x, y, sw]) => Math.abs(c.y - y) < 1.5 && over(c, x, sw));
      if (grounded && Math.abs(c.vy) < 40) { c.vy = 0; c.vx *= Math.pow(0.04, dt); c.spin *= Math.pow(0.01, dt); if (Math.abs(c.vx) < 14) { c.moving = false; c.rest = true; c.a = Math.PI / 2 * (c.a < 0 ? -1 : 1); } }
    }
    // cans that were leaning on a fallen one start to fall too
    for (const c of w.cans) if (!c.moving && !c.down && !supported(w, L, c)) knock(c, 0, 0, sfx);
  }
  const busy = (w) => (w.slipper && w.slipper.alive) || w.cans.some((c) => c.moving);
  const standing = (w) => w.cans.filter((c) => !c.down).length;

  function can(g, c) {
    g.save(); g.translate(c.x, c.y - (c.rest && c.down ? CW / 2 : CH / 2)); g.rotate(c.a);
    box(g, -CW / 2, -CH / 2, CW, CH, 5, C.stone); box(g, -CW / 2, -CH / 2 + 9, CW, CH - 18, 0, C.red); dot(g, 0, 0, 6, C.cream, 2); seg(g, -CW / 2 + 3, -CH / 2 + 4, CW / 2 - 3, -CH / 2 + 4, C.gray, 2.5);
    g.restore();
  }
  function tsinelas(g, x, y, a, s = 1) { g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); oval(g, 0, 3, 19, 9, C.ink, 0); oval(g, 0, 0, 19, 9, C.blue); oval(g, 0, -1, 14, 5, C.sky, 0); g.beginPath(); g.moveTo(-5, -8); g.quadraticCurveTo(4, -2, 6, 0); g.quadraticCurveTo(4, 3, -5, 7); path(g, null, 3.5, C.yellow); g.restore(); }
  function kid(g, x, y, shirt, arm, face = 1) {
    g.save(); g.translate(x, y); g.scale(face, 1);
    seg(g, -7, -34, -10, -2, C.ink, 8); seg(g, 7, -34, 11, -2, C.ink, 8); box(g, -17, -5, 14, 6, 3, C.red, 2); box(g, 6, -5, 15, 6, 3, C.red, 2);
    box(g, -15, -66, 30, 36, 9, shirt); box(g, -15, -40, 30, 12, 4, C.night, 2.5);
    const ax = Math.cos(arm) * 30, ay = Math.sin(arm) * 30; seg(g, 6, -56, 6 + ax, -56 + ay, C.ink, 10); seg(g, 6, -56, 6 + ax, -56 + ay, '#c98b62', 5);
    dot(g, 0, -80, 15, '#c98b62'); g.beginPath(); g.arc(0, -83, 15.5, Math.PI * 0.95, Math.PI * 2.05); g.closePath(); path(g, C.ink); dot(g, 6, -79, 2.2, C.ink, 0); seg(g, 3, -72, 10, -73, C.ink, 2);
    g.restore();
  }
  function street(g) {
    bg(g, '#f6c56b'); dot(g, 380, 118, 52, C.cream, 0);
    // houses
    const house = (x, w, h, wall, roof) => { box(g, x, GROUND - h, w, h, 0, wall); poly(g, [[x - 10, GROUND - h], [x + w / 2, GROUND - h - 46], [x + w + 10, GROUND - h]], roof); box(g, x + 14, GROUND - h + 22, 30, 28, 2, C.night, 2.5); box(g, x + w - 44, GROUND - 54, 28, 54, 2, C.brown, 2.5); };
    g.globalAlpha = 0.5; house(-18, 128, 150, C.teal, C.deep); house(150, 110, 118, C.cream, C.blue); house(296, 130, 170, C.pink, C.brown); g.globalAlpha = 1;
    g.fillStyle = C.stone; g.fillRect(0, GROUND, W, H - GROUND); seg(g, 0, GROUND, W, GROUND, C.ink, 4);
    g.globalAlpha = 0.3; for (let x = 20; x < W; x += 76) seg(g, x, GROUND + 22 + (x % 3) * 12, x + 26, GROUND + 24 + (x % 3) * 12); g.globalAlpha = 1;
  }

  function make(L, api) {
    const w = newWorld(L);
    const s = { world: w, angle: 0.62, power: 0.55, throws: L.throws, aiming: null, done: false, settle: 0 };
    const sfx = (n) => api.sfx(n);
    const throwIt = () => { if (s.done || w.slipper || s.throws <= 0) return; s.throws--; w.slipper = launch(s.angle, s.power); s.settle = 0; api.sfx('jump'); };
    const aimFrom = (x, y) => { const dx = s.aiming.x - x, dy = y - s.aiming.y, d = hypot(dx, dy); if (d < 14) return false; s.angle = clamp(Math.atan2(dy, dx), -0.2, 1.4); s.power = clamp((d - 14) / 150, 0, 1); return true; };
    return {
      state: s, throwIt,
      press(k) { if (k === 'a') throwIt(); },
      point(type, x, y) {
        if (w.slipper || s.done || type === 'cancel') { s.aiming = null; return; }
        if (type === 'down') s.aiming = { x, y, ok: false };
        else if (s.aiming && type === 'move') s.aiming.ok = aimFrom(x, y) || s.aiming.ok;
        else if (s.aiming && type === 'up') { if (aimFrom(x, y)) throwIt(); s.aiming = null; }
      },
      update(dt) {
        if (s.done) return;
        if (!w.slipper) {
          const turn = (api.held.has('up') ? 1 : 0) - (api.held.has('down') ? 1 : 0), push = (api.held.has('right') ? 1 : 0) - (api.held.has('left') ? 1 : 0);
          s.angle = clamp(s.angle + turn * 0.7 * dt, -0.2, 1.4); s.power = clamp(s.power + push * 0.45 * dt, 0, 1);
        }
        stepWorld(w, L, dt, sfx);
        if (w.slipper && !busy(w)) {
          s.settle += dt;
          if (s.settle > 0.45) {
            w.slipper = null;
            if (!standing(w)) { s.done = true; api.win(s.throws >= 2 ? 3 : s.throws === 1 ? 2 : 1, `All cans down with ${s.throws} ${s.throws === 1 ? 'throw' : 'throws'} to spare.`); }
            else if (s.throws <= 0) { s.done = true; api.lose(`${standing(w)} ${standing(w) === 1 ? 'can is' : 'cans are'} still standing.`); }
          }
        } else s.settle = 0;
        // the last can may fall after the slipper is already gone
        if (!s.done && !w.slipper && !standing(w)) { s.done = true; api.win(s.throws >= 2 ? 3 : s.throws === 1 ? 2 : 1, 'All cans down.'); }
      },
      draw(g) {
        street(g);
        for (const [x, y, sw, sh] of L.stands) { box(g, x, y, sw, sh, 3, C.wood); for (let yy = y + 20; yy < y + sh - 6; yy += 22) seg(g, x + 4, yy, x + sw - 4, yy, C.brown, 2.5); box(g, x - 4, y, sw + 8, 8, 3, C.brown, 2.5); }
        const gd = guardAt(L, w.t);
        if (gd) { kid(g, gd.x, GROUND, C.red, 2.4, -1); box(g, gd.x - gd.w / 2, GROUND - gd.h, gd.w, 10, 4, C.ink, 0); text(g, 'TAYA', gd.x, GROUND - gd.h - 12, 13, C.ink); }
        for (const c of w.cans) can(g, c);
        // chalk line you throw from
        seg(g, 112, GROUND + 2, 100, H, C.cream, 5);
        const flying = !!w.slipper;
        kid(g, HX - 28, GROUND, C.teal, flying ? 0.7 : -s.angle - 0.2 + (1 - s.power) * 0.4, 1);
        if (!flying && s.throws > 0) {
          const [vx, vy] = velocity(s.angle, s.power);
          // only the first part of the flight is shown
          for (let i = 1; i <= 9; i++) { const t = i * 0.036; dot(g, HX + vx * t + 0.5 * L.wind * t * t, HY + vy * t + 0.5 * G * t * t, 5 - i * 0.3, C.cream, 2); }
          tsinelas(g, HX, HY, -s.angle);
          box(g, 12, 596, 150, 18, 5, C.cream, 2.5); box(g, 16, 600, Math.max(6, 142 * s.power), 10, 3, C.red, 0); text(g, 'POWER', 12, 628, 12, C.ink, 'left');
        } else if (w.slipper) tsinelas(g, w.slipper.x, w.slipper.y, w.slipper.a);
        for (let i = 0; i < s.throws; i++) tsinelas(g, W - 34 - i * 34, 612, -1.2, 0.75);
        if (L.wind) { const d = Math.sign(L.wind); tag(g, `WIND ${d > 0 ? '→' : '←'} ${Math.round(Math.abs(L.wind) / 10)}`, W / 2, 34, C.cream, C.blue, 14); }
        if (!flying && s.throws === L.throws) tag(g, 'DRAG BACK, THEN LET GO', W / 2, 250, C.cream, C.ink, 13);
      },
      hud() { return { items: [['Cans standing', `${standing(w)} / ${L.cans.length}`], ['Tsinelas', `${s.throws}`]], progress: 1 - standing(w) / L.cans.length }; }
    };
  }

  return addGame({
    id: 'preso', name: 'Tumbang Preso', kind: 'Aim and throw', color: C.deep,
    blurb: 'Knock the cans over with your tsinelas. Watch the taya.',
    how: 'Knock down every can before you run out of tsinelas. A can falls if whatever holds it up is knocked away. Spare throws earn more stars.',
    keys: 'Drag back with the mouse · or ↑ ↓ angle, ← → power, Space to throw', touch: 'Drag back anywhere and let go',
    pad: [['down', 'Lower', 'down'], ['up', 'Higher', 'up'], ['left', 'Softer', 'minus'], ['right', 'Harder', 'plus'], ['a', 'Throw', 'dot']],
    levels: LEVELS, goal: (L) => `${L.cans.length} ${L.cans.length > 1 ? 'cans' : 'can'} · ${L.throws} throws${L.guard ? ' · taya' : ''}${L.wind ? ' · wind' : ''}`, make,
    sim: { newWorld, stepWorld, launch, busy, standing, supported },
    cover(g) { street(g); g.save(); g.translate(240, 430); g.scale(2, 2); g.translate(-240, -GROUND + 60); kid(g, 150, GROUND, C.teal, -0.3); [[300, GROUND], [332, GROUND]].forEach(([x, y]) => can(g, { x, y, a: 0 })); can(g, { x: 322, y: GROUND - 58, a: 0.5 }); tsinelas(g, 258, 478, -0.5, 1.2); g.restore(); }
  });
})();

/* ==========================================================================
   6. Patintero: slip past the taya, each one tied to a chalk line.
   A taya sees where you were a moment ago and needs time to change direction,
   so a fake step one way and a dash the other will beat it.
   ========================================================================== */
const PATINTERO = (() => {
  const L0 = 40, R0 = 440, TOP = 90, BOT = 600, GOAL = 142, HOME = 548, PR = 13, TAG = 27, RUN = 192, WATCH = 100;
  const LINES = { 2: [420, 270], 3: [452, 345, 238], 4: [482, 384, 286, 188], 5: [506, 424, 342, 260, 178] };
  const LEVELS = [
    // lines, taya speed, reaction (s), acceleration, centre taya, trips, time limit (s)
    [2, 82, 0.33, 440, false, 1, 40], [2, 102, 0.29, 520, false, 1, 40], [3, 100, 0.28, 540, false, 1, 45], [3, 108, 0.26, 580, false, 2, 70], [4, 112, 0.25, 620, false, 1, 50],
    [3, 108, 0.25, 640, true, 1, 50], [4, 122, 0.22, 700, false, 2, 80], [4, 116, 0.24, 680, true, 1, 60], [5, 132, 0.2, 780, false, 2, 85], [4, 126, 0.22, 740, true, 2, 90]
  ].map(([lines, speed, react, acc, centre, trips, time]) => ({ lines, speed, react, acc, centre, trips, time }));

  function court(g) {
    bg(g, '#c9975c');
    g.fillStyle = '#bd8a50'; for (let i = 0; i < 70; i++) { const x = (i * 137) % W, y = (i * 211) % H; g.fillRect(x, y, 5, 3); }
    g.fillStyle = '#b37f48'; g.fillRect(L0, TOP, R0 - L0, GOAL - TOP); g.fillRect(L0, HOME, R0 - L0, BOT - HOME);
    g.lineCap = 'round';
    for (const [x1, y1, x2, y2] of [[L0, TOP, R0, TOP], [L0, BOT, R0, BOT], [L0, TOP, L0, BOT], [R0, TOP, R0, BOT]]) seg(g, x1, y1, x2, y2, C.cream, 6);
    g.setLineDash([4, 12]); seg(g, L0, GOAL, R0, GOAL, C.cream, 3); seg(g, L0, HOME, R0, HOME, C.cream, 3); g.setLineDash([]);
  }
  /* a child seen from above; reach shows how far the arms can tag */
  function runner(g, x, y, shirt, face, reach, step = 0, vertical = false) {
    g.save(); g.translate(x, y);
    oval(g, 2, 8, 16, 8, 'rgba(29,26,22,.22)', 0);
    g.save();
    if (vertical) g.rotate(Math.PI / 2);
    if (reach) { seg(g, -reach + 4, 0, reach - 4, 0, C.ink, 9); seg(g, -reach + 4, 0, reach - 4, 0, '#c98b62', 4); }
    g.restore();
    g.rotate(face);
    const sw = Math.sin(step) * 7;
    oval(g, -8, sw, 5, 7, C.night, 2); oval(g, 8, -sw, 5, 7, C.night, 2);
    oval(g, 0, 0, 16, 11, shirt, 3);
    dot(g, 0, -1, 9.5, C.ink, 2); dot(g, 0, -7, 4, '#c98b62', 0);
    g.restore();
  }

  function make(L, api, level) {
    const r = rng(600 + level), ys = LINES[L.lines];
    const guards = ys.map((y, i) => ({ y, x: r.range(110, 370), v: 0, seen: W / 2, phase: i * 2.1 + r.range(0, 1.5), awake: false }));
    const s = { x: W / 2, y: 576, vx: 0, vy: 0, face: 0, step: 0, leg: 0, lives: 3, inv: 0, time: L.time, t: 0, done: false, guards, mid: L.centre ? { y: (ys[0] + ys[ys.length - 1]) / 2, v: 0, seen: 330, awake: false } : null, note: null, noteT: 0 };
    let stick = null;
    const say = (str) => { s.note = str; s.noteT = 1.4; };
    const restart = () => { s.x = W / 2; s.y = s.leg ? 116 : 576; s.vx = s.vy = 0; s.inv = 1; };
    const caught = () => { s.lives--; api.sfx('crash'); if (s.lives <= 0) { s.done = true; api.lose('The taya tagged you three times.'); return; } say('TAYA!'); restart(); };
    /* move a taya toward its target with limited speed and limited acceleration */
    const drive = (o, pos, target, speed, dt) => { const want = clamp((target - pos) * 9, -speed, speed); o.v += clamp(want - o.v, -L.acc * dt, L.acc * dt); return pos + o.v * dt; };
    return {
      state: s,
      press() {},
      point(type, x, y) {
        if (type === 'down') stick = { x, y, dx: 0, dy: 0 };
        else if (type === 'move' && stick) {
          let dx = x - stick.x, dy = y - stick.y; const d = hypot(dx, dy);
          // the stick follows the finger, so turning back is instant
          if (d > 46) { stick.x = x - (dx / d) * 46; stick.y = y - (dy / d) * 46; dx = x - stick.x; dy = y - stick.y; }
          stick.dx = dx; stick.dy = dy;
        } else if (type === 'up' || type === 'cancel') stick = null;
      },
      update(dt) {
        if (s.done) return;
        s.t += dt; s.time -= dt; s.inv = Math.max(0, s.inv - dt); s.noteT = Math.max(0, s.noteT - dt);
        if (s.time <= 0) { s.time = 0; s.done = true; api.lose('Time ran out.'); return; }
        let dx = (api.held.has('right') ? 1 : 0) - (api.held.has('left') ? 1 : 0), dy = (api.held.has('down') ? 1 : 0) - (api.held.has('up') ? 1 : 0);
        if (!dx && !dy && stick) { const d = hypot(stick.dx, stick.dy); if (d > 10) { dx = stick.dx / d; dy = stick.dy / d; } }
        const m = hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
        s.vx += clamp(dx * RUN - s.vx, -2200 * dt, 2200 * dt); s.vy += clamp(dy * RUN - s.vy, -2200 * dt, 2200 * dt);
        s.x = clamp(s.x + s.vx * dt, L0 + PR, R0 - PR); s.y = clamp(s.y + s.vy * dt, TOP + PR, BOT - PR);
        if (m > 0.1) { s.face = Math.atan2(dx, -dy); s.step += dt * 16; }
        for (const q of s.guards) {
          q.awake = Math.abs(s.y - q.y) < WATCH;
          q.seen += (s.x - q.seen) * (1 - Math.exp(-dt / L.react));
          const patrol = W / 2 + Math.sin(s.t * (L.speed / 150) + q.phase) * 160;
          q.x = clamp(drive(q, q.x, q.awake ? q.seen : patrol, q.awake ? L.speed : L.speed * 0.6, dt), L0 + 22, R0 - 22);
        }
        const mid = s.mid;
        if (mid) {
          const hi = ys[ys.length - 1], lo = ys[0];
          mid.awake = Math.abs(s.x - W / 2) < 90 && s.y > hi - 40 && s.y < lo + 40;
          mid.seen += (s.y - mid.seen) * (1 - Math.exp(-dt / (L.react * 1.7)));
          const patrol = (hi + lo) / 2 + Math.sin(s.t * 0.7 + 1) * (lo - hi) * 0.45;
          mid.y = clamp(drive(mid, mid.y, mid.awake ? mid.seen : patrol, L.speed * 0.56, dt), hi, lo);
        }
        if (s.inv <= 0) {
          for (const q of s.guards) if (hypot(s.x - q.x, s.y - q.y) < TAG) { caught(); return; }
          if (mid && hypot(s.x - W / 2, s.y - mid.y) < TAG - 2) { caught(); return; }
        }
        if (!s.leg && s.y < GOAL) {
          api.sfx('power');
          if (L.trips === 2) { s.leg = 1; say('BALIK! RUN HOME'); } else { s.done = true; api.win(s.lives, `Across with ${Math.ceil(s.time)} seconds left.`); }
        } else if (s.leg === 1 && s.y > HOME) { s.done = true; api.win(s.lives, `There and back with ${Math.ceil(s.time)} seconds left.`); }
      },
      draw(g) {
        court(g);
        if (s.mid) seg(g, W / 2, ys[ys.length - 1], W / 2, ys[0], C.cream, 5);
        for (const q of s.guards) seg(g, L0, q.y, R0, q.y, C.cream, 5);
        // where to run next
        const gy = s.leg ? (HOME + BOT) / 2 : (TOP + GOAL) / 2;
        text(g, s.leg ? 'HOME' : 'FINISH', W / 2, gy + 1, 20, C.cream);
        text(g, s.leg ? 'turned back here' : 'start', W / 2, s.leg ? (TOP + GOAL) / 2 : (HOME + BOT) / 2, 13, C.cream, 'center', 'sans', 800);
        const ay = gy + (s.leg ? -1 : 1) * 0;
        for (const d of [-78, 78]) poly(g, s.leg ? [[W / 2 + d - 10, ay - 7], [W / 2 + d + 10, ay - 7], [W / 2 + d, ay + 9]] : [[W / 2 + d - 10, ay + 7], [W / 2 + d + 10, ay + 7], [W / 2 + d, ay - 9]], C.yellow, 2.5);
        if (stick) { g.globalAlpha = 0.5; dot(g, stick.x, stick.y, 46, null, 4, C.cream); dot(g, stick.x + stick.dx, stick.y + stick.dy, 17, C.cream); g.globalAlpha = 1; }
        for (const q of s.guards) runner(g, q.x, q.y, C.red, q.awake ? (s.y < q.y ? 0 : Math.PI) : Math.PI, TAG, q.x / 9);
        if (s.mid) runner(g, W / 2, s.mid.y, C.deep, s.x < W / 2 ? -Math.PI / 2 : Math.PI / 2, TAG - 2, s.mid.y / 9, true);
        if (!(s.inv > 0 && Math.floor(s.inv * 10) % 2 === 0)) { dot(g, s.x, s.y, PR + 7, null, 3, C.yellow); runner(g, s.x, s.y, C.teal, s.face, 0, s.step); }
        if (s.noteT > 0) tag(g, s.note, W / 2, 50, C.yellow);
        else if (s.time < 10) tag(g, `${Math.ceil(s.time)}`, W / 2, 50, C.red, C.cream, 20);
      },
      hud() { const total = L.trips, prog = s.leg + clamp(s.leg ? (s.y - GOAL) / (HOME - GOAL) : (HOME - s.y) / (HOME - GOAL), 0, 1); return { lives: s.lives, items: [['Time', `${Math.ceil(s.time)}`], ['Leg', total === 2 ? (s.leg ? 'Home' : 'Out') : 'One way']], progress: prog / total }; }
    };
  }

  return addGame({
    id: 'patintero', name: 'Patintero', kind: 'Dodging', color: C.brown,
    blurb: 'Get across the chalk lines without being tagged.',
    how: 'Reach the far side before time runs out. Each taya can only move along its own line and reacts a moment late, so fake one way and run the other. On longer levels you must also run back home.',
    keys: 'Arrow keys or W A S D to run', touch: 'Drag on the court like a joystick, or use the arrows',
    pad: [['left', 'Left', 'left'], ['up', 'Up', 'up'], ['down', 'Down', 'down'], ['right', 'Right', 'right']],
    levels: LEVELS, goal: (L) => `${L.lines + (L.centre ? 1 : 0)} taya · ${L.trips === 2 ? 'there and back' : 'one way'} · ${L.time}s`, make, LINES, TAG,
    cover(g) { court(g); g.save(); g.translate(240, 320); g.scale(1.9, 1.9); seg(g, -130, -44, 130, -44, C.cream, 4); seg(g, -130, 46, 130, 46, C.cream, 4); runner(g, -42, -44, C.red, Math.PI, TAG, 1); runner(g, 46, 46, C.red, 0, TAG, 3); dot(g, 32, -8, 20, null, 2.5, C.yellow); runner(g, 32, -8, C.teal, 0.5, 0, 2); g.restore(); }
  });
})();

/* ==========================================================================
   7. Sungka: gather more shells in your bahay than your opponent.
   Pits 0-6 are yours and 7 is your bahay. Pits 8-14 and bahay 15 are the
   opponent's. Shells travel 0 > 15 and skip the other player's bahay.
   ========================================================================== */
const SUNGKA = (() => {
  const HEAD = [7, 15], CAP = 400, NODES = 90000;
  const LEVELS = [
    // shells per pit, how the opponent thinks, search depth
    [3, 'random', 0], [4, 'eager', 0], [5, 'mixed', 0], [5, 'greedy', 0], [6, 'search', 2],
    [7, 'search', 3], [7, 'search', 4], [7, 'search', 5], [7, 'search', 7], [7, 'search', 9]
  ].map(([seeds, brain, depth], i) => ({ seeds, brain, depth, rival: ['Bunso', 'Pinsan', 'Ate', 'Kuya', 'Nanay', 'Tatay', 'Ninong', 'Lola', 'Lolo', 'Ang Kampeon'][i] }));

  const fresh = (n) => [...Array(16).keys()].map((i) => (i === 7 || i === 15 ? 0 : n));
  const own = (p) => (p ? [8, 9, 10, 11, 12, 13, 14] : [0, 1, 2, 3, 4, 5, 6]);
  const moves = (b, p) => own(p).filter((i) => b[i] > 0);

  /* play one whole turn from a pit; events (if given) records it for animation */
  function sow(board, p, pit, events) {
    const b = board.slice(), mine = HEAD[p], skip = HEAD[1 - p];
    let at = pit, hand = b[pit], dropped = 0, extra = false, captured = 0;
    b[pit] = 0; events && events.push({ type: 'pick', pit });
    while (hand > 0) {
      at = (at + 1) % 16; if (at === skip) at = (at + 1) % 16;
      b[at]++; hand--; dropped++; events && events.push({ type: 'drop', pit: at });
      if (hand > 0) continue;
      if (at === mine) extra = true;
      else if (b[at] > 1) { if (dropped < CAP) { hand = b[at]; b[at] = 0; events && events.push({ type: 'pick', pit: at }); } }
      else {
        const opp = 14 - at;
        if (own(p).includes(at) && b[opp] > 0) { captured = b[opp] + 1; b[mine] += captured; b[opp] = 0; b[at] = 0; events && events.push({ type: 'capture', pit: at, opp, head: mine, n: captured }); }
      }
    }
    return { board: b, extra, captured };
  }
  const total = (b) => b.reduce((a, v) => a + v, 0);
  function over(b) { const half = total(b) / 2; return b[7] > half || b[15] > half || (!moves(b, 0).length && !moves(b, 1).length); }
  /* whose turn comes after p has played (a side with no shells is skipped) */
  function nextTurn(b, p, extra) { let n = extra ? p : 1 - p; if (!moves(b, n).length) n = 1 - n; return n; }

  function score(b, p) { let v = (b[HEAD[p]] - b[HEAD[1 - p]]) * 10; for (const i of own(p)) v += b[i]; for (const i of own(1 - p)) v -= b[i]; return v; }
  /* alpha-beta from the point of view of player me */
  function search(b, turn, me, depth, alpha, beta, count) {
    if (over(b)) { const d = b[HEAD[me]] - b[HEAD[1 - me]]; return d > 0 ? 100000 + d : d < 0 ? -100000 + d : 0; }
    if (depth <= 0 || count.n++ > NODES) return score(b, me);
    const max = turn === me; let best = max ? -Infinity : Infinity;
    const kids = moves(b, turn).map((m) => sow(b, turn, m)).sort((x, y) => (y.extra - x.extra) || (y.captured - x.captured));
    for (const k of kids) {
      const v = search(k.board, nextTurn(k.board, turn, k.extra), me, depth - 1, alpha, beta, count);
      if (max) { if (v > best) best = v; if (best > alpha) alpha = best; } else { if (v < best) best = v; if (best < beta) beta = best; }
      if (alpha >= beta) break;
    }
    return best;
  }
  function choose(b, p, L, r) {
    const list = moves(b, p); if (list.length < 2) return list[0];
    if (L.brain === 'random') return r.pick(list);
    const res = list.map((m) => ({ m, ...sow(b, p, m) }));
    if (L.brain === 'eager') { const e = res.filter((x) => x.extra); return e.length && r() < 0.6 ? r.pick(e).m : r.pick(list); }
    if (L.brain === 'greedy' || L.brain === 'mixed') {
      if (L.brain === 'mixed' && r() < 0.4) return r.pick(list);
      let best = -Infinity, pick = list[0];
      for (const x of res) { const v = x.board[HEAD[p]] - b[HEAD[p]] + (x.extra ? 2.5 : 0) + r() * 0.5; if (v > best) { best = v; pick = x.m; } }
      return pick;
    }
    // deepen one level at a time and keep the last depth that finished within the budget
    let pick = list[0]; const count = { n: 0 };
    for (let d = 1; d <= L.depth; d++) {
      let best = -Infinity, found = pick;
      for (const x of res) { const v = search(x.board, nextTurn(x.board, p, x.extra), p, d - 1, best, Infinity, count) + r() * 0.01; if (v > best) { best = v; found = x.m; } }
      if (count.n > NODES) break;
      pick = found;
    }
    return pick;
  }

  const spot = (i) => (i === 7 ? [240, 76] : i === 15 ? [240, 566] : i < 7 ? [310, 492 - i * 57.3] : [170, 148 + (i - 8) * 57.3]);
  function shell(g, x, y, a) { g.save(); g.translate(x, y); g.rotate(a); oval(g, 0, 0, 7.5, 5.5, C.cream, 1.8); seg(g, -4.5, 0, 4.5, 0, C.brown, 1.4); g.restore(); }
  function heap(g, x, y, n, rx, ry, seed) {
    const shown = Math.min(n, 26);
    for (let i = 0; i < shown; i++) { const d = Math.sqrt((i + 0.4) / Math.max(7, shown)), a = i * 2.4 + seed; shell(g, x + Math.cos(a) * d * rx, y + Math.sin(a) * d * ry, a * 1.7); }
  }
  function table(g) {
    bg(g, C.teal);
    // a woven mat under the board
    g.fillStyle = '#26897a'; for (let y = 0; y < H; y += 24) for (let x = (y / 24) % 2 ? 24 : 0; x < W; x += 48) g.fillRect(x, y, 24, 24);
    box(g, 118, 22, 258, 608, 120, C.ink, 0); box(g, 111, 14, 258, 608, 120, C.wood);
    box(g, 123, 26, 234, 584, 108, null, 2.5, C.brown);
  }
  function hollow(g, i, hot) {
    const [x, y] = spot(i);
    if (i === 7 || i === 15) oval(g, x, y, 66, 38, C.brown, 3); else dot(g, x, y, 26, C.brown, 3);
    if (hot) { g.beginPath(); if (i === 7 || i === 15) g.ellipse(x, y, 71, 43, 0, 0, Math.PI * 2); else g.arc(x, y, 31, 0, Math.PI * 2); path(g, null, 4, C.yellow); }
  }

  function make(L, api, level) {
    const r = rng(((700 + level) * 7919 + (api.seed || 0)) >>> 0);
    const s = { board: fresh(L.seeds), show: fresh(L.seeds), turn: 0, anim: null, cursor: 0, wait: 0, done: false, ending: 0, note: 'YOUR TURN', noteT: 2.2, hot: -1, hand: 0, fast: false };
    const all = L.seeds * 14, say = (str, t = 1.3) => { s.note = str; s.noteT = t; };
    const play = (pit) => {
      const events = [], res = sow(s.board, s.turn, pit, events);
      s.show = s.board.slice(); s.anim = { events, i: 0, t: 0, res }; s.hand = 0; s.fast = false;
    };
    const pickable = (i) => i >= 0 && i < 7 && s.board[i] > 0;
    const fix = () => { if (!pickable(s.cursor)) { const list = moves(s.board, 0); if (list.length) s.cursor = list.reduce((a, m) => (Math.abs(m - s.cursor) < Math.abs(a - s.cursor) ? m : a), list[0]); } };
    const mine = () => !s.done && !s.anim && !s.ending && s.turn === 0;
    const finish = () => {
      const a = s.board[7], b = s.board[15], d = a - b; s.done = true;
      if (d > 0) api.win(d >= all * 0.2 ? 3 : d >= all * 0.08 ? 2 : 1, `${a} shells to ${b}.`);
      else api.lose(d === 0 ? `A tie at ${a} each. You need more than ${L.rival}.` : `${L.rival} wins ${b} to ${a}.`);
    };
    const settle = () => {
      const { res } = s.anim, was = s.turn; s.anim = null; s.board = res.board; s.show = res.board.slice(); s.hot = -1; s.hand = 0;
      if (over(s.board)) { s.ending = 1.2; say('GAME OVER', 2); return; }
      s.turn = nextTurn(s.board, was, res.extra); s.wait = 0.65;
      if (res.extra && s.turn === was) say(was ? `${L.rival.toUpperCase()} GOES AGAIN` : 'BAHAY! GO AGAIN');
      else if (s.turn === was) say(was ? 'YOU HAVE NO SHELLS: PASS' : `${L.rival.toUpperCase()} MUST PASS`, 1.8);
      else if (!res.captured) say(s.turn ? `${L.rival.toUpperCase()}'S TURN` : 'YOUR TURN');
      fix();
    };
    const apply = (e) => {
      if (e.type === 'pick') { s.hand = s.show[e.pit]; s.show[e.pit] = 0; s.hot = e.pit; }
      else if (e.type === 'drop') { s.show[e.pit]++; s.hand--; s.hot = e.pit; api.sfx('tick'); }
      else { s.show[e.head] += e.n; s.show[e.pit] = 0; s.show[e.opp] = 0; s.hot = e.head; say(`CAPTURE! +${e.n}`, 1.6); api.sfx('power'); }
    };
    return {
      state: s,
      press(k) {
        if (s.anim) { if (k === 'a') s.fast = true; return; }
        if (!mine()) return;
        if (k === 'a') { fix(); if (pickable(s.cursor)) play(s.cursor); return; }
        const d = k === 'up' || k === 'right' ? 1 : k === 'down' || k === 'left' ? -1 : 0; if (!d) return;
        for (let n = 1; n <= 7; n++) { const i = (s.cursor + d * n + 14) % 7; if (pickable(i)) { s.cursor = i; api.sfx('tick'); break; } }
      },
      point(type, x, y) {
        if (type !== 'down') return;
        if (s.anim) { s.fast = true; return; }
        if (!mine()) return;
        for (let i = 0; i < 7; i++) { const [px, py] = spot(i); if (hypot(x - px - 12, y - py) < 40 && Math.abs(y - py) < 29 && pickable(i)) { s.cursor = i; play(i); return; } }
      },
      update(dt) {
        if (s.done) return;
        s.noteT = Math.max(0, s.noteT - dt);
        if (s.anim) {
          const a = s.anim; a.t += dt * (s.fast ? 4 : 1);
          const step = a.i > 24 ? 0.08 : 0.17;
          while (a.t >= step && a.i < a.events.length) { a.t -= step; apply(a.events[a.i++]); }
          if (a.i >= a.events.length && a.t >= step) settle();
          return;
        }
        if (s.ending) { s.ending -= dt; if (s.ending <= 0) finish(); return; }
        if (s.turn === 1) { s.wait -= dt; if (s.wait <= 0) play(choose(s.board, 1, L, r)); }
      },
      draw(g) {
        table(g); const b = s.anim ? s.show : s.board;
        for (let i = 0; i < 16; i++) {
          const [x, y] = spot(i), big = i === 7 || i === 15, can = mine() && pickable(i);
          hollow(g, i, i === s.hot);
          if (can) dot(g, x, y, 29, null, i === s.cursor ? 5 : 2.5, i === s.cursor ? C.yellow : C.cream);
          heap(g, x, y, b[i], big ? 52 : 17, big ? 25 : 17, i);
          if (!big) { const side = i < 7 ? 1 : -1; box(g, x + side * 41 - 17, y - 14, 34, 28, 8, i < 7 ? C.cream : C.stone, 2.5); text(g, `${b[i]}`, x + side * 41, y + 1, 15); }
        }
        for (const i of [7, 15]) { const [x, y] = spot(i); box(g, x - 28, y - 17, 56, 34, 9, i === 7 ? C.yellow : C.stone, 3); text(g, `${b[i]}`, x, y + 2, 20); }
        // side labels
        const label = (str, x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); text(g, str, 0, 0, 17, C.cream); g.restore(); };
        label('IKAW', 424, 320, Math.PI / 2); label(L.rival.toUpperCase(), 56, 320, -Math.PI / 2);
        label('YOUR', 424, 66, 0); label('BAHAY', 424, 88, 0); label('THEIR', 56, 556, 0); label('BAHAY', 56, 578, 0);
        if (s.anim && s.hand > 0) { box(g, 206, 303, 68, 34, 9, C.cream, 3); shell(g, 224, 320, -0.5); text(g, `${s.hand}`, 252, 321, 17); }
        if (s.noteT > 0) tag(g, s.note, W / 2, 380, C.yellow, C.ink, 13);
      },
      hud() { const b = s.anim ? s.show : s.board; return { items: [['You', `${b[7]}`], [L.rival, `${b[15]}`], ['Turn', s.turn ? 'Theirs' : 'Yours']], progress: b[7] / (all / 2 + 1) }; }
    };
  }

  return addGame({
    id: 'sungka', name: 'Sungka', kind: 'Board game', color: C.green,
    blurb: 'The shell game of every Filipino living room.',
    how: 'Pick one of your pits (right side). Its shells drop one by one upward. End in your bahay and go again. End in a pit that has shells and you scoop them up and keep going. End in your own empty pit and you capture the shells across from it. Finish with more shells than your opponent.',
    keys: 'Click a pit · or ↑ ↓ to choose, Space to sow (Space again speeds up)', touch: 'Tap a pit on your side · tap again to speed up',
    pad: [['down', 'Down', 'down'], ['a', 'Sow', 'dot'], ['up', 'Up', 'up']],
    levels: LEVELS, goal: (L) => `vs ${L.rival} · ${L.seeds} shells a pit`, make, sim: { fresh, moves, sow, over, nextTurn, choose, total },
    cover(g) { table(g); g.save(); g.translate(240, 320); g.scale(1.35, 1.35); g.translate(-240, -320); for (let i = 0; i < 16; i++) { const [x, y] = spot(i); hollow(g, i, i === 3); if (i !== 7 && i !== 15) heap(g, x, y, 3 + (i * 5) % 6, 16, 16, i); } g.restore(); }
  });
})();

/* ==========================================================================
   8. Sawa: a hungry python in the egg yard.
   Eggs only appear where the snake can actually reach them, and a hen never
   steps right in front of the snake's head.
   ========================================================================== */
const SAWA = (() => {
  const N = 15, M = 18, S = 30, OX = 15, OY = 70;
  const DIR = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const REV = { up: 'down', down: 'up', left: 'right', right: 'left' };
  /* walls [column, row, width, height]; the bottom rows stay clear for the start */
  const LEVELS = [
    { eggs: 8, speed: 5.6, wrap: true, hens: 0, walls: [] },
    { eggs: 10, speed: 6.2, wrap: false, hens: 0, walls: [] },
    { eggs: 12, speed: 6.6, wrap: false, hens: 0, walls: [[3, 5, 9, 1], [3, 11, 9, 1]] },
    { eggs: 12, speed: 7, wrap: true, hens: 0, walls: [[3, 3, 2, 2], [10, 3, 2, 2], [3, 11, 2, 2], [10, 11, 2, 2], [6, 7, 3, 2]] },
    { eggs: 14, speed: 7.4, wrap: false, hens: 0, walls: [[4, 2, 1, 8], [10, 6, 1, 8], [6, 2, 6, 1]] },
    { eggs: 15, speed: 7.8, wrap: true, hens: 0, walls: [[7, 0, 1, 6], [7, 10, 1, 4], [0, 8, 5, 1], [10, 8, 5, 1]] },
    { eggs: 15, speed: 7.8, wrap: false, hens: 1, walls: [[2, 3, 4, 1], [9, 3, 4, 1], [2, 12, 4, 1], [9, 12, 4, 1], [7, 6, 1, 4]] },
    { eggs: 17, speed: 8.4, wrap: true, hens: 2, walls: [[3, 2, 1, 5], [11, 2, 1, 5], [3, 9, 1, 5], [11, 9, 1, 5], [6, 7, 3, 1]] },
    { eggs: 18, speed: 9, wrap: false, hens: 2, walls: [[2, 2, 5, 1], [8, 5, 5, 1], [2, 8, 5, 1], [8, 11, 5, 1], [2, 13, 3, 1]] },
    { eggs: 20, speed: 9.6, wrap: false, hens: 3, walls: [[3, 2, 4, 1], [8, 2, 4, 1], [3, 3, 1, 3], [11, 3, 1, 3], [3, 10, 1, 3], [11, 10, 1, 3], [3, 13, 4, 1], [8, 13, 4, 1], [6, 7, 3, 2]] }
  ];
  const key = (x, y) => y * N + x;
  const wallSet = (L) => { const set = new Set(); for (const [x, y, w, h] of L.walls) for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) set.add(key(x + i, y + j)); return set; };
  /* the neighbour of a cell, or null when it is off the yard */
  function neighbour(L, x, y, d) { let nx = x + DIR[d][0], ny = y + DIR[d][1]; if (nx < 0 || ny < 0 || nx >= N || ny >= M) { if (!L.wrap) return null; nx = (nx + N) % N; ny = (ny + M) % M; } return [nx, ny]; }
  function reachable(L, from, blocked) {
    const seen = new Set([key(...from)]), queue = [from], out = [];
    while (queue.length) { const [x, y] = queue.shift(); for (const d in DIR) { const n = neighbour(L, x, y, d); if (!n) continue; const k = key(...n); if (seen.has(k) || blocked.has(k)) continue; seen.add(k); queue.push(n); out.push(n); } }
    return out;
  }

  function yard(g, L) {
    bg(g, C.leaf);
    for (let x = 0; x < N; x++) for (let y = 0; y < M; y++) { g.fillStyle = (x + y) % 2 ? '#9fc46f' : '#a9cd79'; g.fillRect(OX + x * S, OY + y * S, S, S); }
    if (L && L.wrap) { g.setLineDash([8, 10]); box(g, OX - 5, OY - 5, N * S + 10, M * S + 10, 4, null, 4, C.cream); g.setLineDash([]); }
    else box(g, OX - 5, OY - 5, N * S + 10, M * S + 10, 4, null, 8, C.brown);
  }
  const centre = (x, y) => [OX + x * S + S / 2, OY + y * S + S / 2];
  function fence(g, x, y) { const px = OX + x * S, py = OY + y * S; box(g, px + 1.5, py + 1.5, S - 3, S - 3, 4, C.wood, 2.5); seg(g, px + 10, py + 4, px + 10, py + S - 4, C.brown, 2.5); seg(g, px + 20, py + 4, px + 20, py + S - 4, C.brown, 2.5); }
  function egg(g, x, y, gold) { oval(g, x + 2, y + 9, 9, 4, 'rgba(29,26,22,.22)', 0); g.beginPath(); g.moveTo(x, y - 13); g.bezierCurveTo(x + 9, y - 13, x + 13, y + 10, x, y + 11); g.bezierCurveTo(x - 13, y + 10, x - 9, y - 13, x, y - 13); path(g, gold ? C.yellow : C.cream, 2.5); if (gold) star(g, x, y + 1, 6, C.cream, 0); }
  function hen(g, x, y, face) {
    g.save(); g.translate(x, y); g.scale(face, 1);
    seg(g, -4, 8, -5, 14, C.ink, 2.5); seg(g, 4, 8, 5, 14, C.ink, 2.5);
    poly(g, [[-9, -4], [-18, -11], [-14, 2]], C.brown, 2); oval(g, -1, 1, 13, 11, C.cream, 2.5);
    dot(g, 7, -7, 7.5, C.cream, 2.5); poly(g, [[3, -13], [5, -19], [8, -15], [11, -18], [12, -12]], C.red, 2); poly(g, [[13, -9], [19, -6], [13, -4]], C.yellow, 2); dot(g, 9, -8, 1.6, C.ink, 0); oval(g, -3, 2, 6, 4, C.stone, 2);
    g.restore();
  }
  function snake(g, body, dir, blink) {
    const pts = body.map(([x, y]) => centre(x, y));
    const stroke = (w, color) => { for (let i = pts.length - 1; i > 0; i--) { const a = pts[i], b = pts[i - 1]; if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) > S * 1.5) { dot(g, a[0], a[1], w / 2, color, 0); dot(g, b[0], b[1], w / 2, color, 0); } else seg(g, a[0], a[1], b[0], b[1], color, w); } if (pts.length) dot(g, pts[pts.length - 1][0], pts[pts.length - 1][1], w / 2, color, 0); };
    if (blink) g.globalAlpha = 0.45;
    stroke(26, C.ink); stroke(19, C.yellow);
    for (let i = 2; i < pts.length; i += 2) { dot(g, pts[i][0], pts[i][1], 6, C.brown, 0); dot(g, pts[i][0], pts[i][1], 2.5, C.yellow, 0); }
    const [hx, hy] = pts[0], [dx, dy] = DIR[dir];
    g.save(); g.translate(hx, hy); g.rotate(Math.atan2(dy, dx));
    seg(g, 12, 0, 21, 0, C.red, 3); seg(g, 20, 0, 25, -4, C.red, 2.5); seg(g, 20, 0, 25, 4, C.red, 2.5);
    oval(g, 2, 0, 16, 13, C.yellow, 3.5); for (const e of [-6, 6]) { dot(g, 6, e, 4, C.cream, 2); dot(g, 7.5, e, 2, C.ink, 0); }
    g.restore(); g.globalAlpha = 1;
  }

  function make(L, api, level) {
    const r = rng(((800 + level) * 6151 + (api.seed || 0)) >>> 0), walls = wallSet(L);
    const s = { body: [], dir: 'right', turns: [], grow: 0, lives: 3, eaten: 0, food: null, gold: null, hens: [], acc: 0, hold: 0, inv: 0, t: 0, ticks: 0, done: false, nextGold: 4 };
    const start = () => { s.body = [[4, 16], [3, 16], [2, 16]]; s.dir = 'right'; s.turns = []; s.grow = 0; s.acc = 0; s.hold = 1.4; };
    const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
    const henAt = (x, y) => s.hens.some((h) => h.x === x && h.y === y);
    const onBody = (x, y) => s.body.some((p) => p[0] === x && p[1] === y);
    function spot() {
      const blocked = new Set(walls); for (const [x, y] of s.body.slice(1)) blocked.add(key(x, y));
      const head = s.body[0], ok = ([x, y]) => !walls.has(key(x, y)) && !onBody(x, y) && !henAt(x, y) && !(s.food && same(s.food, [x, y])) && !(s.gold && same(s.gold.at, [x, y]));
      const far = ([x, y]) => Math.abs(x - head[0]) + Math.abs(y - head[1]) > 3;
      let list = reachable(L, head, blocked).filter(ok);
      if (!list.length) { list = []; for (let x = 0; x < N; x++) for (let y = 0; y < M; y++) if (ok([x, y])) list.push([x, y]); }
      const wide = list.filter(far); return (wide.length ? r.pick(wide) : list.length ? r.pick(list) : null);
    }
    start();
    for (let i = 0; i < L.hens; i++) { let x, y, n = 0; do { x = r.int(N); y = r.int(M - 6); n++; } while ((walls.has(key(x, y)) || henAt(x, y)) && n < 200); s.hens.push({ x, y, face: 1 }); }
    s.food = spot();
    const turn = (d) => { const last = s.turns.length ? s.turns[s.turns.length - 1] : s.dir; if (d !== last && d !== REV[last] && s.turns.length < 2) { s.turns.push(d); api.sfx('tick'); } if (s.hold > 0.12 && d !== REV[s.dir]) s.hold = 0.12; };
    const crash = () => { s.lives--; api.sfx('crash'); if (s.lives <= 0) { s.done = true; api.lose(`${s.eaten} of ${L.eggs} eggs eaten.`); return; } start(); s.inv = 1.6; for (const h of s.hens) if (h.y >= 14) h.y = 8 + (h.x % 3); if (s.food && onBody(...s.food)) s.food = spot(); if (s.gold && onBody(...s.gold.at)) s.gold = null; };
    function moveHens() {
      const head = s.body[0];
      for (const h of s.hens) {
        const options = [];
        for (const d in DIR) { const n = neighbour({ wrap: false }, h.x, h.y, d); if (!n) continue; const [x, y] = n; if (walls.has(key(x, y)) || onBody(x, y) || henAt(x, y) || same(s.food, n) || (s.gold && same(s.gold.at, n))) continue; if (Math.abs(x - head[0]) + Math.abs(y - head[1]) < 3) continue; options.push(n); }
        if (!options.length || r() < 0.25) continue;
        const [x, y] = r.pick(options); if (x !== h.x) h.face = x > h.x ? 1 : -1; h.x = x; h.y = y;
      }
    }
    function tick() {
      if (s.turns.length) s.dir = s.turns.shift();
      const n = neighbour(L, s.body[0][0], s.body[0][1], s.dir);
      if (!n) return crash();
      const [x, y] = n;
      const body = s.grow > 0 ? s.body : s.body.slice(0, -1);
      if (walls.has(key(x, y)) || body.some((p) => p[0] === x && p[1] === y) || henAt(x, y)) return crash();
      s.body.unshift(n); if (s.grow > 0) s.grow--; else s.body.pop();
      const ate = (worth, sound) => { s.eaten += worth; s.grow++; api.sfx(sound); if (s.eaten >= L.eggs) { s.eaten = L.eggs; s.done = true; api.win(s.lives, `${L.eggs} eggs with ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left.`); } };
      if (same(s.food, n)) { s.food = null; ate(1, 'coin'); if (!s.done) { s.food = spot(); s.nextGold--; if (s.nextGold <= 0 && !s.gold) { const at = spot(); if (at) s.gold = { at, left: 7 }; s.nextGold = 5; } } }
      else if (s.gold && same(s.gold.at, n)) { s.gold = null; ate(3, 'power'); }
      if (!s.food && !s.done) s.food = spot();
      if (++s.ticks % 3 === 0) moveHens();
    }
    let swipe = null;
    return {
      state: s, walls,
      press(k) { if (DIR[k]) turn(k); },
      point(type, x, y) {
        if (type === 'down') swipe = { x, y };
        else if (type === 'move' && swipe) { const dx = x - swipe.x, dy = y - swipe.y; if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) { turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'); swipe = { x, y }; } }
        else if (type === 'up' || type === 'cancel') swipe = null;
      },
      update(dt) {
        if (s.done) return;
        s.t += dt; s.inv = Math.max(0, s.inv - dt);
        if (s.gold) { s.gold.left -= dt; if (s.gold.left <= 0) s.gold = null; }
        if (s.hold > 0) { s.hold -= dt; return; }
        s.acc += dt; const step = 1 / L.speed;
        while (s.acc >= step && !s.done && s.hold <= 0) { s.acc -= step; tick(); }
      },
      draw(g) {
        yard(g, L);
        for (const k of walls) fence(g, k % N, Math.floor(k / N));
        if (s.food) { const [x, y] = centre(...s.food); egg(g, x, y + Math.sin(s.t * 5) * 1.5); }
        if (s.gold) { const [x, y] = centre(...s.gold.at); g.beginPath(); g.arc(x, y, 19, -Math.PI / 2, -Math.PI / 2 + (s.gold.left / 7) * Math.PI * 2); path(g, null, 4, C.red); egg(g, x, y, true); }
        for (const h of s.hens) { const [x, y] = centre(h.x, h.y); hen(g, x, y, h.face); }
        snake(g, s.body, s.turns.length && s.hold > 0 ? s.turns[0] : s.dir, s.inv > 0 && Math.floor(s.inv * 10) % 2 === 0);
        text(g, 'ITLOG', 22, 34, 15, C.cream, 'left'); text(g, `${s.eaten} / ${L.eggs}`, 82, 34, 20, C.yellow, 'left');
        if (L.wrap) text(g, 'edges are open', W - 18, 34, 14, C.cream, 'right', 'sans', 800);
        if (s.hold > 0.12) tag(g, s.lives < 3 ? 'OUCH! GET READY' : 'GET READY', W / 2, OY + 14.5 * S, C.yellow, C.ink, 14);
      },
      hud() { return { lives: s.lives, items: [['Eggs', `${s.eaten} / ${L.eggs}`], ['Length', `${s.body.length}`]], progress: s.eaten / L.eggs }; }
    };
  }

  return addGame({
    id: 'sawa', name: 'Sawa', kind: 'Snake', color: C.leaf,
    blurb: 'Steer a hungry python around the egg yard.',
    how: 'Eat the egg goal without hitting fences, hens or yourself. A golden egg shows up for a few seconds and counts as three. With dashed edges you can slide out one side and come back on the other.',
    keys: 'Arrow keys or W A S D to turn', touch: 'Swipe on the yard, or use the arrows',
    pad: [['left', 'Left', 'left'], ['up', 'Up', 'up'], ['down', 'Down', 'down'], ['right', 'Right', 'right']],
    levels: LEVELS, goal: (L) => `${L.eggs} eggs${L.hens ? ` · ${L.hens} hen${L.hens > 1 ? 's' : ''}` : ''}${L.wrap ? ' · open edges' : ''}`, make,
    sim: { N, M, DIR, REV, key, wallSet, neighbour, reachable },
    cover(g) { yard(g); g.save(); g.translate(240, 320); g.scale(1.8, 1.8); g.translate(-240, -325); snake(g, [[8, 7], [8, 8], [8, 9], [7, 9], [6, 9], [5, 9], [5, 10], [5, 11], [6, 11]], 'up'); egg(g, ...centre(8, 5)); egg(g, ...centre(5, 6), true); hen(g, ...centre(10, 10), -1); g.restore(); }
  });
})();

/* ==========================================================================
   The arcade itself: screens, saving, sound, controls and the game loop.
   ========================================================================== */
const ARCADE = (() => {
  if (typeof document === 'undefined') return null;
  const $ = (q, el = document) => el.querySelector(q);
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html !== undefined) n.innerHTML = html; return n; };
  const COUNT = 10, STORE = 'hades-arcade-v2', CROP = { kart: 332, catch: 292, buko: 290, magnet: 308, preso: 442, sawa: 292 };

  /* ---------- icons ---------- */
  const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}>${d}</svg>`;
  const fillPath = (d) => svg(`<path d="${d}" fill="currentColor"/>`);
  const linePath = (d) => svg(`<path d="${d}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`);
  const ICON = {
    left: fillPath('M16 4 6 12l10 8z'), right: fillPath('M8 4l10 8-10 8z'), up: fillPath('M4 16l8-11 8 11z'), down: fillPath('M4 8l8 11 8-11z'),
    bolt: fillPath('M14 2 4 14h6l-2 8 11-13h-6z'), dot: fillPath('M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z'),
    magnet: linePath('M6 4v8a6 6 0 0 0 12 0V4M6 8h4M14 8h4'), minus: linePath('M5 12h14'), plus: linePath('M5 12h14M12 5v14'),
    back: linePath('M14 5l-7 7 7 7M8 12h12'), pause: fillPath('M6 4h4v16H6zM14 4h4v16h-4z'),
    on: svg('<path d="M3 9h4l5-5v16l-5-5H3z" fill="currentColor"/><path d="M16 8.500a5 5 0 0 1 0 7M18.500 5.500a9 9 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>'),
    off: svg('<path d="M3 9h4l5-5v16l-5-5H3z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>'),
    lock: svg('<path d="M7 11V8a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" stroke-width="2.600"/><rect x="4.500" y="10.500" width="15" height="10.500" rx="2" fill="currentColor"/>')
  };
  const starIcon = (on) => `<svg class="star${on ? ' lit' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.200l2.900 6.300 6.900.800-5.100 4.700 1.400 6.800L12 17.400l-6.100 3.400 1.400-6.800-5.100-4.700 6.900-.8z"/></svg>`;
  const stars = (n) => [0, 1, 2].map((i) => starIcon(i < n)).join('');
  const heartIcon = (on) => `<svg class="heart${on ? ' lit' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C5 15.500 2.500 12 2.500 8.300 2.500 5.400 4.700 3.500 7.300 3.500c2 0 3.600 1.100 4.700 3 1.100-1.900 2.700-3 4.700-3 2.600 0 4.800 1.900 4.800 4.800 0 3.700-2.500 7.200-9.500 12.700z"/></svg>`;

  /* ---------- progress ---------- */
  let save = { stars: {}, mute: false };
  try { const d = JSON.parse(localStorage.getItem(STORE)); if (d && typeof d.stars === 'object' && d.stars) save = { stars: d.stars, mute: !!d.mute }; } catch (e) { /* storage can be unavailable */ }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { /* keep playing without saving */ } };
  const starsOf = (id, i) => clamp(Number((save.stars[id] || [])[i]) || 0, 0, 3);
  const cleared = (id) => [...Array(COUNT).keys()].filter((i) => starsOf(id, i) > 0).length;
  const sumStars = (id) => [...Array(COUNT).keys()].reduce((a, i) => a + starsOf(id, i), 0);
  const unlocked = (id, i) => i === 0 || starsOf(id, i - 1) > 0 || starsOf(id, i) > 0;
  const nextLevel = (id) => { for (let i = 0; i < COUNT; i++) if (!starsOf(id, i)) return i; return -1; };
  const record = (id, i, n) => { const list = save.stars[id] || (save.stars[id] = []); for (let k = 0; k < COUNT; k++) list[k] = Number(list[k]) || 0; list[i] = Math.max(list[i], n); persist(); };

  /* ---------- sound: small synthesised effects, no files ---------- */
  let audio = null, noiseBuf = null; const lastPlayed = {};
  const wake = () => {
    try {
      if (!audio) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; audio = new A(); noiseBuf = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      if (audio.state === 'suspended') audio.resume();
    } catch (e) { audio = null; }
  };
  function tone(type, from, to, dur, vol = 0.12, delay = 0) {
    const t = audio.currentTime + delay, o = audio.createOscillator(), a = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(vol, t + 0.008); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(a).connect(audio.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, freq, vol = 0.2) {
    const t = audio.currentTime, src = audio.createBufferSource(), f = audio.createBiquadFilter(), a = audio.createGain();
    src.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(a).connect(audio.destination); src.start(t); src.stop(t + dur);
  }
  const SOUNDS = {
    tick: () => tone('square', 520, 440, 0.04, 0.05), boost: () => tone('sawtooth', 180, 720, 0.28, 0.09), hit: () => tone('triangle', 320, 150, 0.09, 0.18),
    crash: () => { noise(0.25, 1400, 0.28); tone('square', 150, 60, 0.22, 0.1); }, coin: () => { tone('square', 880, 880, 0.06, 0.06); tone('square', 1320, 1320, 0.1, 0.06, 0.06); },
    power: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.12, 0.13, i * 0.06)), boom: () => { noise(0.4, 700, 0.35); tone('sine', 120, 40, 0.35, 0.2); },
    miss: () => tone('sine', 330, 110, 0.25, 0.14), jump: () => tone('square', 260, 560, 0.12, 0.06), can: () => { tone('square', 940, 700, 0.12, 0.06); tone('triangle', 1420, 1100, 0.18, 0.1); },
    win: () => [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone('square', f, f, 0.14, 0.07, i * 0.1)), lose: () => [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f * 0.96, 0.2, 0.14, i * 0.14))
  };
  const sfx = (name) => {
    if (save.mute || !audio || !SOUNDS[name]) return;
    const now = performance.now(); if (now - (lastPlayed[name] || 0) < 35) return; lastPlayed[name] = now;
    try { SOUNDS[name](); } catch (e) { /* sound is optional */ }
  };
  const soundButtons = () => document.querySelectorAll('[data-sound]').forEach((b) => { b.innerHTML = (save.mute ? ICON.off : ICON.on) + (b.dataset.sound === 'label' ? `<span>${save.mute ? 'Sound off' : 'Sound on'}</span>` : ''); b.setAttribute('aria-label', save.mute ? 'Turn sound on' : 'Turn sound off'); b.setAttribute('aria-pressed', String(!save.mute)); });
  const toggleSound = () => { save.mute = !save.mute; persist(); wake(); soundButtons(); sfx('coin'); };

  /* ---------- covers ---------- */
  function paintCover(canvas, game) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), cw = canvas.width = Math.round(360 * dpr), ch = canvas.height = Math.round(270 * dpr), g = canvas.getContext('2d');
    // the covers are drawn on the game board; show a 4:3 window of it
    const k = cw / W, cy = CROP[game.id] || 320;
    g.setTransform(k, 0, 0, k, 0, ch / 2 - cy * k);
    game.cover(g);
  }

  /* ---------- screens ---------- */
  const screens = { home: $('#home'), levels: $('#levels'), play: $('#play') };
  const show = (name) => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); for (const k in screens) screens[k].hidden = k !== name; document.body.dataset.screen = name; };
  let trail = []; // hashes visited, so that our back buttons step back through history
  const go = (hash, replace) => { if (replace) { trail.pop(); location.replace(hash || '#'); } else location.hash = hash; };
  const back = (hash) => { if (trail.length > 1 && trail[trail.length - 2] === hash) history.back(); else go(hash, true); };

  function buildHome() {
    const list = $('#cards'); list.innerHTML = '';
    GAMES.forEach((game, n) => {
      const li = el('li'), a = el('a', 'card'); a.href = `#${game.id}`; a.style.setProperty('--accent', game.color);
      a.innerHTML = `<canvas role="img" aria-label=""></canvas><div class="card-body"><span class="kind">${game.kind}</span><h2>${game.name}</h2><p>${game.blurb}</p></div><div class="stub"><span class="no">No. ${n + 1}</span><span class="done"></span><span class="got"></span></div>`;
      li.append(a); list.append(li);
    });
  }
  function refreshHome() {
    let all = 0;
    GAMES.forEach((game, n) => { const card = $('#cards').children[n]; all += sumStars(game.id); $('.done', card).textContent = `${cleared(game.id)}/${COUNT} levels`; $('.got', card).innerHTML = `${starIcon(true)}${sumStars(game.id)}`; });
    $('#total').textContent = all; $('#max').textContent = GAMES.length * COUNT * 3;
  }
  const paintHome = () => GAMES.forEach((game, n) => paintCover($('canvas', $('#cards').children[n]), game));

  function showLevels(game) {
    show('levels');
    $('#lv-name').textContent = game.name; $('#lv-kind').textContent = game.kind; $('#lv-blurb').textContent = game.blurb; $('#lv-how').textContent = game.how;
    $('#lv-keys').textContent = game.keys; $('#lv-touch').textContent = game.touch; $('#lv-stars').innerHTML = `${starIcon(true)} ${sumStars(game.id)} of ${COUNT * 3}`;
    screens.levels.style.setProperty('--accent', game.color); paintCover($('#lv-cover'), game);
    const grid = $('#lv-grid'); grid.innerHTML = ''; const next = nextLevel(game.id);
    for (let i = 0; i < COUNT; i++) {
      const open = unlocked(game.id, i), li = el('li'), b = el('button', 'level' + (i === next ? ' next' : '') + (starsOf(game.id, i) ? ' clear' : ''));
      b.type = 'button'; b.disabled = !open;
      b.innerHTML = `<span class="num">${i + 1}</span><span class="info">${game.goal(game.levels[i])}</span><span class="stars">${open ? stars(starsOf(game.id, i)) : ICON.lock}</span>`;
      b.setAttribute('aria-label', `Level ${i + 1}, ${open ? `${starsOf(game.id, i)} of 3 stars, ${game.goal(game.levels[i])}` : 'locked'}`);
      b.addEventListener('click', () => { wake(); go(`#${game.id}/${i + 1}`); });
      li.append(b); grid.append(li);
    }
    const start = $('#lv-start'), at = next < 0 ? 0 : next;
    start.textContent = next < 0 ? 'All clear! Play level 1' : `Play level ${at + 1}`; start.onclick = () => { wake(); go(`#${game.id}/${at + 1}`); };
  }

  /* ---------- playing ---------- */
  const canvas = $('#board'), ctx = canvas.getContext('2d'), overlay = $('#overlay'), held = new Set();
  let run = null; // { game, index, play, state, endIn, result }
  const STEP = 1 / 120; let frame = 0, last = 0, acc = 0, hudText = '';

  const releaseAll = () => {
    if (run) for (const k of held) run.play.release && run.play.release(k);
    held.clear(); document.querySelectorAll('.pad .down').forEach((b) => b.classList.remove('down'));
    if (run && pointer !== null) run.play.point('cancel', pointerAt[0], pointerAt[1]);
    pointer = null;
  };
  function newPlay() {
    const { game, index } = run, mine = run;
    const api = {
      held, seed: Math.floor(Math.random() * 1e9), sfx: (n) => { if (run === mine && mine.state === 'play') sfx(n); },
      win: (n, line) => finish(mine, true, n, line), lose: (line) => finish(mine, false, 0, line)
    };
    run.play = game.make(game.levels[index], api, index); run.result = null; run.endIn = 0; acc = 0; hudText = '';
  }
  function finish(mine, won, n, line) {
    if (run !== mine || mine.result) return;
    const got = won ? clamp(Math.round(n), 1, 3) : 0; if (won) record(mine.game.id, mine.index, got);
    mine.result = { won, stars: got, line }; mine.endIn = 0.8; mine.state = 'ending';
    sfx(won ? 'win' : 'lose');
  }
  function startPlay(game, index) {
    show('play'); releaseAll();
    run = { game, index, state: 'ready' }; newPlay();
    screens.play.style.setProperty('--accent', game.color);
    $('#pl-name').textContent = game.name; $('#pl-level').textContent = `Level ${index + 1} of ${COUNT}`;
    $('#side-goal').textContent = game.goal(game.levels[index]); $('#side-how').textContent = game.how; $('#side-keys').textContent = game.keys;
    buildPad(game); showReady(); fit(); loop(true);
  }
  const stopPlay = () => { releaseAll(); run = null; cancelAnimationFrame(frame); frame = 0; overlay.hidden = true; };

  function panel(html, actions) {
    overlay.innerHTML = ''; const box = el('div', 'panel'), body = el('div', 'panel-body', html), row = el('div', 'actions');
    box.append(body);
    actions.forEach(([label, fn, primary]) => { const b = el('button', 'btn' + (primary ? ' primary' : ''), label); b.type = 'button'; if (primary) b.dataset.primary = '1'; b.addEventListener('click', () => { b.blur(); wake(); fn(); }); row.append(b); });
    box.append(row); overlay.append(box); overlay.hidden = false; body.scrollTop = 0;
  }
  const levelsHash = () => `#${run.game.id}`;
  function showReady() {
    const { game, index } = run, coarse = matchMedia('(pointer: coarse)').matches;
    panel(`<p class="over">Level ${index + 1}</p><h2>${game.goal(game.levels[index])}</h2><p>${game.how}</p><p class="hint">${coarse ? game.touch : game.keys}</p>`, [['Start', resume, true], ['Levels', () => back(levelsHash())]]);
  }
  function resume() { if (!run) return; run.state = 'play'; overlay.hidden = true; acc = 0; last = performance.now(); }
  function restart() { if (!run) return; releaseAll(); newPlay(); resume(); }
  function pause() {
    if (!run || run.state !== 'play') return;
    run.state = 'pause'; releaseAll();
    panel(`<p class="over">Level ${run.index + 1}</p><h2>Paused</h2>`, [['Resume', resume, true], ['Restart', restart], ['Levels', () => back(levelsHash())]]);
  }
  function showResult() {
    const { game, index, result } = run; run.state = 'result'; releaseAll();
    const quit = ['Levels', () => back(levelsHash())];
    if (result.won) {
      const last = index === COUNT - 1, actions = last ? [['Other games', () => go('#', true), true], ['Play again', restart], quit] : [['Next level', () => go(`#${game.id}/${index + 2}`, true), true], ['Play again', restart], quit];
      panel(`<p class="over">${last ? `${game.name} finished` : `Level ${index + 1} cleared`}</p><div class="big-stars">${stars(result.stars)}</div><h2>${['', 'Nice one!', 'Great run!', 'Galing!'][result.stars]}</h2><p>${result.line}</p>`, actions);
    } else panel(`<p class="over">Level ${index + 1}</p><h2>Try again</h2><p>${result.line}</p>`, [['Retry', restart, true], quit]);
  }

  function drawHud() {
    const h = run.play.hud();
    const html = (h.lives === undefined ? '' : `<div class="cell lives" aria-label="${h.lives} lives">${[0, 1, 2].map((i) => heartIcon(i < h.lives)).join('')}</div>`) + h.items.map(([k, v]) => `<div class="cell"><small>${k}</small><b>${v}</b></div>`).join('');
    if (html !== hudText) { hudText = html; $('#hud').innerHTML = html; }
    $('#bar-fill').style.transform = `scaleX(${clamp(h.progress || 0, 0, 1)})`;
  }
  function render() {
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.save(); run.play.draw(ctx); ctx.restore(); drawHud();
  }
  function loop(fresh) {
    if (fresh) { cancelAnimationFrame(frame); last = performance.now(); }
    frame = requestAnimationFrame((now) => {
      if (!run) return;
      const passed = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
      if (run.state === 'play') { acc += passed; while (acc >= STEP && run.state === 'play') { acc -= STEP; run.play.update(STEP); } }
      else if (run.state === 'ending') { run.endIn -= passed; if (run.endIn <= 0) showResult(); }
      render(); loop(false);
    });
  }

  /* the board keeps its 3:4 shape and takes whatever room is left */
  function fit() {
    if (screens.play.hidden) return;
    const room = $('#room'), aw = room.clientWidth, ah = room.clientHeight; if (!aw || !ah) return;
    const k = Math.min(aw / W, ah / H), cw = Math.floor(W * k), ch = Math.floor(H * k), dpr = Math.min(2, window.devicePixelRatio || 1);
    const frameEl = $('#frame'); frameEl.style.width = `${cw}px`; frameEl.style.height = `${ch}px`;
    const bw = Math.max(1, Math.round((cw - 6) * dpr)), bh = Math.max(1, Math.round((ch - 6) * dpr));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; if (run) render(); }
  }

  /* ---------- input ---------- */
  let pointer = null, pointerAt = [0, 0];
  const at = (e) => { const b = canvas.getBoundingClientRect(), edge = canvas.clientLeft; return [((e.clientX - b.left - edge) / canvas.clientWidth) * W, ((e.clientY - b.top - edge) / canvas.clientHeight) * H]; };
  canvas.addEventListener('pointerdown', (e) => {
    if (!run || run.state !== 'play' || pointer !== null || e.button > 0) return;
    e.preventDefault(); wake(); pointer = e.pointerId; pointerAt = at(e);
    try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* not essential */ }
    run.play.point('down', ...pointerAt);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!run || run.state !== 'play') return;
    if (pointer === e.pointerId || (pointer === null && e.pointerType === 'mouse')) { pointerAt = at(e); run.play.point('move', ...pointerAt); }
  });
  const lift = (e) => { if (pointer !== e.pointerId) return; pointer = null; if (run && run.state === 'play') { const up = e.type === 'pointerup'; if (up) pointerAt = at(e); run.play.point(up ? 'up' : 'cancel', ...pointerAt); } };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);

  function press(k) { if (!run || run.state !== 'play') return; held.add(k); run.play.press(k); }
  function release(k) { if (!held.delete(k)) return; if (run) run.play.release && run.play.release(k); }
  function buildPad(game) {
    const pad = $('#pad'); pad.innerHTML = ''; pad.dataset.game = game.id;
    for (const [key, label, icon] of game.pad) {
      const b = el('button', `key k-${key}`, `${ICON[icon] || ''}<span>${label}</span>`); b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', label);
      let id = null;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); wake(); if (!run || run.state !== 'play') return; id = e.pointerId; try { b.setPointerCapture(id); } catch (x) { /* fine */ } b.classList.add('down'); press(key); });
      const up = (e) => { if (e.pointerId !== id) return; id = null; b.classList.remove('down'); release(key); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
      pad.append(b);
    }
  }
  const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'a', Enter: 'a', NumpadEnter: 'a', KeyM: 'b' };
  addEventListener('keydown', (e) => {
    if (!run || e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code, onButton = e.target.closest && e.target.closest('button, a');
    if (code === 'Escape' || code === 'KeyP') { e.preventDefault(); if (!e.repeat) { if (run.state === 'play') pause(); else if (run.state === 'pause') resume(); } return; }
    if (code === 'KeyR') { if (!e.repeat) { e.preventDefault(); restart(); } return; }
    const k = KEYS[code]; if (!k) return;
    if (run.state === 'play') { e.preventDefault(); if (onButton) e.target.blur(); wake(); if (!e.repeat) press(k); return; }
    if (k === 'a') {
      // a focused button already answers to Enter and Space by itself
      if (onButton) return;
      e.preventDefault(); wake(); const p = overlay.querySelector('[data-primary]'); if (!e.repeat && !overlay.hidden && p) p.click();
    }
  });
  addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k && held.has(k)) { e.preventDefault(); release(k); } });
  addEventListener('blur', () => pause());
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  $('#play').addEventListener('contextmenu', (e) => e.preventDefault());

  /* ---------- routing ---------- */
  function route() {
    const [id, n] = location.hash.replace(/^#/, '').split('/'), game = GAMES.find((x) => x.id === id), index = Number(n) - 1;
    const here = game ? (n ? `#${game.id}/${index + 1}` : `#${game.id}`) : '#';
    if (trail.length > 1 && trail[trail.length - 2] === here) trail.pop(); else if (trail[trail.length - 1] !== here) trail.push(here);
    if (game && n !== undefined) {
      if (Number.isInteger(index) && index >= 0 && index < COUNT && unlocked(game.id, index)) { startPlay(game, index); return; }
      go(`#${game.id}`, true); return;
    }
    stopPlay();
    if (game) showLevels(game); else { show('home'); refreshHome(); }
    window.scrollTo(0, 0);
  }

  /* ---------- start ---------- */
  buildHome();
  document.querySelectorAll('[data-sound]').forEach((b) => b.addEventListener('click', () => { b.blur(); toggleSound(); }));
  $('#lv-back').addEventListener('click', () => back('#'));
  $('#pl-back').innerHTML = ICON.back; $('#pl-back').addEventListener('click', () => back(levelsHash()));
  $('#pl-pause').innerHTML = ICON.pause; $('#pl-pause').addEventListener('click', (e) => { e.currentTarget.blur(); if (run && run.state === 'pause') resume(); else pause(); });
  $('#lv-back').innerHTML = `${ICON.back}<span>All games</span>`;
  const reset = $('#reset'); let armed = 0;
  reset.addEventListener('click', () => {
    if (!armed) { reset.textContent = 'Tap again to erase all stars'; armed = setTimeout(() => { armed = 0; reset.textContent = 'Reset progress'; }, 3500); return; }
    clearTimeout(armed); armed = 0; save.stars = {}; persist(); refreshHome(); reset.textContent = 'Reset progress';
  });
  soundButtons();
  addEventListener('hashchange', route);
  if (window.ResizeObserver) new ResizeObserver(() => fit()).observe($('#room'));
  addEventListener('resize', fit);
  paintHome(); route();
  if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('20px "Alfa Slab One"'), document.fonts.load('700 14px "Karla"'), document.fonts.load('800 14px "Karla"')]).then(() => { paintHome(); if (!screens.levels.hidden) route(); }).catch(() => {});

  return { go, state: () => run };
})();

})();
