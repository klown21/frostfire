// rescue-render.js - canvas drawing for the rescue slice: one 2.5D snow map with the plow,
// the cleared trail, people, crates, the camp and the heater. The camera follows the plow.
// This file only reads the state from rescue.js and draws it; no game rules live here.

import { RESCUE } from './rescue.js';

const VIEW_W = 185; // world units across the canvas width
const DEPTH = 0.8; // vertical squash of the oblique view (1 = top-down)
const LAYER_SCALE = 2; // trail layer pixels per world unit

const SKINS = {
  skin_ember: { glow: '255,150,70', top: '#173a62', mid: '#122b4e', low: '#17375c' },
  skin_aurora: { glow: '120,255,200', top: '#0f4a4c', mid: '#102c44', low: '#143a52' },
  skin_polar: { glow: '150,205,255', top: '#1d4676', mid: '#132a4e', low: '#193862' },
};

const VEHICLES = {
  vehicle_snowcat: { body: '#e07a2f', dark: '#8a4416', trim: '#ffd08a', halfW: 7, cab: 5 },
  vehicle_husky: { body: '#b98552', dark: '#6a4526', trim: '#ffe1b0', halfW: 6, cab: 4 },
  vehicle_crawler: { body: '#54748c', dark: '#2c4257', trim: '#ffb84a', halfW: 9, cab: 6 },
};

const PEOPLE_SPOTS = [
  [70, 120],
  [176, 64],
  [300, 84],
  [372, 160],
  [104, 224],
  [346, 290],
];
const CRATE_SPOTS = [
  [246, 150],
  [74, 300],
  [384, 92],
  [160, 170],
];

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildDecor() {
  const rnd = lcg(20261230);
  const spots = [...PEOPLE_SPOTS, ...CRATE_SPOTS, [RESCUE.campX, RESCUE.campY - 64]];
  const out = [];
  let tries = 0;
  while (out.length < 46 && tries++ < 5000) {
    const x = 12 + rnd() * (RESCUE.worldW - 24);
    const y = 12 + rnd() * (RESCUE.worldH - 24);
    if (Math.hypot(x - RESCUE.campX, y - RESCUE.campY) < 64) continue;
    if (spots.some((s) => Math.hypot(s[0] - x, s[1] - y) < 22)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 24)) continue;
    const r = rnd();
    out.push({
      x,
      y,
      size: 0.8 + rnd() * 0.65,
      kind: r < 0.66 ? 'pine' : r < 0.86 ? 'rock' : 'mound',
      seed: rnd() * 6.28,
    });
  }
  return out;
}

function buildFlakes() {
  const rnd = lcg(987654321);
  const out = [];
  for (let i = 0; i < 70; i++) {
    out.push({ x: rnd(), y: rnd(), r: 0.6 + rnd() * 1.6, sp: 0.03 + rnd() * 0.06, dr: (rnd() - 0.5) * 0.04, ph: rnd() * 6.28 });
  }
  return out;
}

