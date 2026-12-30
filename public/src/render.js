// render.js - all canvas drawing. Field coordinates are 100 x 155 units; the canvas
// transform scales them to device pixels, so every number here is in field units.

import { FIELD, FISH, fishPos, angleDiff } from './minigames.js';
import { PHASE } from './session.js';

const TAU = Math.PI * 2;
const W = FIELD.w;
const H = FIELD.h;

// ---------------------------------------------------------------- helpers

function lcg(seed) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

const STARS = (() => {
  const r = lcg(11);
  const out = [];
  for (let i = 0; i < 56; i++) {
    out.push({ x: r() * W, y: r() * 86, s: 0.3 + r() * 0.8, p: r() * TAU, sp: 0.6 + r() * 2 });
  }
  return out;
})();

const COATS = ['#e2603f', '#3f8ee2', '#e2b13f', '#8f5fd6'];
const HATS = ['#e2603f', '#3f8ee2', '#e2b13f', '#8f5fd6', '#3fb58a'];

/** Rounded rectangle path (no dependency on ctx.roundRect for older iOS). */
function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

function star4(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.34;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

// ---------------------------------------------------------------- sky and ground

function drawSky(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#050d22');
  g.addColorStop(0.45, '#0d2547');
  g.addColorStop(0.8, '#1b4c6e');
  g.addColorStop(1, '#2f6f8a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // aurora ribbons
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let k = 0; k < 2; k++) {
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const x = i * 5;
      const y =
        17 + k * 13 + Math.sin(i * 0.5 + t * (0.35 + k * 0.1) + k * 1.7) * 5 + Math.sin(i * 1.4 - t * 0.25 + k) * 1.8;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = k ? 'rgba(110,255,196,0.12)' : 'rgba(120,190,255,0.11)';
    ctx.lineWidth = k ? 8 : 11;
    ctx.stroke();
  }
  ctx.restore();

  // stars
  for (const st of STARS) {
    const a = 0.28 + 0.6 * (0.5 + 0.5 * Math.sin(t * st.sp + st.p));
    ctx.fillStyle = `rgba(220,236,255,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.s, 0, TAU);
    ctx.fill();
  }

  drawMoon(ctx, 80, 15, 6.2);
  drawMountains(ctx, 100);
}

function drawMoon(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 4.2);
  g.addColorStop(0, 'rgba(205,228,255,0.34)');
  g.addColorStop(1, 'rgba(205,228,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 4.2, 0, TAU);
  ctx.fill();

  ctx.fillStyle = '#f6f2d6';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(188,188,166,0.5)';
  ctx.beginPath();
  ctx.arc(x - r * 0.32, y - r * 0.18, r * 0.22, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + r * 0.36, y + r * 0.3, r * 0.15, 0, TAU);
  ctx.fill();
}

function peak(ctx, cx, baseY, w, h, color, snow) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - w, baseY);
  ctx.lineTo(cx, baseY - h);
  ctx.lineTo(cx + w, baseY);
  ctx.closePath();
  ctx.fill();
  if (!snow) return;
  const sh = h * 0.34;
  const sw = w * 0.36;
  ctx.fillStyle = 'rgba(218,236,255,0.82)';
  ctx.beginPath();
  ctx.moveTo(cx, baseY - h);
  ctx.lineTo(cx - sw, baseY - h + sh);
  ctx.lineTo(cx - sw * 0.3, baseY - h + sh * 0.72);
  ctx.lineTo(cx + sw * 0.2, baseY - h + sh * 1.18);
  ctx.lineTo(cx + sw, baseY - h + sh);
  ctx.closePath();
  ctx.fill();
}

function drawMountains(ctx, baseY) {
  peak(ctx, 10, baseY + 2, 26, 34, '#12294a', true);
  peak(ctx, 90, baseY + 2, 26, 32, '#12294a', true);
  peak(ctx, 46, baseY + 2, 22, 22, '#152f52', true);
  peak(ctx, -2, baseY + 6, 22, 15, '#0b1f3a', false);
  peak(ctx, 30, baseY + 6, 20, 13, '#0b1f3a', false);
  peak(ctx, 68, baseY + 6, 22, 17, '#0b1f3a', false);
  peak(ctx, 102, baseY + 6, 18, 12, '#0b1f3a', false);
}

function snowGround(ctx, topY, deep = '#a9c9e8') {
  const g = ctx.createLinearGradient(0, topY, 0, H);
  g.addColorStop(0, '#e6f1fc');
  g.addColorStop(0.5, '#c8def4');
  g.addColorStop(1, deep);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, H + 2);
  ctx.lineTo(0, topY + 3);
  for (let x = 0; x <= W; x += 4) {
    ctx.lineTo(x, topY + 3 + Math.sin(x * 0.11 + 0.6) * 2.4 + Math.sin(x * 0.31) * 0.9);
  }
  ctx.lineTo(W, H + 2);
  ctx.closePath();
  ctx.fill();
}

function crack(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

// ---------------------------------------------------------------- camp pieces

function drawPine(ctx, x, baseY, s = 1) {
  ctx.fillStyle = '#4a3423';
  ctx.fillRect(x - 1.4 * s, baseY - 8 * s, 2.8 * s, 8 * s);
  for (let i = 0; i < 3; i++) {
    const y = baseY - 8 * s - i * 7 * s;
    const w = (11 - i * 2.6) * s;
    ctx.fillStyle = i === 0 ? '#17473f' : '#1b5347';
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.lineTo(x, y - 12 * s);
    ctx.lineTo(x + w, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(235,246,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(x, y - 12 * s);
    ctx.lineTo(x - w * 0.45, y - 6 * s);
    ctx.lineTo(x - w * 0.15, y - 7.5 * s);
    ctx.lineTo(x + w * 0.2, y - 5.5 * s);
    ctx.lineTo(x + w * 0.5, y - 6.4 * s);
    ctx.closePath();
    ctx.fill();
  }
}

function drawTent(ctx, cx, baseY) {
  const hw = 21;
  const h = 40;
  ctx.fillStyle = 'rgba(60,100,140,0.25)';
  ellipse(ctx, cx + 2, baseY + 1, hw + 6, 4);

  ctx.fillStyle = '#b8502f';
  ctx.beginPath();
  ctx.moveTo(cx - hw, baseY);
  ctx.lineTo(cx, baseY - h);
  ctx.lineTo(cx + hw * 0.55, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8f3c22';
  ctx.beginPath();
  ctx.moveTo(cx + hw * 0.55, baseY);
  ctx.lineTo(cx, baseY - h);
  ctx.lineTo(cx + hw, baseY);
  ctx.closePath();
  ctx.fill();

  // door
  ctx.fillStyle = '#2a1510';
  ctx.beginPath();
  ctx.moveTo(cx - 7, baseY);
  ctx.lineTo(cx, baseY - 21);
  ctx.lineTo(cx + 4, baseY);
  ctx.closePath();
  ctx.fill();

  // snow on the roof edge
  ctx.fillStyle = '#eef6ff';
  ctx.beginPath();
  ctx.moveTo(cx, baseY - h);
  ctx.lineTo(cx - 8, baseY - h + 13);
  ctx.lineTo(cx - 3.5, baseY - h + 9.5);
  ctx.lineTo(cx + 0.5, baseY - h + 13.5);
  ctx.lineTo(cx + 5, baseY - h + 10.5);
  ctx.lineTo(cx + 9.5, baseY - h + 14.5);
  ctx.closePath();
  ctx.fill();

  // pole
  ctx.strokeStyle = '#3c2a22';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx, baseY - h);
  ctx.lineTo(cx, baseY - h - 5);
  ctx.stroke();
}

function flame(ctx, x, y, w, h, color, sway) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  ctx.bezierCurveTo(x - w, y - h * 0.5, x - w * 0.5 + sway, y - h * 0.7, x + sway, y - h);
  ctx.bezierCurveTo(x + w * 0.5 + sway, y - h * 0.7, x + w, y - h * 0.5, x + w, y);
  ctx.quadraticCurveTo(x, y + w * 0.65, x - w, y);
  ctx.closePath();
  ctx.fill();
}

function drawFire(ctx, x, y, fire, t) {
  const k = Math.max(0, Math.min(1, fire / 100));
  const power = 0.38 + 0.62 * k;

  const glow = ctx.createRadialGradient(x, y - 7, 2, x, y - 7, 36 * power);
  glow.addColorStop(0, `rgba(255,170,60,${(0.46 * (0.55 + power * 0.45)).toFixed(3)})`);
  glow.addColorStop(0.5, 'rgba(255,120,30,0.14)');
  glow.addColorStop(1, 'rgba(255,120,30,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y - 7, 36 * power, 0, TAU);
  ctx.fill();

  // logs
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.32);
  ctx.fillStyle = '#6b3f1d';
  rr(ctx, -11, -3, 22, 5.6, 2.6);
  ctx.fill();
  ctx.rotate(-0.64);
  ctx.fillStyle = '#7d4a22';
  rr(ctx, -11, -3, 22, 5.6, 2.6);
  ctx.fill();
  ctx.restore();

  // flames
  const sw = Math.sin(t * 9) * 1.8;
  const sw2 = Math.sin(t * 11 + 1) * 1.4;
  flame(ctx, x, y - 3, 8.6 * power, 27 * power, '#ff6a1a', sw);
  flame(ctx, x - 0.5, y - 3, 6 * power, 18.5 * power, '#ffb020', sw2);
  flame(ctx, x + 0.3, y - 3, 3.4 * power, 10 * power, '#fff0b0', sw * 0.6);

  // embers
  for (let i = 0; i < 7; i++) {
    const life = (t * (0.55 + 0.05 * i) + i * 0.37) % 1;
    const ex = x + Math.sin(i * 2.3 + t * 1.7) * 7 * life + (i - 3) * 1.2;
    const ey = y - 7 - life * 30 * power;
    ctx.fillStyle = `rgba(255,190,90,${((1 - life) * 0.9).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(ex, ey, 0.7 * (1 - life * 0.4), 0, TAU);
    ctx.fill();
  }
}

function drawPerson(ctx, x, y, coat, facing = 1) {
  ctx.fillStyle = 'rgba(60,100,140,0.25)';
  ellipse(ctx, x, y + 1.5, 9, 3);
  // body
  ctx.fillStyle = coat;
  rr(ctx, x - 5.8, y - 13, 11.6, 15, 5.2);
  ctx.fill();
  // scarf
  ctx.fillStyle = '#ffe08a';
  rr(ctx, x - 5.2, y - 14, 10.4, 2.3, 1.1);
  ctx.fill();
  // head
  ctx.fillStyle = '#f1c9a5';
  ctx.beginPath();
  ctx.arc(x, y - 18.2, 5.2, 0, TAU);
  ctx.fill();
  // beanie
  ctx.fillStyle = '#f4f8ff';
  ctx.beginPath();
  ctx.arc(x, y - 19.4, 5.5, Math.PI, TAU);
  ctx.fill();
  ctx.fillStyle = HATS[0];
  ctx.beginPath();
  ctx.arc(x, y - 25.2, 1.8, 0, TAU);
  ctx.fill();
  // eyes
  ctx.fillStyle = '#1b1b2a';
  ctx.beginPath();
  ctx.arc(x - 1.8 + facing * 0.7, y - 18.2, 0.62, 0, TAU);
  ctx.arc(x + 1.8 + facing * 0.7, y - 18.2, 0.62, 0, TAU);
  ctx.fill();
}

// ---------------------------------------------------------------- camp scene (title, dawn, game over)

function drawCampScene(ctx, camp, t) {
  drawSky(ctx, t);
  snowGround(ctx, 118);
  drawPine(ctx, 93, 124, 1.35);
  drawPine(ctx, 7, 122, 0.95);
  drawTent(ctx, 30, 124);

  const spots = [
    [45, 128, 1],
    [76, 129, -1],
    [49, 137, 1],
  ];
  for (let i = 0; i < Math.min(camp.crew, spots.length); i++) {
    drawPerson(ctx, spots[i][0], spots[i][1], COATS[i % COATS.length], spots[i][2]);
  }

  drawFire(ctx, 62, 131, camp.fire, t);

  // warm light on the snow when the fire is alive
  if (camp.fire > 0) {
    const g = ctx.createRadialGradient(62, 131, 2, 62, 131, 32);
    g.addColorStop(0, 'rgba(255,160,70,0.28)');
    g.addColorStop(1, 'rgba(255,160,70,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ellipse(ctx, 62, 131, 32, 12);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- chop scene

function drawChopScene(ctx, round, camp, t) {
  drawSky(ctx, t);
  snowGround(ctx, 138);
  drawPine(ctx, 7, 148, 1.3);
  drawPine(ctx, 94, 151, 1.5);
  for (const item of round.items) drawLog(ctx, item, t);
}

function drawLog(ctx, it, t) {
  const gold = it.type === 'gold';
  ctx.save();
  ctx.translate(it.x, it.y);
  ctx.rotate(it.rot + Math.sin(t * 3 + it.wob) * 0.12);

  if (gold) {
    ctx.shadowColor = '#ffd24a';
    ctx.shadowBlur = 14;
  }
  // body
  ctx.fillStyle = gold ? '#f3b31e' : '#8a5a2f';
  rr(ctx, -it.r * 0.9, -it.r * 0.52, it.r * 1.8, it.r * 1.04, 2.6);
  ctx.fill();
  ctx.shadowBlur = 0;

  // bark marks
  ctx.strokeStyle = gold ? 'rgba(120,70,0,0.45)' : 'rgba(50,28,10,0.5)';
  ctx.lineWidth = 0.7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-it.r * 0.45, -it.r * 0.32);
  ctx.lineTo(-it.r * 0.18, -it.r * 0.28);
  ctx.moveTo(-it.r * 0.36, it.r * 0.24);
  ctx.lineTo(0, it.r * 0.3);
  ctx.stroke();

  // cut end
  ctx.fillStyle = gold ? '#ffe38a' : '#e2b072';
  ctx.beginPath();
  ctx.ellipse(it.r * 0.86, 0, 2.4, it.r * 0.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = gold ? '#b97d0e' : '#9a6a3a';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(it.r * 0.86, 0, 1.2, it.r * 0.26, 0, 0, TAU);
  ctx.stroke();

  // snow cap
  ctx.fillStyle = 'rgba(240,248,255,0.95)';
  ctx.beginPath();
  ctx.ellipse(-it.r * 0.15, -it.r * 0.48, it.r * 0.52, 1.8, 0, Math.PI, TAU);
  ctx.fill();

  if (gold) {
    const a = 0.55 + 0.45 * Math.sin(t * 10 + it.wob);
    ctx.fillStyle = `rgba(255,250,205,${a.toFixed(3)})`;
    star4(ctx, -it.r * 0.25, -it.r * 0.05, 3);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- ice fish scene

function drawFishScene(ctx, round, camp, t) {
  drawSky(ctx, t);
  snowGround(ctx, 56);
  drawPine(ctx, 9, 60, 0.85);
  drawPine(ctx, 92, 61, 0.9);

  // frozen pond
  ctx.fillStyle = '#bfe2f6';
  ellipse(ctx, 50, 95, 46, 47);
  const lg = ctx.createRadialGradient(40, 72, 4, 50, 94, 54);
  lg.addColorStop(0, 'rgba(242,251,255,0.88)');
  lg.addColorStop(0.55, 'rgba(168,220,246,0.5)');
  lg.addColorStop(1, 'rgba(92,156,198,0.65)');
  ctx.fillStyle = lg;
  ellipse(ctx, 50, 95, 46, 47);

  // cracks on the ice
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 0.6;
  ctx.lineCap = 'round';
  crack(ctx, [[9, 84], [17, 88], [22, 82], [29, 86]]);
  crack(ctx, [[66, 130], [74, 124], [80, 128], [88, 119]]);
  crack(ctx, [[11, 116], [17, 120], [22, 116]]);
  crack(ctx, [[76, 62], [83, 66], [88, 62]]);

  // snow lip and dark water
  ctx.fillStyle = '#eef6ff';
  ctx.beginPath();
  ctx.arc(FISH.cx, FISH.cy, 35, 0, TAU);
  ctx.fill();
  const hg = ctx.createRadialGradient(FISH.cx, FISH.cy - 6, 3, FISH.cx, FISH.cy, 33);
  hg.addColorStop(0, '#0c2f4d');
  hg.addColorStop(1, '#04121f');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(FISH.cx, FISH.cy, 32, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(180,225,255,0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(FISH.cx, FISH.cy, 32, 0, TAU);
  ctx.stroke();

  // bubbles under the ice
  for (let i = 0; i < 6; i++) {
    const life = (t * 0.35 + i * 0.23) % 1;
    const bx = FISH.cx + (i - 2.5) * 7 + Math.sin(t * 2 + i) * 1.5;
    const by = FISH.cy + 26 - life * 52;
    ctx.fillStyle = `rgba(150,220,255,${((1 - life) * 0.4).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(bx, by, 0.9 + (i % 3) * 0.4, 0, TAU);
    ctx.fill();
  }

  // ring track
  ctx.strokeStyle = 'rgba(140,220,255,0.15)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(FISH.cx, FISH.cy, FISH.r, 0, TAU);
  ctx.stroke();

  // strike gate at the bottom of the ring
  const z = round.zoneHalf;
  const active = round.cooldown <= 0 && Math.abs(angleDiff(round.angle, FISH.zone)) <= z;
  const pulse = 0.68 + 0.32 * Math.sin(t * 6);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = active ? '#ffe066' : '#59e6ff';
  ctx.shadowBlur = active ? 14 : 8;
  const gateR = FISH.r + 3.4; // just outside the fish's ring, so the fish stays visible in the gate
  ctx.strokeStyle = active ? 'rgba(255,226,110,0.96)' : `rgba(110,235,255,${(0.5 + 0.34 * pulse).toFixed(3)})`;
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.arc(FISH.cx, FISH.cy, gateR, FISH.zone - z, FISH.zone + z);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1.2;
  for (const side of [-1, 1]) {
    const a = FISH.zone + side * z;
    ctx.beginPath();
    ctx.moveTo(FISH.cx + Math.cos(a) * (gateR - 4), FISH.cy + Math.sin(a) * (gateR - 4));
    ctx.lineTo(FISH.cx + Math.cos(a) * (gateR + 4), FISH.cy + Math.sin(a) * (gateR + 4));
    ctx.stroke();
  }
  ctx.restore();

  // TAP label under the gate (on the dark water, inside the hole)
  ctx.fillStyle = active ? '#ffe58a' : 'rgba(200,240,255,0.82)';
  ctx.font = '800 4.6px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TAP', FISH.cx, FISH.cy + FISH.r + 10);

  // fish
  const p = fishPos(round);
  drawFish(ctx, p.x, p.y, round.angle + Math.PI / 2, active, t);
}

function drawFish(ctx, x, y, heading, glow, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  const flap = Math.sin(t * 12) * 0.3;

  if (glow) {
    ctx.shadowColor = '#ffe066';
    ctx.shadowBlur = 12;
  }
  ctx.fillStyle = glow ? '#ffe58a' : '#9fdcff';
  ctx.beginPath();
  ctx.ellipse(0.8, 0, 5.4, 3, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = glow ? '#ffb020' : '#3e86b5';
  ctx.beginPath();
  ctx.moveTo(-4.2, 0);
  ctx.lineTo(-8.6, -3.1 + flap * 2.4);
  ctx.lineTo(-8.6, 3.1 + flap * 2.4);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  // fin
  ctx.fillStyle = glow ? '#ffd24a' : '#5aa6d6';
  ctx.beginPath();
  ctx.moveTo(-0.6, -2.6);
  ctx.lineTo(1.6, -4.6);
  ctx.lineTo(2.2, -2.4);
  ctx.closePath();
  ctx.fill();
  // eye
  ctx.fillStyle = '#0b1c2e';
  ctx.beginPath();
  ctx.arc(3.2, -0.8, 0.75, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- rescue scene

function drawRescueScene(ctx, round, camp, t) {
  drawSky(ctx, t);
  snowGround(ctx, 38, '#9dbfe3');
  drawPine(ctx, 8, 43, 0.9);
  drawPine(ctx, 93, 45, 1.05);

  // sparkles on the snow
  for (let i = 0; i < 26; i++) {
    const x = ((i * 37) % 96) + 2;
    const y = 46 + ((i * 53) % 100);
    const a = 0.2 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.3));
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    ctx.fillRect(x, y, 0.8, 0.8);
  }

  // old footprints in the snow
  ctx.fillStyle = 'rgba(120,160,200,0.22)';
  for (let i = 0; i < 9; i++) {
    ellipse(ctx, 8 + i * 10.5, 54 + Math.sin(i * 0.9) * 5 + i * 2.2, 1.6, 0.9);
  }

  for (const b of round.buried) drawSurvivor(ctx, b, t);
}

function drawSurvivor(ctx, b, t) {
  const frac = Math.max(0, Math.min(1, b.life / b.maxLife));
  const low = frac < 0.32;
  const shiver = low ? Math.sin(t * 42 + b.id * 1.7) * 0.9 : 0;
  const x = b.x + shiver;
  const y = b.y;

  // shadow
  ctx.fillStyle = 'rgba(70,110,150,0.28)';
  ellipse(ctx, b.x, y + 9, 15, 4.4);

  // shoulders in a winter coat, just above the snow
  ctx.fillStyle = '#b8502f';
  ctx.beginPath();
  ctx.ellipse(x, y + 2.2, 9, 7, 0, Math.PI, TAU);
  ctx.fill();

  // head
  const cold = 1 - frac;
  const cr = Math.round(242 - 62 * cold);
  const cg = Math.round(201 - 6 * cold);
  const cb = Math.round(165 + 72 * cold);
  ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
  ctx.beginPath();
  ctx.arc(x, y - 5.4, 5.6, 0, TAU);
  ctx.fill();

  // hat
  ctx.fillStyle = HATS[b.hue % HATS.length];
  ctx.beginPath();
  ctx.arc(x, y - 7.2, 6, Math.PI, TAU);
  ctx.fill();
  rr(ctx, x - 6.6, y - 8.2, 13.2, 2.5, 1.2);
  ctx.fill();
  ctx.fillStyle = '#f4f8ff';
  ctx.beginPath();
  ctx.arc(x, y - 14, 1.9, 0, TAU);
  ctx.fill();

  // eyes and mouth
  ctx.fillStyle = '#16202e';
  const eo = low ? 1.3 : 1.9;
  ctx.beginPath();
  ctx.arc(x - eo, y - 5, 0.72, 0, TAU);
  ctx.arc(x + eo, y - 5, 0.72, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#5a3322';
  ctx.lineWidth = 0.55;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (low) ctx.arc(x, y - 5.2, 1.6, Math.PI * 1.15, Math.PI * 1.85);
  else ctx.arc(x, y - 4.2, 1.6, Math.PI * 0.2, Math.PI * 0.8);
  ctx.stroke();

  // snow mound
  ctx.fillStyle = '#f2f9ff';
  ctx.beginPath();
  ctx.ellipse(x, y + 4.2, 13.5, 6.6, 0, 0, Math.PI);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,190,225,0.75)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.ellipse(x, y + 4.2, 13.5, 6.6, 0, Math.PI * 0.06, Math.PI * 0.94);
  ctx.stroke();

  // snow lumps still to dig: one per remaining tap
  for (let k = b.digs; k < b.need; k++) {
    const lx = x + (k - (b.need - 1) / 2) * 8;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lx, y + 4, 2.4, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,195,232,0.95)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.arc(lx, y + 4, 2.4, 0, TAU);
    ctx.stroke();
  }

  // freeze timer ring
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(6,18,36,0.42)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(x, y - 3, 13, 0, TAU);
  ctx.stroke();
  const ringColor = frac < 0.32 ? '#ff5a4d' : frac < 0.62 ? '#ffb020' : '#6fe3ff';
  ctx.strokeStyle = ringColor;
  ctx.globalAlpha = low ? 0.62 + 0.38 * Math.sin(t * 18) : 1;
  ctx.beginPath();
  ctx.arc(x, y - 3, 13, -Math.PI / 2, -Math.PI / 2 + frac * TAU);
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (low) {
    ctx.fillStyle = '#ff6b5e';
    ctx.font = '800 9px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', x, y - 19.5);
  }
}

// ---------------------------------------------------------------- effects

function drawSnowfall(ctx, snow) {
  for (const f of snow) {
    ctx.globalAlpha = 0.25 + 0.5 * f.a;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFx(ctx, fx) {
  for (const p of fx.particles) {
    const a = Math.max(0, 1 - p.t / p.life);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    if (p.shape === 'rect') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size, -p.size * 0.55, p.size * 2, p.size * 1.1);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.1, p.size * (0.35 + 0.65 * a)), 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  for (const r of fx.rings) {
    const k = Math.min(1, r.t / r.life);
    ctx.globalAlpha = Math.max(0, 1 - k);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 1.8 * (1 - k) + 0.4;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * k, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  for (const p of fx.popups) {
    const k = p.t / p.life;
    const a = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
    const scale = k < 0.12 ? 0.55 + (k / 0.12) * 0.6 : k < 0.24 ? 1.15 - ((k - 0.12) / 0.12) * 0.15 : 1;
    const y = p.y - 13 * k;
    ctx.save();
    ctx.translate(p.x, y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = a;
    ctx.font = `800 ${p.size}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(4,12,28,0.88)';
    ctx.strokeText(p.text, 0, 0);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, 0, 0);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- entry

/** Draws one frame. view = { s: session, time, snow, fx }. */
export function render(ctx, view) {
  const { s, time, snow, fx } = view;

  ctx.save();
  ctx.clearRect(0, 0, W, H);

  // 2% zoom keeps the edges covered while the screen shakes
  ctx.translate(W / 2, H / 2);
  ctx.scale(1.02, 1.02);
  ctx.translate(-W / 2, -H / 2);
  if (fx.shake > 0) {
    ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  }

  if ((s.phase === PHASE.PLAY || s.phase === PHASE.INTRO) && s.round) {
    if (s.round.kind === 'chop') drawChopScene(ctx, s.round, s.camp, time);
    else if (s.round.kind === 'fish') drawFishScene(ctx, s.round, s.camp, time);
    else drawRescueScene(ctx, s.round, s.camp, time);
  } else {
    drawCampScene(ctx, s.camp, time);
  }

  drawSnowfall(ctx, snow);
  drawFx(ctx, fx);
  ctx.restore();

  if (fx.flash > 0) {
    ctx.fillStyle = `rgba(${fx.flashColor}, ${fx.flash.toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }
}
