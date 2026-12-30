// trip-render.js - canvas drawing for the snow-road trip. Field coordinates are 100 x 155 units,
// the same scale as the camp game. The vehicle sits near the bottom of the screen and the
// road scrolls past. This file only reads the trip state (expedition.js); it never changes it.

import { EXP, activeHazards, totalCargo } from './expedition.js';

const W = 100;
const H = 155;
const VEH_Y = 118;
const TAU = Math.PI * 2;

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

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function drawGround(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#07142c');
  g.addColorStop(0.5, '#0e2647');
  g.addColorStop(1, '#163a5c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // snow banks on both sides of the road
  const bank = ctx.createLinearGradient(0, 0, 0, H);
  bank.addColorStop(0, 'rgba(214,230,248,0.92)');
  bank.addColorStop(1, 'rgba(238,246,255,0.98)');
  ctx.fillStyle = bank;
  ctx.fillRect(0, 0, EXP.roadLeft, H);
  ctx.fillRect(EXP.roadRight, 0, W - EXP.roadRight, H);

  // road
  const road = ctx.createLinearGradient(EXP.roadLeft, 0, EXP.roadRight, 0);
  road.addColorStop(0, '#7f95b3');
  road.addColorStop(0.5, '#9fb5d1');
  road.addColorStop(1, '#7f95b3');
  ctx.fillStyle = road;
  ctx.fillRect(EXP.roadLeft, 0, EXP.roadRight - EXP.roadLeft, H);

  // edge lines
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(EXP.roadLeft + 1, 0, 1, H);
  ctx.fillRect(EXP.roadRight - 2, 0, 1, H);

  // warm dots on the banks (bushes with lanterns)
  for (let i = 0; i < 14; i++) {
    const y = ((i * 37 + t * 10) % (H + 20)) - 10;
    ctx.fillStyle = i % 2 ? 'rgba(255,200,110,0.5)' : 'rgba(170,205,240,0.45)';
    circle(ctx, i % 2 ? 6 : 94, y, 1.4);
  }
}

function drawDashes(ctx, trip, aheadY) {
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  const base = Math.floor((trip.leg === 'out' ? trip.dist : trip.dist) / 18) * 18;
  for (let k = -12; k <= 12; k++) {
    const d = base + k * 18;
    const y = aheadY(d);
    if (y < -8 || y > H + 8) continue;
    ctx.fillRect(49, y, 2, 7);
  }
}

function drawStation(ctx, station, y, t) {
  if (y < -24 || y > H + 24) return;
  const glow = ctx.createRadialGradient(station.x, y, 2, station.x, y, 17);
  glow.addColorStop(0, 'rgba(255,176,70,0.55)');
  glow.addColorStop(1, 'rgba(255,176,70,0)');
  ctx.fillStyle = glow;
  circle(ctx, station.x, y, 17);
  // tent
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(station.x - 8, y + 7);
  ctx.lineTo(station.x, y - 8);
  ctx.lineTo(station.x + 8, y + 7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7a3f0c';
  ctx.fillRect(station.x - 2.5, y + 1, 5, 6);
  // little flame
  ctx.fillStyle = `rgba(255,240,170,${0.7 + 0.3 * Math.sin(t * 7 + station.dist)})`;
  circle(ctx, station.x, y - 1, 2.2);
  ctx.fillStyle = '#ffe9b0';
  ctx.font = 'bold 5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WARM', station.x, y + 14);
}

function drawHazard(ctx, h, y) {
  if (y < -20 || y > H + 20 || h.hit) return;
  if (h.kind === 'drift') {
    ctx.fillStyle = '#eef5fd';
    ctx.beginPath();
    ctx.ellipse(h.x, y, h.r + 2, h.r * 0.75, 0, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = '#c6d8ee';
    ctx.beginPath();
    ctx.ellipse(h.x, y, h.r + 2, h.r * 0.28, 0, 0, TAU);
    ctx.fill();
    ctx.font = '7px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('❄️', h.x, y - 1);
  } else if (h.kind === 'slide') {
    ctx.fillStyle = 'rgba(150,235,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(h.x, y, h.r + 2, h.r * 0.8, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(h.x - 2, y - 2, h.r * 0.5, 1.2, -0.5, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(h.x + 3, y + 2, h.r * 0.45, 1.1, -0.5, 0, TAU);
    ctx.fill();
  } else {
    // stalled car
    rr(ctx, h.x - 7, y - 8, 14, 15, 3);
    ctx.fillStyle = '#c94a3a';
    ctx.fill();
    rr(ctx, h.x - 5, y - 5, 10, 6, 2);
    ctx.fillStyle = '#bfe3ff';
    ctx.fill();
    ctx.fillStyle = '#ffd86b';
    circle(ctx, h.x - 4.5, y - 7.2, 1.2);
    circle(ctx, h.x + 4.5, y - 7.2, 1.2);
    ctx.fillStyle = '#3a1410';
    ctx.fillRect(h.x - 6, y - 1, 3, 4);
    ctx.fillRect(h.x + 3, y - 1, 3, 4);
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STALLED', h.x, y + 12);
  }
}

function drawEnds(ctx, trip, aheadY) {
  // rescue site at the far end of the road
  const siteY = aheadY(EXP.length);
  if (siteY > -24 && siteY < H + 24) {
    ctx.fillStyle = '#1d6b5a';
    rr(ctx, 34, siteY - 8, 32, 16, 4);
    ctx.fill();
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🏕️', 50, siteY + 4);
    ctx.fillStyle = '#bff5e0';
    ctx.font = 'bold 5.5px system-ui, sans-serif';
    ctx.fillText('RESCUE SITE', 50, siteY + 14);
  }
  // camp with the warming fire at dist 0
  const campY = aheadY(0);
  if (campY > -24 && campY < H + 24) {
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⛺', 50, campY + 4);
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText('🔥', 40, campY + 4);
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 5.5px system-ui, sans-serif';
    ctx.fillText('CAMP · WARM', 50, campY + 14);
  }
}

function drawVehicle(ctx, trip, vehicleId, t) {
  const x = trip.vehicle.x;
  const y = VEH_Y;
  const tilt = trip.vehicle.skidT > 0 ? trip.vehicle.skidDir * 0.22 : 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  // headlights
  const beam = ctx.createLinearGradient(0, -10, 0, -36);
  beam.addColorStop(0, 'rgba(255,240,180,0.28)');
  beam.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(-6, -10);
  ctx.lineTo(-15, -36);
  ctx.lineTo(15, -36);
  ctx.lineTo(6, -10);
  ctx.closePath();
  ctx.fill();

  if (vehicleId === 'vehicle_husky') {
    // sled with two huskies
    ctx.fillStyle = '#8a5a2b';
    rr(ctx, -6.5, -3, 13, 10, 2.5);
    ctx.fill();
    ctx.fillStyle = '#ffd86b';
    ctx.fillRect(-6.5, -3, 13, 1.4);
    for (const dx of [-4.5, 2]) {
      ctx.fillStyle = '#e9eef5';
      rr(ctx, dx, -15, 6.5, 8, 3);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(dx, -14);
      ctx.lineTo(dx + 1.5, -19);
      ctx.lineTo(dx + 3, -14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2b2b33';
      circle(ctx, dx + (dx < 0 ? 1.2 : 4.2), -12.2, 0.9);
      ctx.fillStyle = '#e9eef5';
    }
  } else if (vehicleId === 'vehicle_crawler') {
    // ice crawler: wide treads, low cabin
    ctx.fillStyle = '#2f3a4a';
    rr(ctx, -10.5, -6, 4.5, 17, 2);
    ctx.fill();
    rr(ctx, 6, -6, 4.5, 17, 2);
    ctx.fill();
    ctx.fillStyle = '#3f8ee2';
    rr(ctx, -8, -9, 16, 17, 3.5);
    ctx.fill();
    ctx.fillStyle = '#bfe3ff';
    rr(ctx, -6, -6, 12, 6, 2);
    ctx.fill();
    ctx.fillStyle = '#ffe066';
    circle(ctx, -4.5, -8, 1.1);
    circle(ctx, 4.5, -8, 1.1);
  } else {
    // snowcat (default)
    ctx.fillStyle = '#222b3a';
    rr(ctx, -7.5, 2, 3.6, 9, 1.8);
    ctx.fill();
    rr(ctx, 3.9, 2, 3.6, 9, 1.8);
    ctx.fill();
    ctx.fillStyle = '#e2603f';
    rr(ctx, -7, -9, 14, 16, 4);
    ctx.fill();
    ctx.fillStyle = '#bfe3ff';
    rr(ctx, -5, -6.5, 10, 6, 2);
    ctx.fill();
    ctx.fillStyle = '#ffe066';
    circle(ctx, -4.5, -8, 1.2);
    circle(ctx, 4.5, -8, 1.2);
    ctx.fillStyle = '#f0c48a';
    ctx.fillRect(-8, -2, 1.6, 4);
    ctx.fillRect(6.4, -2, 1.6, 4);
  }

  // skid sparks or slow smoke
  if (trip.vehicle.skidT > 0) {
    ctx.fillStyle = `rgba(255,230,150,${0.5 + 0.4 * Math.sin(t * 30)})`;
    circle(ctx, trip.vehicle.skidDir * 9, 7, 1.6);
    circle(ctx, trip.vehicle.skidDir * 12, 4, 1.1);
  } else if (trip.vehicle.slowT > 0) {
    ctx.fillStyle = 'rgba(220,235,250,0.5)';
    circle(ctx, -7, 8, 2);
    circle(ctx, 7, 6, 1.6);
  }
  ctx.restore();

  // cargo and survivor badges behind the vehicle
  const cargo = totalCargo(trip.cargo);
  if (cargo > 0) {
    ctx.fillStyle = 'rgba(10,24,48,0.8)';
    rr(ctx, x - 12, y + 13, 24, 7, 3.5);
    ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`📦 ${cargo}`, x, y + 18);
  }
}

/** Draws one frame of the trip. `time` is seconds for small animations. */
export function renderTrip(ctx, trip, time, vehicleId = 'vehicle_snowcat') {
  drawGround(ctx, time);
  if (!trip) return;

  const sign = trip.leg === 'out' ? 1 : -1;
  const aheadY = (d) => VEH_Y - sign * (d - trip.dist);

  drawDashes(ctx, trip, aheadY);
  drawEnds(ctx, trip, aheadY);
  for (const s of trip.stations) drawStation(ctx, s, aheadY(s.dist), time);
  for (const h of activeHazards(trip)) drawHazard(ctx, h, aheadY(h.dist));

  // distance labels and leg arrow
  ctx.fillStyle = 'rgba(234,243,255,0.85)';
  ctx.font = 'bold 6px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(trip.leg === 'out' ? 'TO THE SITE →' : '← HOME TO THE CAMP FIRE', 6, 10);

  drawVehicle(ctx, trip, vehicleId, time);

  if (trip.phase === 'site') {
    ctx.fillStyle = 'rgba(6,16,36,0.55)';
    rr(ctx, 20, 52, 60, 18, 6);
    ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 6.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Loading survivors and supplies…', 50, 63);
  }
}