function mix(a, b, t) {
  const pa = a.match(/\d+/g).map(Number);
  const pb = b.match(/\d+/g).map(Number);
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * Math.max(0, Math.min(1, t))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export function createRescueRenderer() {
  const decor = buildDecor();
  const flakes = buildFlakes();
  let cam = { x: RESCUE.campX, y: RESCUE.campY - 70 };
  let camReady = false;
  const view = { w: 0, h: 0, scale: 1, depth: DEPTH };
  let layer = null;

  function ensureLayer(run) {
    if (layer && layer.run === run) return layer;
    const c = document.createElement('canvas');
    c.width = RESCUE.worldW * LAYER_SCALE;
    c.height = RESCUE.worldH * LAYER_SCALE;
    layer = { run, canvas: c, ctx: c.getContext('2d'), drawn: new Uint8Array(run.trail.cells.length) };
    return layer;
  }

  function stampTrail(run) {
    const l = ensureLayer(run);
    const cells = run.trail.cells;
    const cell = run.trail.cell;
    const ctx = l.ctx;
    let changed = false;
    for (let i = 0; i < cells.length; i++) {
      if (!cells[i] || l.drawn[i]) continue;
      l.drawn[i] = 1;
      changed = true;
      const col = i % run.trail.cols;
      const row = Math.floor(i / run.trail.cols);
      const x = (col + 0.5) * cell * LAYER_SCALE;
      const y = (row + 0.5) * cell * LAYER_SCALE;
      ctx.fillStyle = 'rgba(118,158,202,0.5)';
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = 'rgba(186,214,242,0.42)';
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, 6.283);
      ctx.fill();
    }
    return changed;
  }

  /** Screen (CSS px) -> world point, using the last camera. */
  function toWorld(px, py) {
    return {
      x: cam.x + (px - view.w / 2) / view.scale,
      y: cam.y + (py - view.h / 2) / (view.scale * view.depth),
    };
  }

  function drawPine(ctx, o, sx, sy, s, time) {
    const k = s * view.scale;
    const sway = Math.sin(time * 1.3 + o.seed) * 0.8 * k;
    // shadow
    ctx.fillStyle = 'rgba(4,12,26,0.4)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 13 * k, 5 * k, 0, 0, 6.283);
    ctx.fill();
    // trunk
    ctx.fillStyle = '#4a3426';
    ctx.fillRect(sx - 1.6 * k, sy - 9 * k, 3.2 * k, 9 * k);
    // three canopy tiers
    const tiers = [
      { y: -8, w: 13, h: 12, c: '#1d4b57' },
      { y: -16, w: 10.5, h: 12, c: '#225a66' },
      { y: -24, w: 7.5, h: 11, c: '#2a6c78' },
    ];
    for (const t of tiers) {
      ctx.fillStyle = t.c;
      ctx.beginPath();
      ctx.moveTo(sx + sway * (0.3 + -t.y / 30), sy + t.y * k);
      ctx.lineTo(sx - t.w * k, sy + (t.y + t.h) * k);
      ctx.lineTo(sx + t.w * k, sy + (t.y + t.h) * k);
      ctx.closePath();
      ctx.fill();
      // snow cap on the upper edge
      ctx.fillStyle = 'rgba(228,242,255,0.92)';
      ctx.beginPath();
      ctx.moveTo(sx + sway * (0.3 + -t.y / 30), sy + t.y * k);
      ctx.lineTo(sx - t.w * 0.55 * k, sy + (t.y + t.h * 0.55) * k);
      ctx.lineTo(sx - t.w * 0.2 * k, sy + (t.y + t.h * 0.42) * k);
      ctx.lineTo(sx + t.w * 0.2 * k, sy + (t.y + t.h * 0.5) * k);
      ctx.lineTo(sx + t.w * 0.55 * k, sy + (t.y + t.h * 0.55) * k);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawDecor(ctx, o, sx, sy, time) {
    const k = o.size * view.scale;
    if (o.kind === 'pine') {
      drawPine(ctx, o, sx, sy, o.size, time);
    } else if (o.kind === 'rock') {
      ctx.fillStyle = 'rgba(4,12,26,0.35)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 11 * k, 4 * k, 0, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = '#5d6f86';
      ctx.beginPath();
      ctx.moveTo(sx - 10 * k, sy);
      ctx.lineTo(sx - 6 * k, sy - 9 * k);
      ctx.lineTo(sx + 2 * k, sy - 11 * k);
      ctx.lineTo(sx + 9 * k, sy - 5 * k);
      ctx.lineTo(sx + 10 * k, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(228,242,255,0.9)';
      ctx.beginPath();
      ctx.moveTo(sx - 6 * k, sy - 9 * k);
      ctx.lineTo(sx + 2 * k, sy - 11 * k);
      ctx.lineTo(sx + 9 * k, sy - 5 * k);
      ctx.lineTo(sx + 3 * k, sy - 6 * k);
      ctx.lineTo(sx - 3 * k, sy - 5 * k);
      ctx.closePath();
      ctx.fill();
    } else {
      // snow mound
      ctx.fillStyle = 'rgba(18,44,74,0.45)';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 2 * k, 14 * k, 7 * k, 0, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = 'rgba(176,206,234,0.55)';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 5 * k, 12 * k, 6 * k, 0, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = 'rgba(232,244,255,0.75)';
      ctx.beginPath();
      ctx.ellipse(sx - 3 * k, sy - 7 * k, 6 * k, 2.6 * k, 0, 0, 6.283);
      ctx.fill();
    }
  }

  function drawCrate(ctx, crate, sx, sy, s, time) {
    const k = s * view.scale;
    const color = crate.kind === 'wood' ? '#b5793e' : crate.kind === 'food' ? '#c0563f' : '#3f9cc4';
    const dark = crate.kind === 'wood' ? '#7a4c20' : crate.kind === 'food' ? '#7f3324' : '#24627e';
    ctx.fillStyle = 'rgba(4,12,26,0.4)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 9 * k, 3.6 * k, 0, 0, 6.283);
    ctx.fill();
    const bob = Math.sin(time * 2.2 + crate.id) * 0.8 * k;
    const w = 16 * k;
    const h = 13 * k;
    ctx.fillStyle = dark;
    ctx.fillRect(sx - w / 2, sy - h + bob, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(sx - w / 2 + 1.4 * k, sy - h + bob - 1.4 * k, w - 2.8 * k, h - 2 * k);
    ctx.strokeStyle = 'rgba(255,235,200,0.55)';
    ctx.lineWidth = 1.2 * k;
    ctx.strokeRect(sx - w / 2 + 1.4 * k, sy - h + bob - 1.4 * k, w - 2.8 * k, h - 2 * k);
    // snow dusting on top
    ctx.fillStyle = 'rgba(232,244,255,0.9)';
    ctx.fillRect(sx - w / 2 + 1 * k, sy - h + bob - 2.4 * k, w - 2 * k, 2.6 * k);
    // kind mark
    ctx.fillStyle = '#fff6e0';
    if (crate.kind === 'medicine') {
      ctx.fillRect(sx - 1.4 * k, sy - h * 0.66 + bob, 2.8 * k, 7 * k);
      ctx.fillRect(sx - 4.6 * k, sy - h * 0.5 + bob, 9.2 * k, 2.8 * k);
    } else if (crate.kind === 'food') {
      ctx.beginPath();
      ctx.arc(sx, sy - h * 0.48 + bob, 3.2 * k, 0, 6.283);
      ctx.fill();
    } else {
      ctx.fillRect(sx - 5 * k, sy - h * 0.55 + bob, 10 * k, 2.2 * k);
      ctx.fillRect(sx - 5 * k, sy - h * 0.34 + bob, 10 * k, 2.2 * k);
    }
    // glow ring so crates are easy to find
    const pulse = 0.45 + 0.25 * Math.sin(time * 3 + crate.id);
    ctx.strokeStyle = `rgba(255,220,140,${pulse.toFixed(3)})`;
    ctx.lineWidth = 1.4 * k;
    ctx.beginPath();
    ctx.ellipse(sx, sy - 1 * k, 13 * k, 7 * k, 0, 0, 6.283);
    ctx.stroke();
  }

  function drawPerson(ctx, person, sx, sy, s, time) {
    const k = s * view.scale;
    if (person.state === 'riding' || person.state === 'delivered') return;
    const warm = person.warmth / 100;
    const frozen = person.state === 'frozen';
    const rescued = person.state === 'rescued';
    ctx.fillStyle = 'rgba(4,12,26,0.4)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 8 * k, 3.2 * k, 0, 0, 6.283);
    ctx.fill();

    // cold shiver: waiting people shake, frozen people are still
    const shiver = frozen || rescued ? 0 : Math.sin(time * 36 + person.id * 2.1) * (1.2 - warm) * 1.1 * k;
    const bob = rescued ? Math.sin(time * 3 + person.id) * 0.6 * k : 0;
    const px = sx + shiver;
    const py = sy + bob;

    // coat: cyan when cold, orange when warm
    const coat = frozen ? '#a9c9e6' : rescued ? '#ff9a4a' : mix('rgb(127,212,255)', 'rgb(255,150,74)', warm);
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.moveTo(px - 6 * k, py - 2 * k);
    ctx.quadraticCurveTo(px - 6.5 * k, py - 15 * k, px, py - 17 * k);
    ctx.quadraticCurveTo(px + 6.5 * k, py - 15 * k, px + 6 * k, py - 2 * k);
    ctx.closePath();
    ctx.fill();
    // head and hood
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath();
    ctx.arc(px, py - 19 * k, 4.6 * k, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = frozen ? '#c9def2' : rescued ? '#c24f1e' : '#2f6d9c';
    ctx.beginPath();
    ctx.arc(px, py - 20 * k, 5.2 * k, Math.PI, 6.283);
    ctx.fill();
    // scarf
    ctx.fillStyle = rescued ? '#ffe08a' : '#e9f4ff';
    ctx.fillRect(px - 5 * k, py - 15 * k, 10 * k, 2.2 * k);

    if (frozen) {
      // ice block
      ctx.fillStyle = 'rgba(190,232,255,0.55)';
      ctx.fillRect(px - 8 * k, py - 26 * k, 16 * k, 26 * k);
      ctx.strokeStyle = 'rgba(240,250,255,0.9)';
      ctx.lineWidth = 1.2 * k;
      ctx.strokeRect(px - 8 * k, py - 26 * k, 16 * k, 26 * k);
    } else if (rescued) {
      // steam puffs of warmth
      for (let i = 0; i < 2; i++) {
        const t = (time * 0.9 + i * 0.5 + person.id * 0.17) % 1;
        ctx.fillStyle = `rgba(255,225,180,${(0.55 * (1 - t)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px + (i ? 4 : -4) * k, py - 26 * k - t * 12 * k, (2 + t * 2) * k, 0, 6.283);
        ctx.fill();
      }
      // warm glow under the person
      ctx.fillStyle = 'rgba(255,170,80,0.18)';
      ctx.beginPath();
      ctx.ellipse(px, py, 12 * k, 5 * k, 0, 0, 6.283);
      ctx.fill();
    } else {
      // warmth bar and a pulsing ring: this person needs help
      const bw = 13 * k;
      ctx.fillStyle = 'rgba(6,18,36,0.75)';
      ctx.fillRect(px - bw / 2, py - 32 * k, bw, 3 * k);
      ctx.fillStyle = warm > 0.5 ? '#ffd84a' : warm > 0.25 ? '#ff9a4a' : '#7fd4ff';
      ctx.fillRect(px - bw / 2, py - 32 * k, bw * warm, 3 * k);
      const pulse = 0.35 + 0.25 * Math.sin(time * 3.4 + person.id);
      ctx.strokeStyle = `rgba(255,206,140,${pulse.toFixed(3)})`;
      ctx.lineWidth = 1.4 * k;
      ctx.beginPath();
      ctx.ellipse(px, py - 2 * k, 12 * k, 6 * k, 0, 0, 6.283);
      ctx.stroke();
    }
  }

  function drawCamp(ctx, run, time, skin, s) {
    const p0 = project(RESCUE.campX, RESCUE.campY, s);
    const k = s * view.scale;
    // warm light pool on the snow
    const R = (run.heater ? 80 : 62) * view.scale;
    const g = ctx.createRadialGradient(p0.x, p0.y - 8 * k, 3 * k, p0.x, p0.y - 8 * k, R);
    g.addColorStop(0, `rgba(${skin.glow},0.4)`);
    g.addColorStop(0.35, `rgba(${skin.glow},0.2)`);
    g.addColorStop(0.7, `rgba(${skin.glow},0.07)`);
    g.addColorStop(1, `rgba(${skin.glow},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p0.x, p0.y - 8 * k, R, R * view.depth * 1.05, 0, 0, 6.283);
    ctx.fill();

    // trampled camp ground
    ctx.fillStyle = 'rgba(150,185,220,0.35)';
    ctx.beginPath();
    ctx.ellipse(p0.x, p0.y, 40 * k, 40 * k * view.depth, 0, 0, 6.283);
    ctx.fill();

    // tent on the left
    const tx = p0.x - 31 * k;
    const ty = p0.y - 6 * k;
    ctx.fillStyle = 'rgba(4,12,26,0.4)';
    ctx.beginPath();
    ctx.ellipse(tx, ty + 2 * k, 20 * k, 6 * k, 0, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = skin === SKINS.skin_aurora ? '#2b6b6f' : skin === SKINS.skin_polar ? '#3c6ea6' : '#8a3f2c';
    ctx.beginPath();
    ctx.moveTo(tx, ty - 34 * k);
    ctx.lineTo(tx - 20 * k, ty);
    ctx.lineTo(tx + 20 * k, ty);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(232,244,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(tx, ty - 34 * k);
    ctx.lineTo(tx - 9 * k, ty - 17 * k);
    ctx.lineTo(tx - 3 * k, ty - 21 * k);
    ctx.lineTo(tx + 4 * k, ty - 15 * k);
    ctx.lineTo(tx + 9 * k, ty - 17 * k);
    ctx.closePath();
    ctx.fill();
    // glowing door
    ctx.fillStyle = 'rgba(255,196,96,0.95)';
    ctx.beginPath();
    ctx.moveTo(tx, ty - 13 * k);
    ctx.lineTo(tx - 6 * k, ty);
    ctx.lineTo(tx + 6 * k, ty);
    ctx.closePath();
    ctx.fill();
    // flag pole
    ctx.strokeStyle = '#c9d8ea';
    ctx.lineWidth = 1.6 * k;
    ctx.beginPath();
    ctx.moveTo(tx, ty - 34 * k);
    ctx.lineTo(tx, ty - 46 * k);
    ctx.stroke();
    ctx.fillStyle = '#ffb84a';
    ctx.beginPath();
    ctx.moveTo(tx, ty - 46 * k);
    ctx.lineTo(tx + 11 * k, ty - 43 * k);
    ctx.lineTo(tx, ty - 40 * k);
    ctx.closePath();
    ctx.fill();

    // supply stack beside the tent: one small box per delivered crate
    for (let i = 0; i < run.cratesDelivered; i++) {
      const bx = p0.x - 58 * k + (i % 2) * 11 * k;
      const by = p0.y - 2 * k - Math.floor(i / 2) * 9 * k;
      ctx.fillStyle = i < 3 ? '#7a4c20' : '#5d3a18';
      ctx.fillRect(bx, by - 9 * k, 10 * k, 9 * k);
      ctx.fillStyle = i === 1 ? '#c0563f' : i === 2 ? '#3f9cc4' : '#b5793e';
      ctx.fillRect(bx + 1 * k, by - 8 * k, 8 * k, 6.5 * k);
    }

    // campfire
    const fx = p0.x;
    const fy = p0.y + 4 * k;
    ctx.fillStyle = 'rgba(40,24,14,0.8)';
    ctx.beginPath();
    ctx.ellipse(fx, fy, 9 * k, 3.4 * k, 0, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = '#5a3a22';
    ctx.lineWidth = 2.4 * k;
    ctx.beginPath();
    ctx.moveTo(fx - 7 * k, fy);
    ctx.lineTo(fx + 7 * k, fy - 2 * k);
    ctx.moveTo(fx - 6 * k, fy - 2 * k);
    ctx.lineTo(fx + 6 * k, fy);
    ctx.stroke();
    drawFlame(ctx, fx, fy, 1, time, k, skin.glow);
    // sparks
    for (let i = 0; i < 4; i++) {
      const t = (time * 0.7 + i * 0.27) % 1;
      ctx.fillStyle = `rgba(255,200,110,${(0.8 * (1 - t)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(fx + Math.sin(t * 9 + i) * 7 * k, fy - 8 * k - t * 26 * k, 1.4 * k, 0, 6.283);
      ctx.fill();
    }

    // heater pad on the right: built after three crates arrive
    const hx = p0.x + 38 * k;
    const hy = p0.y + 2 * k;
    if (run.heater) {
      ctx.fillStyle = 'rgba(4,12,26,0.4)';
      ctx.beginPath();
      ctx.ellipse(hx, hy, 12 * k, 4 * k, 0, 0, 6.283);
      ctx.fill();
      // barrel
      ctx.fillStyle = '#3d556b';
      ctx.fillRect(hx - 8 * k, hy - 20 * k, 16 * k, 20 * k);
      ctx.fillStyle = '#5e7d96';
      ctx.fillRect(hx - 8 * k, hy - 20 * k, 6 * k, 20 * k);
      ctx.fillStyle = '#243748';
      ctx.fillRect(hx - 8 * k, hy - 13 * k, 16 * k, 2 * k);
      ctx.fillRect(hx - 8 * k, hy - 5 * k, 16 * k, 2 * k);
      ctx.fillStyle = '#ffd84a';
      for (let i = 0; i < 3; i++) ctx.fillRect(hx - 5 * k + i * 4 * k, hy - 9 * k, 2.2 * k, 3.2 * k);
      // vent pipe and flame on top
      ctx.fillStyle = '#6f8ea6';
      ctx.fillRect(hx - 2.4 * k, hy - 27 * k, 4.8 * k, 8 * k);
      drawFlame(ctx, hx, hy - 27 * k, 0.75, time + 1.3, k, skin.glow);
      const pulse = 0.5 + 0.2 * Math.sin(time * 5);
      ctx.strokeStyle = `rgba(255,196,96,${pulse.toFixed(3)})`;
      ctx.lineWidth = 1.6 * k;
      ctx.beginPath();
      ctx.ellipse(hx, hy, 16 * k, 7 * k, 0, 0, 6.283);
      ctx.stroke();
    } else {
      // dashed build spot: how many crates have arrived
      ctx.strokeStyle = 'rgba(255,216,120,0.5)';
      ctx.lineWidth = 1.4 * k;
      ctx.setLineDash([4 * k, 3 * k]);
      ctx.beginPath();
      ctx.ellipse(hx, hy, 15 * k, 7 * k, 0, 0, 6.283);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < RESCUE.heaterCrates; i++) {
        ctx.fillStyle = i < run.cratesDelivered ? '#ffd84a' : 'rgba(255,216,120,0.28)';
        ctx.beginPath();
        ctx.arc(hx - 8 * k + i * 8 * k, hy, 2.4 * k, 0, 6.283);
        ctx.fill();
      }
    }
  }

  function drawFlame(ctx, x, y, size, time, k, glow) {
    const f = Math.sin(time * 11) * 0.18 + Math.sin(time * 17.3) * 0.1;
    const h = (17 + f * 11) * size * k;
    const w = 8 * size * k;
    ctx.fillStyle = 'rgba(255,120,40,0.95)';
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x - w * 1.1, y - h * 0.55, x + f * w * 0.6, y - h);
    ctx.quadraticCurveTo(x + w * 1.1, y - h * 0.55, x + w, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,206,96,0.95)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.52, y);
    ctx.quadraticCurveTo(x - w * 0.6, y - h * 0.4, x + f * w * 0.4, y - h * 0.68);
    ctx.quadraticCurveTo(x + w * 0.6, y - h * 0.4, x + w * 0.52, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(${glow},0.5)`;
    ctx.beginPath();
    ctx.arc(x, y - h * 0.35, 15 * size * k, 0, 6.283);
    ctx.fill();
  }

  function drawPlow(ctx, run, time, cosmetics, s) {
    const p = run.plow;
    const k = s * view.scale;
    const c = VEHICLES[cosmetics.vehicle] || VEHICLES.vehicle_snowcat;
    const pos = project(p.x, p.y, s);
    const ang = Math.atan2(Math.sin(p.heading) * view.depth, Math.cos(p.heading));

    // headlights ahead of the plow
    if (p.speed > 2) {
      const lx = Math.cos(p.heading) * 46;
      const ly = Math.sin(p.heading) * 46;
      const lp = project(p.x + lx, p.y + ly, s);
      const g = ctx.createRadialGradient(lp.x, lp.y, 2 * k, lp.x, lp.y, 56 * k * view.depth + 20 * k);
      g.addColorStop(0, 'rgba(255,240,190,0.30)');
      g.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(lp.x, lp.y, 52 * k, 52 * k * view.depth, 0, 0, 6.283);
      ctx.fill();
    }

    // shadow under the vehicle
    ctx.fillStyle = 'rgba(3,10,22,0.45)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 2 * k, 20 * k, 8 * k, 0, 0, 6.283);
    ctx.fill();

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(ang);
    ctx.scale(k, k);

    const husky = cosmetics.vehicle === 'vehicle_husky';

    if (husky) {
      // sled runners
      ctx.strokeStyle = '#8fd4ff';
      ctx.lineWidth = 1.4;
      for (const sy of [-6, 6]) {
        ctx.beginPath();
        ctx.moveTo(-14, sy);
        ctx.lineTo(12, sy);
        ctx.quadraticCurveTo(17, sy, 17, sy - 3.5);
        ctx.stroke();
      }
      for (const sx of [-8, 0, 7]) {
        ctx.beginPath();
        ctx.moveTo(sx, -6);
        ctx.lineTo(sx, 6);
        ctx.stroke();
      }
      // basket
      ctx.fillStyle = '#6b4528';
      ctx.beginPath();
      ctx.roundRect(-12, -6, 18, 12, 2.5);
      ctx.fill();
      ctx.fillStyle = c.body;
      ctx.beginPath();
      ctx.roundRect(-10.5, -4.8, 15, 9.6, 2);
      ctx.fill();
      // two dogs pulling ahead, legs pump with time
      const pump = Math.sin(time * 16) * 2.2;
      for (const dy of [-5, 5]) {
        ctx.fillStyle = '#e8eef5';
        ctx.beginPath();
        ctx.ellipse(21, dy + Math.sin(time * 16 + dy) * 0.8, 6.5, 3.2, 0, 0, 6.283);
        ctx.fill();
        ctx.fillStyle = '#c7d3df';
        ctx.beginPath();
        ctx.arc(27, dy - 1.4, 2.8, 0, 6.283);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(24, dy - 3.4);
        ctx.lineTo(25, dy - 6);
        ctx.lineTo(26.2, dy - 3.6);
        ctx.fill();
        ctx.strokeStyle = '#e8eef5';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(18, dy + 1.5);
        ctx.lineTo(18 + pump, dy + 5.5);
        ctx.moveTo(23, dy + 1.5);
        ctx.lineTo(23 - pump, dy + 5.5);
        ctx.moveTo(16, dy - 1);
        ctx.lineTo(13, dy - 4 - Math.sin(time * 12) * 1.5);
        ctx.stroke();
      }
      // small plow blade on the front of the sled
      ctx.fillStyle = '#c9d8ea';
      ctx.beginPath();
      ctx.moveTo(11, -9);
      ctx.quadraticCurveTo(16, 0, 11, 9);
      ctx.lineTo(8, 8);
      ctx.quadraticCurveTo(12, 0, 8, -8);
      ctx.closePath();
      ctx.fill();
    } else {
      // tracks
      ctx.fillStyle = '#1b2c40';
      ctx.beginPath();
      ctx.roundRect(-15, -c.halfW - 2, 27, 4.4, 2);
      ctx.roundRect(-15, c.halfW - 2.4, 27, 4.4, 2);
      ctx.fill();
      ctx.fillStyle = '#31465e';
      const tread = (time * p.speed * 0.4) % 4;
      for (let i = -14; i < 11; i += 4) {
        const tx = i + (p.speed > 0.5 ? (Math.floor(time * 20) % 2) * 2 : 0);
        ctx.fillRect(tx, -c.halfW - 1.4, 1.6, 3.2);
        ctx.fillRect(tx, c.halfW - 2, 1.6, 3.2);
      }
      void tread;
      // chassis
      ctx.fillStyle = c.dark;
      ctx.beginPath();
      ctx.roundRect(-14, -c.halfW, 25, c.halfW * 2, 3);
      ctx.fill();
      ctx.fillStyle = c.body;
      ctx.beginPath();
      ctx.roundRect(-12.5, -c.halfW + 1.4, 22, c.halfW * 2 - 2.8, 2.6);
      ctx.fill();
      // cab
      ctx.fillStyle = '#16304e';
      ctx.beginPath();
      ctx.roundRect(-8, -c.cab, 13, c.cab * 2, 2.2);
      ctx.fill();
      ctx.fillStyle = '#7fd4ff';
      ctx.beginPath();
      ctx.roundRect(-6.2, -c.cab + 1.6, 9, c.cab * 2 - 3.2, 1.4);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(-5, -c.cab + 2);
      ctx.lineTo(-1, -c.cab + 2);
      ctx.lineTo(-4, c.cab - 2);
      ctx.lineTo(-6, c.cab - 2);
      ctx.closePath();
      ctx.fill();
      // beacon
      const blink = Math.sin(time * 7) > 0;
      ctx.fillStyle = blink ? '#ffd84a' : '#8a6a1e';
      ctx.beginPath();
      ctx.arc(-2, 0, 2.2, 0, 6.283);
      ctx.fill();
      // plow blade at the front
      ctx.fillStyle = c.trim;
      ctx.beginPath();
      ctx.moveTo(10, -c.halfW - 4);
      ctx.quadraticCurveTo(16.5, 0, 10, c.halfW + 4);
      ctx.lineTo(7, c.halfW + 2.6);
      ctx.quadraticCurveTo(12, 0, 7, -c.halfW - 2.6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,20,6,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // riders on the back: people sit behind the cab, crates stack on the rack
    const carriedPeople = p.carrying.people.map((id) => run.people.find((x) => x.id === id)).filter(Boolean);
    const carriedCrates = p.carrying.crates.map((id) => run.crates.find((x) => x.id === id)).filter(Boolean);
    for (let i = 0; i < carriedCrates.length; i++) {
      const cc = carriedCrates[i];
      ctx.fillStyle = cc.kind === 'wood' ? '#b5793e' : cc.kind === 'food' ? '#c0563f' : '#3f9cc4';
      const cx = -13 - i * 7;
      ctx.fillRect(cx, -5.5, 6, 11);
      ctx.strokeStyle = 'rgba(255,235,200,0.6)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(cx, -5.5, 6, 11);
    }
    for (let i = 0; i < carriedPeople.length; i++) {
      const px = -11 - i * 6.5;
      const py = 0;
      ctx.fillStyle = '#2f6d9c';
      ctx.beginPath();
      ctx.arc(px, py, 3.4, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = '#f2c9a0';
      ctx.beginPath();
      ctx.arc(px, py - 0.4, 2.1, 0, 6.283);
      ctx.fill();
    }

    ctx.restore();

    // snow spray at the blade when moving
    if (p.speed > 3) {
      const fx = p.x + Math.cos(p.heading) * 12;
      const fy = p.y + Math.sin(p.heading) * 12;
      for (let i = 0; i < 6; i++) {
        const t = (time * 3 + i / 6) % 1;
        const side = i % 2 ? 1 : -1;
        const wx = fx + Math.cos(p.heading + side * 1.1) * (6 + t * 14);
        const wy = fy + Math.sin(p.heading + side * 1.1) * (6 + t * 14);
        const sp = project(wx, wy, s);
        ctx.fillStyle = `rgba(232,244,255,${(0.75 * (1 - t)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y - t * 8 * k, (1.4 + t * 2) * k, 0, 6.283);
        ctx.fill();
      }
    }
  }

  let lastS = 0;
  function project(wx, wy, s) {
    return {
      x: (wx - cam.x) * s + view.w / 2,
      y: (wy - cam.y) * s * view.depth + view.h / 2,
    };
  }

  function render(ctx, run, time, cosmetics = {}) {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    const dpr = ctx.getTransform().a || 1;
    const cssW = w / dpr;
    const cssH = h / dpr;
    view.w = cssW;
    view.h = cssH;
    const scale = cssW / VIEW_W;
    view.scale = scale;
    view.depth = DEPTH;
    lastS = scale;

    const p = run.plow;
    // camera follows the plow with a small look-ahead in the driving direction
    const lead = 16 * Math.min(1, p.speed / RESCUE.speed);
    const tx = p.x + Math.cos(p.heading) * lead;
    const ty = p.y + Math.sin(p.heading) * lead - 10;

    const viewWorldW = cssW / scale;
    const viewWorldH = cssH / (scale * DEPTH);
    const clampCam = (v, span, size) => {
      if (span >= size) return size / 2;
      return Math.max(span / 2, Math.min(size - span / 2, v));
    };
    const targetX = clampCam(tx, viewWorldW, RESCUE.worldW);
    const targetY = clampCam(ty, viewWorldH, RESCUE.worldH);
    if (!camReady) {
      cam.x = targetX;
      cam.y = targetY;
      camReady = true;
    } else {
      cam.x += (targetX - cam.x) * 0.14;
      cam.y += (targetY - cam.y) * 0.14;
    }

    const skin = SKINS[cosmetics.skin] || SKINS.skin_ember;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // ground
    const bg = ctx.createLinearGradient(0, 0, 0, cssH);
    bg.addColorStop(0, skin.top);
    bg.addColorStop(0.5, skin.mid);
    bg.addColorStop(1, skin.low);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cssW, cssH);

    // aurora ribbons in the upper sky band
    for (let i = 0; i < 3; i++) {
      const y0 = cssH * (0.06 + i * 0.05) + Math.sin(time * 0.5 + i) * 8;
      const grad = ctx.createLinearGradient(0, y0 - 40, 0, y0 + 40);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, `rgba(${skin.glow},${0.10 - i * 0.02})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, y0 - 40);
      for (let x = 0; x <= cssW; x += 24) ctx.lineTo(x, y0 - 40 + Math.sin(x * 0.02 + time * 0.7 + i * 1.7) * 14);
      ctx.lineTo(cssW, y0 + 40);
      for (let x = cssW; x >= 0; x -= 24) ctx.lineTo(x, y0 + 40 + Math.sin(x * 0.02 - time * 0.5 + i) * 12);
      ctx.closePath();
      ctx.fill();
    }

    // snow field patches, fixed to the world
    const rnd = lcg(424242);
    for (let i = 0; i < 90; i++) {
      const wx = rnd() * RESCUE.worldW;
      const wy = rnd() * RESCUE.worldH;
      const rw = 10 + rnd() * 26;
      const sp = project(wx, wy, scale);
      if (sp.x < -60 || sp.x > cssW + 60 || sp.y < -40 || sp.y > cssH + 40) {
        rnd();
        rnd();
        continue;
      }
      const light = rnd();
      ctx.fillStyle = light > 0.5 ? 'rgba(150,186,222,0.14)' : 'rgba(8,24,46,0.16)';
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rw * scale, rw * scale * DEPTH * 0.5, 0, 0, 6.283);
      ctx.fill();
    }

    // the frozen pond in the south-west corner
    {
      const pond = project(62, 388, scale);
      ctx.fillStyle = 'rgba(120,180,224,0.30)';
      ctx.beginPath();
      ctx.ellipse(pond.x, pond.y, 54 * scale, 26 * scale * DEPTH, -0.15, 0, 6.283);
      ctx.fill();
      ctx.strokeStyle = 'rgba(214,236,255,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240,250,255,0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pond.x - 30 * scale, pond.y - 2 * scale);
      ctx.lineTo(pond.x - 4 * scale, pond.y - 14 * scale * DEPTH);
      ctx.lineTo(pond.x + 14 * scale, pond.y + 3 * scale * DEPTH);
      ctx.lineTo(pond.x + 34 * scale, pond.y - 6 * scale * DEPTH);
      ctx.stroke();
    }

    // cleared trail layer (world space, mapped onto the screen)
    stampTrail(run);
    if (layer) {
      const o = project(0, 0, scale);
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(layer.canvas, o.x, o.y, RESCUE.worldW * scale * LAYER_SCALE, RESCUE.worldH * scale * DEPTH * LAYER_SCALE);
      ctx.restore();
    }

    // y-sorted world objects: decor, crates, people, camp, plow
    const drawList = [];
    for (const o of decor) drawList.push({ y: o.y, draw: () => drawDecor(ctx, o, ...objPos(o.x, o.y), time) });
    for (const c of run.crates) {
      if (c.state !== 'ground') continue;
      drawList.push({ y: c.y, draw: () => {
        const sp = project(c.x, c.y, scale);
        drawCrate(ctx, c, sp.x, sp.y, scale, time);
      } });
    }
    for (const person of run.people) {
      if (person.state === 'riding' || person.state === 'delivered') continue;
      drawList.push({ y: person.y, draw: () => {
        const sp = project(person.x, person.y, scale);
        drawPerson(ctx, person, sp.x, sp.y, scale, time);
      } });
    }
    drawList.push({ y: RESCUE.campY + 1, draw: () => drawCamp(ctx, run, time, skin, scale) });
    // at the camp the plow is drawn in front of the tent and fire, so it never hides behind them
    const nearCamp = Math.hypot(p.x - RESCUE.campX, p.y - RESCUE.campY) < RESCUE.campRadius + 16;
    drawList.push({ y: nearCamp ? RESCUE.campY + 3 : p.y + 0.5, draw: () => drawPlow(ctx, run, time, cosmetics, scale) });
    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    // storm overlay when the timer runs low
    if (run.phase === 'running' || run.phase === 'ready') {
      const urgency = run.timer <= 20 ? 1 - run.timer / 20 : 0;
      const vg = ctx.createRadialGradient(cssW / 2, cssH / 2, Math.min(cssW, cssH) * 0.32, cssW / 2, cssH / 2, Math.max(cssW, cssH) * 0.75);
      vg.addColorStop(0, 'rgba(4,12,28,0)');
      vg.addColorStop(1, `rgba(4,12,28,${(0.55 + urgency * 0.3).toFixed(3)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, cssW, cssH);
      if (urgency > 0) {
        ctx.fillStyle = `rgba(120,170,230,${(urgency * 0.16).toFixed(3)})`;
        ctx.fillRect(0, 0, cssW, cssH);
      }
    }

    // snowfall
    const wind = 0.6 + (run.timer <= 20 ? 1.6 : 0);
    for (const f of flakes) {
      const fy = ((f.y + time * f.sp) % 1 + 1) % 1;
      const fx = ((f.x + time * f.dr * wind + Math.sin(time * 0.8 + f.ph) * 0.012) % 1 + 1) % 1;
      ctx.fillStyle = `rgba(235,245,255,${(0.35 + f.r * 0.2).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(fx * cssW, fy * cssH, f.r, 0, 6.283);
      ctx.fill();
    }

    ctx.restore();
  }

  function objPos(wx, wy) {
    const sp = project(wx, wy, lastS);
    return [sp.x, sp.y];
  }

  return {
    render,
    toWorld,
    reset() {
      camReady = false;
      layer = null;
    },
    get camera() {
      return cam;
    },
    get view() {
      return view;
    },
  };
}
