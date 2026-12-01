'use strict';
/*
 * SHIFT — a gravity-flipping platformer for GitHub Game Off 2026 (theme: SHIFT).
 * Vanilla JavaScript + Canvas 2D + WebAudio. No dependencies, no build step.
 */

// ───────────────────────────── Constants ─────────────────────────────
const T = 30, COLS = 32, ROWS = 18, W = COLS * T, H = ROWS * T;
const PW = 20, PH = 26;
const ACC = 0.9, FRICTION = 0.7, MAXV = 4.4, GRAV = 0.85, MAXFALL = 13;
const COYOTE = 6, BUFFER = 6;

// ───────────────────────────── Levels ─────────────────────────────
// '#' wall  '^' spike (auto-oriented)  'P' start  'E' exit  '*' shard (optional collectible)
const FULL = '################################';
const EMPTY = '#..............................#';
const rep = (s, n) => Array(n).fill(s);

const LEVELS = [
  {
    name: 'FIRST SHIFT',
    hint: '← → move   ·   SPACE shift gravity   ·   R restart',
    map: [
      FULL,
      '#..............*...............#',
      ...rep(EMPTY, 14),
      '#.P.........^^^^^^.........E...#',
      FULL,
    ],
  },
  {
    name: 'UPSIDE DOWNTOWN',
    hint: 'Ceilings are just floors that haven\'t met you yet.',
    map: [
      FULL,
      '#........*.....^^^^^...........#',
      ...rep(EMPTY, 14),
      '#.P....^^^^^.........^^^^^..E..#',
      FULL,
    ],
  },
  {
    name: 'PICK A SIDE',
    hint: 'Walls only block one side. Choose wisely.',
    map: [
      FULL,
      '#.........##.............*.....#',
      ...rep('#.........##...................#', 6),
      ...rep('#.........##........##.........#', 2),
      ...rep('#...................##.........#', 6),
      '#.P.................##^^^^^^E..#',
      FULL,
    ],
  },
  {
    name: 'HANG TIME',
    hint: 'Hold on to the underside. Then let go.',
    map: [
      FULL,
      '#^^^^^^^^^^^^^^^.....^^^^^^^^^^#',
      ...rep(EMPTY, 5),
      '#.....^^^^^^^^^^...............#',
      '#.....##########...............#',
      '#.........*.......#########....#',
      '#.................^^^^^^^^^....#',
      ...rep(EMPTY, 5),
      '#.P.....^^^^^^^^^^^^^^^^^^^..E.#',
      FULL,
    ],
  },
  {
    name: 'THE LONG WAY ROUND',
    hint: 'Run the lower deck. Climb. Come back on top.',
    map: [
      FULL,
      '#.........^^^^......^^^^.......#',
      ...rep(EMPTY, 5),
      '#.E..^^^^......^^^^............#',
      '##########################.....#',
      '##########################.....#',
      '#......*...^^^^......^^^^......#',
      ...rep(EMPTY, 5),
      '#.P...^^^^......^^^^...........#',
      FULL,
    ],
  },
  {
    name: 'PRESSURE TUNNEL',
    hint: 'Short hops. Fast hands.',
    map: [
      ...rep(FULL, 7),
      '#.........^^^^......^^^^.......#',
      EMPTY,
      '#........*.....................#',
      '#.P..^^^^......^^^^......^^^.E.#',
      ...rep(FULL, 7),
    ],
  },
  {
    name: 'PILLARS OF SHIFT',
    hint: 'Hug the walls. They are your friends.',
    map: [
      FULL,
      '#.....#.^^^.......#.^^^.....E..#',
      ...rep('#.....#...........#............#', 4),
      ...rep('#.....#.....#.....#.....#......#', 2),
      '#.....#.....#*....#.....#......#',
      ...rep('#.....#.....#.....#.....#......#', 3),
      ...rep('#...........#...........#......#', 4),
      '#.P.........#.^^^.......#......#',
      FULL,
    ],
  },
  {
    name: 'LEAP OF FAITH',
    hint: 'Commit to the fall.',
    map: [
      FULL,
      '#....^^^....^^^^^^^^^^^^^^^^^^^#',
      ...rep(EMPTY, 3),
      '#........*.....................#',
      ...rep(EMPTY, 2),
      '#...........^.....E............#',
      '#...........########...........#',
      '#...........^^^^^^^^...........#',
      EMPTY,
      '#....#####.....................#',
      ...rep(EMPTY, 3),
      '#.P.^^^^^^^^^^^^^^^^^^^^^^^^^^^#',
      FULL,
    ],
  },
];

// ───────────────────────────── Level parsing ─────────────────────────────
function isSolidChar(grid, c, r) {
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
  return grid[r][c] === '#';
}

function parseLevel(def) {
  const grid = [];
  let start = { c: 1, r: ROWS - 2 };
  const exits = [];
  for (let r = 0; r < ROWS; r++) {
    const row = (def.map[r] || '').padEnd(COLS, '.').slice(0, COLS).split('');
    for (let c = 0; c < COLS; c++) {
      if (row[c] === 'P') { start = { c, r }; row[c] = '.'; }
      if (row[c] === 'E') exits.push({ c, r });
    }
    grid.push(row);
  }
  const spikeDir = grid.map((row, r) => row.map((ch, c) => {
    if (ch !== '^') return null;
    if (isSolidChar(grid, c, r + 1)) return 'up';
    if (isSolidChar(grid, c, r - 1)) return 'down';
    if (isSolidChar(grid, c - 1, r)) return 'right';
    if (isSolidChar(grid, c + 1, r)) return 'left';
    return 'up';
  }));
  return { name: def.name, hint: def.hint, grid, start, exits, spikeDir };
}

// ───────────────────────────── Physics (shared with headless tests) ─────────────────────────────
function solidAt(lvl, c, r) { return isSolidChar(lvl.grid, c, r); }

function newPlayer(lvl) {
  return {
    x: lvl.start.c * T + (T - PW) / 2,
    y: (lvl.start.r + 1) * T - PH,
    vx: 0, vy: 0, g: 1,
    grounded: true, coyote: COYOTE, buffer: 0, facing: 1,
  };
}

function overlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function spikeBox(lvl, c, r) {
  const x = c * T, y = r * T;
  switch (lvl.spikeDir[r][c]) {
    case 'down': return [x + 5, y, 20, 16];
    case 'right': return [x, y + 5, 16, 20];
    case 'left': return [x + 14, y + 5, 16, 20];
    default: return [x + 5, y + 14, 20, 16];
  }
}

function moveX(p, lvl) {
  p.x += p.vx;
  const r0 = Math.floor(p.y / T), r1 = Math.floor((p.y + PH - 0.01) / T);
  if (p.vx > 0) {
    const c = Math.floor((p.x + PW - 0.01) / T);
    for (let r = r0; r <= r1; r++) if (solidAt(lvl, c, r)) { p.x = c * T - PW; p.vx = 0; return; }
  } else if (p.vx < 0) {
    const c = Math.floor(p.x / T);
    for (let r = r0; r <= r1; r++) if (solidAt(lvl, c, r)) { p.x = (c + 1) * T; p.vx = 0; return; }
  }
}

function moveY(p, lvl) {
  p.y += p.vy;
  const c0 = Math.floor(p.x / T), c1 = Math.floor((p.x + PW - 0.01) / T);
  if (p.vy > 0) {
    const r = Math.floor((p.y + PH - 0.01) / T);
    for (let c = c0; c <= c1; c++) if (solidAt(lvl, c, r)) { p.y = r * T - PH; return 1; }
  } else if (p.vy < 0) {
    const r = Math.floor(p.y / T);
    for (let c = c0; c <= c1; c++) if (solidAt(lvl, c, r)) { p.y = (r + 1) * T; return -1; }
  }
  return 0;
}

/** Advance the player one fixed 60 Hz tick. input = { dir: -1|0|1, flip: bool (pressed this tick) } */
function stepPlayer(p, input, lvl) {
  const ev = { flipped: false, landed: 0, dead: false, exit: false, shards: [] };

  if (input.dir) {
    p.vx = Math.max(-MAXV, Math.min(MAXV, p.vx + input.dir * ACC));
    p.facing = input.dir;
  } else {
    p.vx *= FRICTION;
    if (Math.abs(p.vx) < 0.05) p.vx = 0;
  }

  if (input.flip) p.buffer = BUFFER;
  if (p.grounded) p.coyote = COYOTE; else if (p.coyote > 0) p.coyote--;
  if (p.buffer > 0 && p.coyote > 0) {
    p.g = -p.g;
    p.vy = p.g * 1.5;
    p.buffer = 0; p.coyote = 0; p.grounded = false;
    ev.flipped = true;
  } else if (p.buffer > 0) p.buffer--;

  p.vy = Math.max(-MAXFALL, Math.min(MAXFALL, p.vy + GRAV * p.g));

  moveX(p, lvl);
  const impact = Math.abs(p.vy);
  const hit = moveY(p, lvl);
  if (hit) p.vy = 0;
  const was = p.grounded;
  p.grounded = hit === p.g;
  if (p.grounded && !was) ev.landed = impact;

  const c0 = Math.floor(p.x / T), c1 = Math.floor((p.x + PW - 0.01) / T);
  const r0 = Math.floor(p.y / T), r1 = Math.floor((p.y + PH - 0.01) / T);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const ch = lvl.grid[r] && lvl.grid[r][c];
      if (ch === '^') {
        const b = spikeBox(lvl, c, r);
        if (overlap(p.x + 3, p.y + 3, PW - 6, PH - 6, b[0], b[1], b[2], b[3])) ev.dead = true;
      } else if (ch === 'E') {
        if (overlap(p.x, p.y, PW, PH, c * T + 6, r * T + 6, T - 12, T - 12)) ev.exit = true;
      } else if (ch === '*') {
        if (overlap(p.x, p.y, PW, PH, c * T + 6, r * T + 6, T - 12, T - 12)) ev.shards.push([c, r]);
      }
    }
  }
  if (ev.dead) ev.exit = false;
  return ev;
}

if (typeof module !== 'undefined') {
  module.exports = { LEVELS, parseLevel, newPlayer, stepPlayer, T, PW, PH, COLS, ROWS };
}

// ═════════════════════════════ Browser game ═════════════════════════════
if (typeof document !== 'undefined') boot();

function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  canvas.focus();

  // ── Colors ──
  const CYAN = [62, 232, 255], MAGENTA = [255, 79, 216], GOLD = [255, 209, 102], RED = [255, 77, 109], WHITE = [255, 255, 255];
  const mixRgb = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
  const MONO = 'ui-monospace, Consolas, "Courier New", monospace';
  const TITLE_FONT = 'Impact, "Arial Black", "Segoe UI Black", sans-serif';
  const rand = (a, b) => a + Math.random() * (b - a);

  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // ═════════════════ Audio ═════════════════
  const Sound = {
    ctx: null, master: null, sfx: null, music: null, filter: null, noise: null,
    muted: false, step: 0, next: 0, gravity: 1, at: null,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.setup(new AC());
      setInterval(() => this.schedule(), 25);
    },
    /** Time for the next sound: `at` lets an offline renderer place sounds on its own timeline. */
    now() { return this.at !== null ? this.at : this.ctx.currentTime; },
    setup(a) {
      this.ctx = a;
      this.master = a.createGain(); this.master.gain.value = 0.55; this.master.connect(a.destination);
      this.sfx = a.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);
      this.filter = a.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 2200; this.filter.Q.value = 4;
      this.music = a.createGain(); this.music.gain.value = 0.42;
      this.music.connect(this.filter); this.filter.connect(this.master);
      const len = a.sampleRate;
      this.noise = a.createBuffer(1, len, a.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.next = a.currentTime + 0.1;
    },
    toggleMute() {
      this.muted = !this.muted;
      if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.02);
    },
    tone(freq, dur, type = 'square', vol = 0.1, slide = 0, at = 0, dest = null) {
      if (!this.ctx) return;
      const t = at || this.now();
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || this.sfx);
      o.start(t); o.stop(t + dur + 0.05);
    },
    hiss(dur, vol, type = 'bandpass', freq = 1500, at = 0, dest = null, sweepTo = 0) {
      if (!this.ctx) return;
      const t = at || this.now();
      const s = this.ctx.createBufferSource(); s.buffer = this.noise;
      const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
      if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(dest || this.sfx);
      s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    },
    // ── SFX ──
    flip(g) {
      if (!this.ctx) return;
      this.gravity = g;
      if (g === -1) this.tone(220, 0.16, 'square', 0.08, 880); else this.tone(880, 0.16, 'square', 0.08, 220);
      this.tone(g === -1 ? 110 : 440, 0.22, 'sine', 0.12, g === -1 ? 440 : 110);
      this.hiss(0.25, 0.12, 'bandpass', g === -1 ? 600 : 4000, 0, null, g === -1 ? 4000 : 600);
      const t = this.now(), f = this.filter.frequency;
      f.cancelScheduledValues(t); f.setValueAtTime(350, t); f.exponentialRampToValueAtTime(2200, t + 0.45);
    },
    land(impact) { this.tone(150, 0.09, 'triangle', Math.min(0.2, impact / 60), 50); },
    death() {
      if (!this.ctx) return;
      this.tone(420, 0.45, 'sawtooth', 0.14, 35);
      this.tone(90, 0.5, 'sine', 0.25, 30);
      this.hiss(0.4, 0.3, 'lowpass', 3000, 0, null, 200);
      const t = this.now(), g = this.music.gain;
      g.cancelScheduledValues(t); g.setValueAtTime(0.08, t); g.linearRampToValueAtTime(0.42, t + 1.2);
    },
    shard() {
      if (!this.ctx) return;
      const t = this.now();
      [1046, 1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.18, 'sine', 0.1, 0, t + i * 0.05));
    },
    exit() {
      if (!this.ctx) return;
      const t = this.now();
      [523, 659, 784, 1046, 1318].forEach((f, i) => {
        this.tone(f, 0.25, 'square', 0.06, 0, t + i * 0.07);
        this.tone(f * 2, 0.2, 'sine', 0.05, 0, t + i * 0.07);
      });
      this.hiss(0.6, 0.08, 'highpass', 3000, t + 0.3);
    },
    spawn() { this.tone(300, 0.15, 'sine', 0.08, 900); },
    blip() { this.tone(660, 0.07, 'square', 0.06, 990); },
    fanfare() {
      if (!this.ctx) return;
      const t = this.now();
      [[523, 0], [659, 0.12], [784, 0.24], [1046, 0.36], [784, 0.54], [1046, 0.66], [1318, 0.8]].forEach(([f, d]) => {
        this.tone(f, 0.35, 'square', 0.07, 0, t + d);
        this.tone(f / 2, 0.35, 'triangle', 0.1, 0, t + d);
      });
    },
    // ── Music: Am – F – C – G, 16th-note grid; the arp jumps an octave when gravity flips ──
    schedule() {
      if (!this.ctx) return;
      const STEP = 60 / 124 / 4;
      while (this.next < this.ctx.currentTime + 0.12) {
        this.playStep(this.step, this.next);
        this.next += STEP;
        this.step = (this.step + 1) % 64;
      }
    },
    playStep(s, t) {
      const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
      const bar = Math.floor(s / 16), i = s % 16;
      const roots = [45, 41, 48, 43];
      const chords = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]];
      const root = roots[bar], chord = chords[bar], m = this.music;
      if (i === 0 || i === 8 || (bar === 3 && i === 14)) this.tone(150, 0.18, 'sine', 0.5, 40, t, m);
      if (i === 4 || i === 12) this.hiss(0.14, 0.22, 'bandpass', 1800, t, m);
      if (i % 2 === 0) this.hiss(0.03, 0.06, 'highpass', 8000, t, m);
      if ([0, 3, 6, 8, 10, 11, 14].includes(i)) this.tone(mtof(root + (i === 11 || i === 14 ? 12 : 0)), 0.12, 'sawtooth', 0.08, 0, t, m);
      if (i % 2 === 0) {
        const n = chord[[0, 1, 2, 1, 0, 2, 1, 2][i / 2]] + (this.gravity === -1 ? 24 : 12);
        this.tone(mtof(n), 0.11, 'square', 0.035, 0, t, m);
      }
      if (i === 0) chord.forEach(n => this.tone(mtof(n), 1.9, 'triangle', 0.025, 0, t, m));
    },
  };

  // ═════════════════ Input ═════════════════
  const held = new Set();
  let flipQueued = false;
  const touch = { active: false, left: false, right: false, ids: new Map() };
  const LEFT_KEYS = ['ArrowLeft', 'KeyA'], RIGHT_KEYS = ['ArrowRight', 'KeyD'];
  const FLIP_KEYS = ['Space', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'KeyZ', 'KeyX', 'KeyJ', 'KeyK'];
  const BLOCK = new Set([...LEFT_KEYS, ...RIGHT_KEYS, ...FLIP_KEYS, 'Enter']);

  window.addEventListener('keydown', e => {
    Sound.init();
    if (BLOCK.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    onPress(e.code);
  });
  window.addEventListener('keyup', e => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  function inputDir() {
    const l = LEFT_KEYS.some(k => held.has(k)) || touch.left;
    const r = RIGHT_KEYS.some(k => held.has(k)) || touch.right;
    return (r ? 1 : 0) - (l ? 1 : 0);
  }

  function touchZone(t) {
    const rect = canvas.getBoundingClientRect();
    const x = (t.clientX - rect.left) / rect.width;
    if (x < 0.17) return 'left';
    if (x < 0.34) return 'right';
    if (x > 0.55) return 'flip';
    return 'none';
  }
  function refreshTouch() {
    touch.left = [...touch.ids.values()].includes('left');
    touch.right = [...touch.ids.values()].includes('right');
  }
  canvas.addEventListener('touchstart', e => {
    e.preventDefault();
    Sound.init();
    touch.active = true;
    for (const t of e.changedTouches) {
      const z = touchZone(t);
      touch.ids.set(t.identifier, z);
      if (state === 'menu' || state === 'win') onPress('Enter');
      else if (z === 'flip') onPress('Space');
    }
    refreshTouch();
  }, { passive: false });
  canvas.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) if (touch.ids.get(t.identifier) !== 'flip') touch.ids.set(t.identifier, touchZone(t));
    refreshTouch();
  }, { passive: false });
  const endTouch = e => { for (const t of e.changedTouches) touch.ids.delete(t.identifier); refreshTouch(); };
  canvas.addEventListener('touchend', endTouch);
  canvas.addEventListener('touchcancel', endTouch);
  canvas.addEventListener('mousedown', () => { Sound.init(); canvas.focus(); if (state === 'menu' || state === 'win') onPress('Enter'); });

  function onPress(code) {
    if (code === 'KeyM') { Sound.toggleMute(); return; }
    if (transition) return;
    if (state === 'menu') {
      if (code === 'Enter' || code === 'Space') { Sound.blip(); startGame(); }
      return;
    }
    if (state === 'win') {
      if ((code === 'Enter' || code === 'Space') && winTimer > 60) { Sound.blip(); goTo(() => { state = 'menu'; }); }
      return;
    }
    if (code === 'KeyP' || code === 'Escape') { paused = !paused; Sound.blip(); return; }
    if (paused) {
      if (code === 'Enter' || code === 'Space') { paused = false; Sound.blip(); }
      if (code === 'KeyQ') { paused = false; goTo(() => { state = 'menu'; }); }
      return;
    }
    if (FLIP_KEYS.includes(code)) flipQueued = true;
    if (code === 'KeyR' && state === 'play') killPlayer(true);
  }

  // ═════════════════ Game state ═════════════════
  let state = 'menu', paused = false;
  let levelIndex = 0, lvl = parseLevel(LEVELS[0]), player = newPlayer(lvl);
  let deaths = 0, timer = 0, tick = 0, deadTimer = 0, clearTimer = 0, introTimer = 0, winTimer = 0, hitstop = 0;
  let menuG = 1, mix = 0, shake = 0, flash = 0, flashColor = WHITE, glitch = 0;
  let layers = null, transition = null, finalStats = null;
  const collected = new Set();
  const particles = [], popups = [], trail = [];
  const vis = { rot: 0, sx: 1, sy: 1, blink: 0 };
  const TOTAL_SHARDS = LEVELS.reduce((n, l) => n + l.map.join('').split('*').length - 1, 0);
  const BEST_KEY = 'shift-gameoff2026-best';
  let best = null;
  try { best = JSON.parse(localStorage.getItem(BEST_KEY) || 'null'); } catch (e) { best = null; }

  function gravityNow() { return state === 'menu' || state === 'win' ? menuG : player.g; }

  function loadLevel(i) {
    levelIndex = i;
    lvl = parseLevel(LEVELS[i]);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (lvl.grid[r][c] === '*' && collected.has(`${i}:${c},${r}`)) lvl.grid[r][c] = '.';
    }
    layers = [buildLayer(lvl, CYAN), buildLayer(lvl, MAGENTA)];
    player = newPlayer(lvl);
    vis.rot = 0; vis.sx = 1; vis.sy = 1;
    trail.length = 0; particles.length = 0;
    state = 'play'; introTimer = 170;
    Sound.gravity = 1;
    spawnBurst();
  }

  function startGame() {
    deaths = 0; timer = 0; collected.clear(); finalStats = null;
    goTo(() => loadLevel(0));
  }

  function goTo(mid) {
    const fx = state === 'play' || state === 'clear' ? player.x + PW / 2 : W / 2;
    const fy = state === 'play' || state === 'clear' ? player.y + PH / 2 : H / 2;
    transition = { t: 0, phase: 'in', mid, fx, fy };
  }

  function levelShards(i) { return LEVELS[i].map.join('').split('*').length - 1; }

  function killPlayer(manual = false) {
    if (state !== 'play') return;
    deaths++;
    state = 'dead'; deadTimer = manual ? 22 : 48;
    hitstop = manual ? 0 : 5;
    const cx = player.x + PW / 2, cy = player.y + PH / 2;
    for (let i = 0; i < (manual ? 16 : 46); i++) {
      const a = rand(0, Math.PI * 2), s = rand(1, manual ? 4 : 9);
      particles.push({ x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(30, 60), max: 60, size: rand(2, 6), color: Math.random() < 0.5 ? RED : WHITE, grav: 0.15 * player.g, drag: 0.94, spin: rand(-0.3, 0.3), rot: 0 });
    }
    if (!manual) {
      shake = 13; flash = 0.45; flashColor = RED; glitch = 16;
      Sound.death();
    } else Sound.blip();
    trail.length = 0;
  }

  function spawnBurst() {
    const cx = player.x + PW / 2, cy = player.y + PH / 2;
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      particles.push({ x: cx + Math.cos(a) * 40, y: cy + Math.sin(a) * 40, vx: -Math.cos(a) * 2.2, vy: -Math.sin(a) * 2.2, life: 18, max: 18, size: 3, color: CYAN, grav: 0, drag: 1, spin: 0, rot: 0 });
    }
  }

  // ═════════════════ Static tile layer (pre-rendered per level & accent) ═════════════════
  function buildLayer(L, accent) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const solid = (c, r) => isSolidChar(L.grid, c, r);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!solid(c, r) || c < 0) continue;
      const x = c * T, y = r * T;
      const exposed = !solid(c, r - 1) || !solid(c, r + 1) || !solid(c - 1, r) || !solid(c + 1, r);
      if (exposed) {
        const gr = g.createLinearGradient(x, y, x, y + T);
        gr.addColorStop(0, '#1d2452'); gr.addColorStop(1, '#141938');
        g.fillStyle = gr;
      } else g.fillStyle = '#0c0f24';
      g.fillRect(x, y, T, T);
      g.fillStyle = exposed ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.025)';
      g.fillRect(x + 13, y + 13, 4, 4);
    }
    // glowing edges on exposed faces
    g.save();
    g.shadowColor = rgba(accent, 0.9); g.shadowBlur = 14;
    g.strokeStyle = rgba(accent, 0.95); g.lineWidth = 2.5; g.lineCap = 'square';
    g.beginPath();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!solid(c, r)) continue;
      const x = c * T, y = r * T;
      if (!solid(c, r - 1)) { g.moveTo(x, y + 1.25); g.lineTo(x + T, y + 1.25); }
      if (!solid(c, r + 1)) { g.moveTo(x, y + T - 1.25); g.lineTo(x + T, y + T - 1.25); }
      if (!solid(c - 1, r)) { g.moveTo(x + 1.25, y); g.lineTo(x + 1.25, y + T); }
      if (!solid(c + 1, r)) { g.moveTo(x + T - 1.25, y); g.lineTo(x + T - 1.25, y + T); }
    }
    g.stroke();
    g.restore();
    // spikes
    g.save();
    g.shadowColor = rgba(RED, 0.9); g.shadowBlur = 12;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (L.grid[r][c] !== '^') continue;
      const ang = { up: 0, down: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 }[L.spikeDir[r][c]];
      g.save();
      g.translate(c * T + T / 2, r * T + T / 2);
      g.rotate(ang);
      const gr = g.createLinearGradient(0, T / 2, 0, -2);
      gr.addColorStop(0, '#b3123a'); gr.addColorStop(1, '#ff8fa8');
      g.fillStyle = gr;
      g.beginPath();
      for (let k = 0; k < 2; k++) {
        const bx = -T / 2 + 1 + k * 14;
        g.moveTo(bx, T / 2); g.lineTo(bx + 7, -1); g.lineTo(bx + 14, T / 2);
      }
      g.fill();
      g.restore();
    }
    g.restore();
    return cv;
  }

  // ═════════════════ Background ═════════════════
  const stars = Array.from({ length: 140 }, () => ({ x: rand(0, W), y: rand(0, H), z: rand(0.2, 1), tw: rand(0, 6.28) }));
  const shapes = Array.from({ length: 9 }, (_, i) => ({ x: rand(0, W), y: rand(0, H), s: rand(40, 140), z: rand(0.15, 0.5), rot: rand(0, 6.28), vr: rand(-0.004, 0.004), kind: i % 3 }));
  let starVel = 1;

  const vignette = (() => {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(0,0,0,0.09)';
    for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
    return cv;
  })();

  function updateBackground() {
    starVel += (gravityNow() * 1.2 - starVel) * 0.04;
    for (const s of stars) {
      s.y += starVel * s.z * 1.6 + 0.0;
      if (s.y > H + 10) { s.y = -10; s.x = rand(0, W); }
      if (s.y < -10) { s.y = H + 10; s.x = rand(0, W); }
    }
    for (const s of shapes) {
      s.y += starVel * s.z * 0.8; s.rot += s.vr * (1 + Math.abs(starVel - gravityNow() * 1.2) * 6);
      if (s.y > H + 160) { s.y = -160; s.x = rand(0, W); }
      if (s.y < -160) { s.y = H + 160; s.x = rand(0, W); }
    }
  }

  function drawBackground(accent) {
    const top = mixRgb([8, 14, 38], [30, 8, 36], mix), bot = mixRgb([14, 6, 30], [6, 14, 34], mix);
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, rgba(top)); gr.addColorStop(1, rgba(bot));
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);

    // nebulae
    const n1x = W * 0.25 + Math.sin(tick * 0.003) * 80, n1y = H * 0.35 + Math.cos(tick * 0.004) * 50;
    const n2x = W * 0.78 + Math.cos(tick * 0.0025) * 90, n2y = H * 0.65 + Math.sin(tick * 0.0035) * 60;
    for (const [x, y, c, r] of [[n1x, n1y, accent, 360], [n2x, n2y, mixRgb(MAGENTA, CYAN, mix), 300]]) {
      const ng = ctx.createRadialGradient(x, y, 0, x, y, r);
      ng.addColorStop(0, rgba(c, 0.13)); ng.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = ng; ctx.fillRect(0, 0, W, H);
    }

    // drifting geometry
    ctx.save();
    ctx.lineWidth = 1.5;
    for (const s of shapes) {
      ctx.save();
      ctx.translate(s.x, s.y); ctx.rotate(s.rot);
      ctx.strokeStyle = rgba(accent, 0.05 + s.z * 0.12);
      ctx.beginPath();
      if (s.kind === 0) ctx.rect(-s.s / 2, -s.s / 2, s.s, s.s);
      else if (s.kind === 1) { for (let k = 0; k < 3; k++) { const a = k * 2.094 - 1.5708; ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * s.s / 2, Math.sin(a) * s.s / 2); } ctx.closePath(); }
      else ctx.arc(0, 0, s.s / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // stars (streak when gravity shifts)
    const streak = Math.abs(starVel) * 2 + Math.abs(starVel - gravityNow() * 1.2) * 18;
    ctx.save();
    ctx.lineCap = 'round';
    for (const s of stars) {
      const a = (0.35 + 0.65 * s.z) * (0.7 + 0.3 * Math.sin(tick * 0.05 + s.tw));
      ctx.strokeStyle = rgba(s.z > 0.8 ? accent : WHITE, a);
      ctx.lineWidth = s.z * 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x, s.y - Math.sign(starVel) * (streak * s.z + 0.5));
      ctx.stroke();
    }
    ctx.restore();

    // faint grid
    ctx.strokeStyle = rgba(accent, 0.035); ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += T) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = 0; y <= H; y += T) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();
  }

  // ═════════════════ Update ═════════════════
  function emitFlip(p) {
    const cx = p.x + PW / 2;
    const sy = p.g === -1 ? p.y + PH : p.y; // the surface we just left
    const c = p.g === -1 ? MAGENTA : CYAN;
    for (let i = 0; i < 18; i++) {
      particles.push({ x: cx + rand(-10, 10), y: sy, vx: rand(-4, 4), vy: rand(0.5, 3) * -p.g, life: rand(18, 34), max: 34, size: rand(2, 4), color: c, grav: 0, drag: 0.9, spin: 0.2, rot: 0 });
    }
    // shockwave ring
    particles.push({ ring: true, x: cx, y: p.y + PH / 2, r: 6, life: 22, max: 22, color: c });
  }

  function update() {
    tick++;
    updateBackground();

    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i];
      if (q.ring) { q.r += 5; }
      else {
        q.vx *= q.drag; q.vy = q.vy * q.drag + q.grav;
        q.x += q.vx; q.y += q.vy; q.rot += q.spin;
      }
      if (--q.life <= 0) particles.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) { popups[i].y -= 0.6; if (--popups[i].life <= 0) popups.splice(i, 1); }
    shake *= 0.86; flash *= 0.88; glitch *= 0.85;
    if (introTimer > 0) introTimer--;

    if (transition) {
      const tr = transition;
      if (tr.phase === 'in') {
        tr.t += 0.05;
        if (tr.t >= 1) { tr.t = 1; tr.mid(); tr.phase = 'out'; tr.fx = state === 'play' ? player.x + PW / 2 : W / 2; tr.fy = state === 'play' ? player.y + PH / 2 : H / 2; }
      } else {
        tr.t -= 0.05;
        if (tr.t <= 0) transition = null;
      }
    }

    if (state === 'menu') {
      if (tick % 200 === 0) { menuG = -menuG; glitch = 10; }
    }
    if (state === 'win') {
      winTimer++;
      if (tick % 240 === 0) menuG = -menuG;
      if (winTimer % 8 === 0) {
        const c = [CYAN, MAGENTA, GOLD][Math.floor(Math.random() * 3)];
        const x = rand(0, W);
        for (let i = 0; i < 14; i++) {
          const a = rand(0, Math.PI * 2), s = rand(1, 4);
          particles.push({ x, y: rand(60, H * 0.5), vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(40, 70), max: 70, size: rand(2, 4), color: c, grav: 0.04, drag: 0.97, spin: 0.1, rot: 0 });
        }
      }
    }

    mix += ((gravityNow() === 1 ? 0 : 1) - mix) * 0.12;

    if (paused || transition && transition.phase === 'in') { flipQueued = false; return; }
    if (hitstop > 0) { hitstop--; return; }

    if (state === 'play') {
      timer++;
      const p = player;
      const ev = stepPlayer(p, { dir: inputDir(), flip: flipQueued }, lvl);
      flipQueued = false;
      if (ev.flipped) {
        Sound.flip(p.g);
        emitFlip(p);
        vis.sx = 0.7; vis.sy = 1.35;
        flash = 0.12; flashColor = p.g === -1 ? MAGENTA : CYAN; glitch = Math.max(glitch, 7); shake = Math.max(shake, 3);
      }
      if (ev.landed > 4) {
        vis.sx = 1 + Math.min(0.45, ev.landed / 28); vis.sy = 1 - Math.min(0.35, ev.landed / 36);
        const fy = p.g === 1 ? p.y + PH : p.y;
        for (let i = 0; i < 8; i++) particles.push({ x: p.x + PW / 2 + rand(-8, 8), y: fy, vx: rand(-2.5, 2.5), vy: rand(-1, 0) * p.g, life: rand(12, 22), max: 22, size: rand(2, 3), color: WHITE, grav: 0, drag: 0.9, spin: 0, rot: 0 });
        if (ev.landed > 11) shake = Math.max(shake, 3);
        Sound.land(ev.landed);
      }
      for (const [c, r] of ev.shards) {
        lvl.grid[r][c] = '.';
        collected.add(`${levelIndex}:${c},${r}`);
        Sound.shard();
        const x = c * T + T / 2, y = r * T + T / 2;
        for (let i = 0; i < 26; i++) {
          const a = rand(0, Math.PI * 2), s = rand(1, 5);
          particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(20, 40), max: 40, size: rand(2, 4), color: Math.random() < 0.5 ? GOLD : WHITE, grav: 0, drag: 0.92, spin: 0.2, rot: 0 });
        }
        particles.push({ ring: true, x, y, r: 4, life: 20, max: 20, color: GOLD });
        popups.push({ x, y: y - 10, text: '◆ SHARD', life: 60, color: GOLD });
        flash = 0.1; flashColor = GOLD;
      }
      if (!p.grounded && tick % 2 === 0) trail.push({ x: p.x, y: p.y, rot: vis.rot, life: 14 });
      if (ev.dead) killPlayer();
      else if (ev.exit) {
        state = 'clear'; clearTimer = 55;
        Sound.exit();
        flash = 0.3; flashColor = GOLD; shake = 5;
        const ex = lvl.exits[0];
        for (let i = 0; i < 40; i++) {
          const a = rand(0, Math.PI * 2), s = rand(2, 7);
          particles.push({ x: ex.c * T + T / 2, y: ex.r * T + T / 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(30, 50), max: 50, size: rand(2, 5), color: Math.random() < 0.5 ? GOLD : WHITE, grav: 0, drag: 0.93, spin: 0.2, rot: 0 });
        }
      }
    } else if (state === 'dead') {
      timer++;
      if (--deadTimer <= 0) {
        player = newPlayer(lvl);
        vis.rot = 0; vis.sx = 1.4; vis.sy = 0.6;
        Sound.gravity = 1;
        state = 'play';
        spawnBurst(); Sound.spawn();
      }
    } else if (state === 'clear') {
      if (--clearTimer === 0) {
        goTo(() => {
          if (levelIndex + 1 < LEVELS.length) loadLevel(levelIndex + 1);
          else finishGame();
        });
      }
    }

    for (let i = trail.length - 1; i >= 0; i--) if (--trail[i].life <= 0) trail.splice(i, 1);
    const targetRot = player.g === 1 ? 0 : Math.PI;
    vis.rot += (targetRot - vis.rot) * 0.2;
    vis.sx += (1 - vis.sx) * 0.18; vis.sy += (1 - vis.sy) * 0.18;
  }

  function finishGame() {
    state = 'win'; winTimer = 0; menuG = 1;
    const stats = { time: timer, deaths, shards: collected.size };
    let rank = 'C';
    if (deaths <= 40) rank = 'B';
    if (deaths <= 15) rank = 'A';
    if (deaths <= 6 && collected.size === TOTAL_SHARDS) rank = 'S';
    stats.rank = rank;
    stats.newBest = !best || timer < best.time;
    if (stats.newBest) {
      best = { time: timer, deaths, shards: collected.size };
      try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) { /* storage unavailable */ }
    }
    finalStats = stats;
    Sound.fanfare();
  }

  // ═════════════════ Render ═════════════════
  function fmtTime(frames) {
    const s = frames / 60, m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`;
  }

  function splitText(text, x, y, size, off, font = TITLE_FONT, align = 'center') {
    ctx.save();
    ctx.font = `${size}px ${font}`;
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgba(CYAN, 0.85); ctx.fillText(text, x - off, y);
    ctx.fillStyle = rgba(MAGENTA, 0.85); ctx.fillText(text, x + off, y);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#fff'; ctx.fillText(text, x, y);
    ctx.restore();
  }

  function text(str, x, y, size, color = '#fff', align = 'center', font = FONT, weight = '600') {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function drawExit(e, accentBoost) {
    const x = e.c * T + T / 2, y = e.r * T + T / 2;
    const pulse = 1 + Math.sin(tick * 0.08) * 0.08 + accentBoost;
    ctx.save();
    ctx.translate(x, y);
    const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, 46 * pulse);
    gl.addColorStop(0, rgba(GOLD, 0.55)); gl.addColorStop(1, rgba(GOLD, 0));
    ctx.fillStyle = gl; ctx.fillRect(-60, -60, 120, 120);
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate(tick * 0.03 * (i % 2 ? -1 : 1) * (i + 1) * 0.6);
      const s = (24 - i * 7) * pulse;
      ctx.strokeStyle = rgba(GOLD, 0.95 - i * 0.2);
      ctx.strokeRect(-s / 2, -s / 2, s, s);
      ctx.restore();
    }
    ctx.fillStyle = '#fff';
    ctx.shadowColor = rgba(GOLD); ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(0, 0, 3.5 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (tick % 6 === 0 && state === 'play') {
      const a = rand(0, Math.PI * 2);
      particles.push({ x: x + Math.cos(a) * 34, y: y + Math.sin(a) * 34, vx: -Math.cos(a) * 1.4, vy: -Math.sin(a) * 1.4, life: 24, max: 24, size: 2, color: GOLD, grav: 0, drag: 1, spin: 0, rot: 0 });
    }
  }

  function drawShard(c, r) {
    const x = c * T + T / 2, y = r * T + T / 2 + Math.sin(tick * 0.08 + c) * 3;
    const sx = Math.max(0.15, Math.abs(Math.cos(tick * 0.05 + r)));
    ctx.save();
    ctx.translate(x, y);
    const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
    gl.addColorStop(0, rgba(GOLD, 0.4)); gl.addColorStop(1, rgba(GOLD, 0));
    ctx.fillStyle = gl; ctx.fillRect(-30, -30, 60, 60);
    ctx.scale(sx, 1);
    const g = ctx.createLinearGradient(0, -10, 0, 10);
    g.addColorStop(0, '#fff'); g.addColorStop(1, rgba(GOLD));
    ctx.fillStyle = g;
    ctx.shadowColor = rgba(GOLD); ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 0); ctx.lineTo(0, 10); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawPlayer(accent) {
    const p = player;
    // afterimages
    ctx.save();
    for (const t of trail) {
      ctx.save();
      ctx.translate(t.x + PW / 2, t.y + PH / 2); ctx.rotate(t.rot);
      ctx.strokeStyle = rgba(accent, (t.life / 14) * 0.5); ctx.lineWidth = 2;
      rr(ctx, -PW / 2, -PH / 2, PW, PH, 5); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    let scale = 1;
    if (state === 'clear') scale = Math.max(0, clearTimer / 55);
    const cx = p.x + PW / 2, cy = p.y + PH / 2;
    ctx.save();
    if (state === 'clear') {
      const e = lvl.exits[0], k = 1 - scale;
      ctx.translate(cx + (e.c * T + T / 2 - cx) * k, cy + (e.r * T + T / 2 - cy) * k);
      ctx.rotate(k * 8);
    } else ctx.translate(cx, cy);
    ctx.rotate(vis.rot);
    ctx.scale(vis.sx * scale, vis.sy * scale);

    ctx.shadowColor = rgba(accent); ctx.shadowBlur = 22;
    const body = ctx.createLinearGradient(0, -PH / 2, 0, PH / 2);
    body.addColorStop(0, '#ffffff'); body.addColorStop(1, rgba(mixRgb(WHITE, accent, 0.35)));
    ctx.fillStyle = body;
    rr(ctx, -PW / 2, -PH / 2, PW, PH, 5); ctx.fill();
    ctx.shadowBlur = 0;
    // visor
    ctx.fillStyle = '#0b0e22';
    rr(ctx, -PW / 2 + 3, -PH / 2 + 5, PW - 6, 9, 3); ctx.fill();
    // eyes
    const look = p.facing * (Math.cos(vis.rot) >= 0 ? 1 : -1);
    const blink = (tick % 210) < 7 ? 1 : 5;
    ctx.fillStyle = rgba(accent);
    ctx.shadowColor = rgba(accent); ctx.shadowBlur = 8;
    ctx.fillRect(-5 + look * 2 - 1.5, -PH / 2 + 9.5 - blink / 2, 3, blink);
    ctx.fillRect(3 + look * 2 - 1.5, -PH / 2 + 9.5 - blink / 2, 3, blink);
    ctx.shadowBlur = 0;
    // belt stripe
    ctx.fillStyle = rgba(accent, 0.8);
    ctx.fillRect(-PW / 2 + 3, PH / 2 - 7, PW - 6, 2);
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const q of particles) {
      const a = Math.max(0, q.life / q.max);
      if (q.ring) {
        ctx.strokeStyle = rgba(q.color, a * 0.8); ctx.lineWidth = 3 * a + 0.5;
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.stroke();
        continue;
      }
      ctx.fillStyle = rgba(q.color, a);
      ctx.save();
      ctx.translate(q.x, q.y); ctx.rotate(q.rot);
      const s = q.size * (0.5 + a * 0.5);
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.restore();
    }
    ctx.restore();
  }

  function pill(x, y, w, h) {
    ctx.fillStyle = 'rgba(5,7,18,0.6)';
    rr(ctx, x, y, w, h, h / 2); ctx.fill();
  }

  function drawHUD(accent) {
    // level name
    pill(6, 3, 270, 24);
    text(`${String(levelIndex + 1).padStart(2, '0')}/${String(LEVELS.length).padStart(2, '0')}`, 18, 15, 12, rgba(accent), 'left', MONO, '700');
    text(lvl.name, 66, 15, 13, '#fff', 'left', FONT, '800');

    // stats
    const got = [...collected].filter(k => k.startsWith(levelIndex + ':')).length;
    pill(W - 336, 3, 330, 24);
    text(`⏱ ${fmtTime(timer)}`, W - 320, 15, 13, '#fff', 'left', MONO, '700');
    text(`✖ ${deaths}`, W - 186, 15, 13, rgba(RED), 'left', MONO, '700');
    text(`◆ ${got}/${levelShards(levelIndex)}`, W - 116, 15, 13, rgba(GOLD), 'left', MONO, '700');
    text(Sound.muted ? '🔇' : '🔊', W - 36, 15, 12, '#fff', 'left');

    // gravity arrow
    ctx.save();
    ctx.translate(W / 2, 15);
    ctx.rotate(mix * Math.PI);
    ctx.fillStyle = rgba(accent); ctx.shadowColor = rgba(accent); ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.moveTo(-8, -5); ctx.lineTo(8, -5); ctx.lineTo(0, 7); ctx.closePath(); ctx.fill();
    ctx.restore();

    // hint
    ctx.font = `600 13px ${FONT}`;
    const hw = ctx.measureText(lvl.hint).width + 32;
    pill(W / 2 - hw / 2, H - 27, hw, 24);
    text(lvl.hint, W / 2, H - 15, 13, 'rgba(230,236,255,0.9)');

    if (touch.active) drawTouchButtons(accent);
  }

  function drawTouchButtons(accent) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#fff';
    const by = H - 90;
    for (const [x, dir] of [[70, -1], [210, 1]]) {
      ctx.beginPath(); ctx.arc(x, by, 44, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.globalAlpha = 0.9; ctx.fillStyle = '#0b0e22';
      ctx.beginPath(); ctx.moveTo(x + dir * 14, by); ctx.lineTo(x - dir * 10, by - 16); ctx.lineTo(x - dir * 10, by + 16); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = rgba(accent);
    ctx.beginPath(); ctx.arc(W - 100, by, 54, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.95;
    text('SHIFT', W - 100, by, 18, '#0b0e22', 'center', FONT, '900');
    ctx.restore();
  }

  function drawIntro() {
    if (introTimer <= 0) return;
    const t = introTimer;
    const a = Math.min(1, (170 - t) / 15, t / 25);
    const slide = (1 - Math.min(1, (170 - t) / 18)) * -120;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(5,7,18,0.55)';
    ctx.fillRect(0, H / 2 - 62, W, 124);
    ctx.fillStyle = rgba(mixRgb(CYAN, MAGENTA, mix), 0.9);
    ctx.fillRect(0, H / 2 - 62, W, 2); ctx.fillRect(0, H / 2 + 60, W, 2);
    text(`LEVEL ${levelIndex + 1}`, W / 2 + slide, H / 2 - 30, 18, rgba(mixRgb(CYAN, MAGENTA, mix)), 'center', MONO, '700');
    splitText(lvl.name, W / 2 - slide, H / 2 + 14, 56, 3 + Math.max(0, (t - 140) / 6));
    ctx.restore();
  }

  function drawMenu(accent) {
    ctx.fillStyle = 'rgba(4,5,14,0.35)'; ctx.fillRect(0, 0, W, H);
    const bob = Math.sin(tick * 0.03) * 6;
    const g = tick % 200 < 10 ? 10 : 0;
    // title with RGB split; flips on each gravity shift
    ctx.save();
    ctx.translate(W / 2, 175 + bob);
    ctx.scale(1, Math.cos(mix * Math.PI) || 0.001);
    splitText('SHIFT', 0, 0, 170, 4 + g + Math.sin(tick * 0.1) * 1.5);
    ctx.restore();

    text('gravity is just a suggestion', W / 2, 285, 20, rgba(accent), 'center', FONT, '600');

    if (Math.floor(tick / 30) % 2 === 0) {
      text(touch.active ? 'TAP TO START' : 'PRESS SPACE TO START', W / 2, 355, 26, '#fff', 'center', FONT, '900');
    }
    text('← → / A D  move     ·     SPACE / W / ↑  shift gravity     ·     R  restart     ·     P  pause     ·     M  mute', W / 2, 415, 14, 'rgba(220,226,255,0.75)');
    if (best) text(`BEST  ${fmtTime(best.time)}   ✖ ${best.deaths}   ◆ ${best.shards}/${TOTAL_SHARDS}`, W / 2, 452, 15, rgba(GOLD), 'center', MONO, '700');
    text('GitHub Game Off 2026  ·  theme: SHIFT', W / 2, H - 28, 13, 'rgba(200,206,240,0.55)');
  }

  function drawWin(accent) {
    ctx.fillStyle = 'rgba(4,5,14,0.45)'; ctx.fillRect(0, 0, W, H);
    const s = finalStats;
    const k = Math.min(1, winTimer / 90);
    splitText('REALITY SHIFTED', W / 2, 105, 78, 3 + Math.sin(tick * 0.1) * 2);
    text('You beat every level. The universe is still upside down.', W / 2, 165, 18, rgba(accent));

    const rows = [
      ['TIME', fmtTime(Math.floor(s.time * k)), '#fff'],
      ['DEATHS', String(Math.floor(s.deaths * k)), rgba(RED)],
      ['SHARDS', `${Math.round(s.shards * k)} / ${TOTAL_SHARDS}`, rgba(GOLD)],
    ];
    rows.forEach(([label, val, col], i) => {
      const y = 230 + i * 46;
      text(label, W / 2 - 170, y, 18, 'rgba(210,216,250,0.75)', 'left', MONO, '700');
      text(val, W / 2 + 60, y, 26, col, 'right', MONO, '800');
    });

    if (winTimer > 90) {
      const pop = Math.min(1, (winTimer - 90) / 12);
      ctx.save();
      ctx.translate(W / 2 + 200, 276);
      ctx.scale(2.2 - pop * 1.2, 2.2 - pop * 1.2);
      ctx.globalAlpha = pop;
      const rc = { S: GOLD, A: CYAN, B: MAGENTA, C: WHITE }[s.rank];
      ctx.shadowColor = rgba(rc); ctx.shadowBlur = 30;
      text(s.rank, 0, 0, 110, rgba(rc), 'center', TITLE_FONT, '400');
      ctx.restore();
      text('RANK', W / 2 + 200, 350, 14, 'rgba(210,216,250,0.7)', 'center', MONO, '700');
    }
    if (s.newBest && winTimer > 110) text('★ NEW BEST TIME ★', W / 2, 395, 20, rgba(GOLD), 'center', FONT, '900');
    if (winTimer > 60 && Math.floor(tick / 30) % 2 === 0) text(touch.active ? 'TAP TO CONTINUE' : 'PRESS ENTER TO CONTINUE', W / 2, 455, 20, '#fff', 'center', FONT, '800');
    if (s.rank !== 'S' && winTimer > 110) text('Rank S: collect every ◆ with 6 deaths or fewer', W / 2, 495, 13, 'rgba(200,206,240,0.55)');
  }

  function drawPause() {
    ctx.fillStyle = 'rgba(4,5,14,0.7)'; ctx.fillRect(0, 0, W, H);
    splitText('PAUSED', W / 2, H / 2 - 40, 80, 3);
    text('SPACE / ENTER resume     ·     Q quit to menu     ·     M mute', W / 2, H / 2 + 30, 16, 'rgba(220,226,255,0.85)');
  }

  function drawTransition(accent) {
    if (!transition) return;
    const e = transition.t;
    const ease = e * e * (3 - 2 * e);
    const r = (1 - ease) * 1150;
    ctx.save();
    ctx.fillStyle = '#05060d';
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.arc(transition.fx, transition.fy, Math.max(0.1, r), 0, Math.PI * 2);
    ctx.fill('evenodd');
    if (r > 1) {
      ctx.strokeStyle = rgba(accent, 0.9); ctx.lineWidth = 3;
      ctx.shadowColor = rgba(accent); ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(transition.fx, transition.fy, r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    const accent = mixRgb(CYAN, MAGENTA, mix);
    drawBackground(accent);

    if (state === 'play' || state === 'dead' || state === 'clear') {
      ctx.save();
      if (shake > 0.3) ctx.translate(rand(-shake, shake), rand(-shake, shake));
      ctx.globalAlpha = 1 - mix; ctx.drawImage(layers[0], 0, 0);
      ctx.globalAlpha = mix; ctx.drawImage(layers[1], 0, 0);
      ctx.globalAlpha = 1;
      for (const e of lvl.exits) drawExit(e, state === 'clear' ? (55 - clearTimer) / 40 : 0);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (lvl.grid[r][c] === '*') drawShard(c, r);
      drawParticles();
      if (state !== 'dead') drawPlayer(accent);
      for (const pu of popups) {
        ctx.globalAlpha = Math.min(1, pu.life / 20);
        text(pu.text, pu.x, pu.y, 14, rgba(pu.color), 'center', FONT, '800');
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      drawHUD(accent);
      drawIntro();
    } else {
      ctx.save();
      if (shake > 0.3) ctx.translate(rand(-shake, shake), rand(-shake, shake));
      drawParticles();
      ctx.restore();
      if (state === 'menu') drawMenu(accent);
      else if (state === 'win') drawWin(accent);
    }

    if (paused) drawPause();

    if (flash > 0.01) { ctx.fillStyle = rgba(flashColor, flash); ctx.fillRect(0, 0, W, H); }

    if (glitch > 0.6) {
      const n = Math.ceil(glitch / 4);
      for (let i = 0; i < n; i++) {
        const y = rand(0, H), h = rand(3, 22), dx = rand(-glitch, glitch) * 2;
        ctx.drawImage(canvas, 0, y, W, h, dx, y, W, h);
      }
    }

    ctx.drawImage(vignette, 0, 0);
    drawTransition(accent);
  }

  // ═════════════════ Main loop (fixed 60 Hz) ═════════════════
  let last = performance.now(), acc = 0;
  const STEP_MS = 1000 / 60;
  function frame(now) {
    acc += Math.min(100, now - last);
    last = now;
    while (acc >= STEP_MS) { update(); acc -= STEP_MS; }
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Dev shortcut: index.html#level=5 jumps straight into a level.
  const jump = location.hash.match(/level=(\d+)/);
  if (jump) loadLevel(Math.min(LEVELS.length, Math.max(1, +jump[1])) - 1);

  // Tooling hooks (trailer capture). Only exposed when the host page opts in.
  if (window.__SHIFT_DEV) {
    window.__shift = {
      Sound,
      loadLevel(i) { loadLevel(i); introTimer = 0; },
      finish(frames, d) {
        timer = frames; deaths = d;
        LEVELS.forEach((l, i) => l.map.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '*') collected.add(`${i}:${c},${r}`); })));
        finishGame();
      },
      get state() { return state; },
    };
  }
}
