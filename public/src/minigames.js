// minigames.js - pure state machines for the three mini-games.
// Coordinates are in "field units": a 100 x 155 play field that the canvas scales to fit.
// No DOM here, so each mini-game can be unit tested in Node.

import { CFG } from './rules.js';

const TAU = Math.PI * 2;

export const FIELD = Object.freeze({ w: 100, h: 155 });

// The ice hole and the strike gate. The gate sits at the bottom of the ring,
// closest to the player's thumb.
export const FISH = Object.freeze({
  cx: 50,
  cy: 78,
  r: 26,
  zone: Math.PI / 2,
  startBack: 1.25, // the fish starts this many radians before the gate
});

export const MINI = Object.freeze({
  chop: Object.freeze({
    interval: (n) => Math.max(0.42, 0.9 - 0.07 * (n - 1)),
    speed: (n) => 34 + 3.4 * (n - 1),
    hitRadius: 11,
    radius: 8.5,
    goldChance: 0.12,
    values: Object.freeze({ log: CFG.firePerLog, gold: CFG.firePerLog * 2 }),
  }),
  fish: Object.freeze({
    speed: (n) => 1.5 + 0.18 * (n - 1),
    zone: (n) => Math.max(0.32, 0.58 - 0.035 * (n - 1)),
    catchCooldown: 0.35,
    spookCooldown: 0.3,
  }),
  rescue: Object.freeze({
    interval: (n) => Math.max(1.0, 2.3 - 0.13 * (n - 1)),
    life: (n) => Math.max(2.6, 4.8 - 0.25 * (n - 1)),
    taps: 2,
    maxBuried: 3,
    tapCooldown: 0.12,
    tapRadius: 13,
    firstSpawn: 0.4,
  }),
});

// ---------------------------------------------------------------- chop

export function createChop() {
  return { kind: 'chop', t: 0, spawnTimer: 0.2, items: [], nextId: 1, hits: 0, misses: 0 };
}

function spawnLog(round, rng) {
  const m = MINI.chop;
  const type = rng() < m.goldChance ? 'gold' : 'log';
  const item = {
    id: round.nextId++,
    type,
    x: 13 + rng() * (FIELD.w - 26),
    y: -m.radius - 1,
    r: m.radius,
    value: m.values[type],
    rot: (rng() - 0.5) * 1.1,
    wob: rng() * TAU,
  };
  round.items.push(item);
  return item;
}

/** Moves logs down the screen, spawns new ones and drops the missed ones. */
export function updateChop(round, dt, night, rng = Math.random) {
  round.t += dt;

  const spawned = [];
  round.spawnTimer -= dt;
  let guard = 0;
  while (round.spawnTimer <= 0 && guard++ < 8) {
    spawned.push(spawnLog(round, rng));
    round.spawnTimer += MINI.chop.interval(night);
  }

  const speed = MINI.chop.speed(night);
  for (const item of round.items) item.y += speed * dt;

  const missed = [];
  round.items = round.items.filter((item) => {
    if (item.y > FIELD.h + item.r + 2) {
      missed.push(item);
      round.misses += 1;
      return false;
    }
    return true;
  });

  return { spawned, missed };
}

/** A tap at (x, y). Returns the hit log, or null when nothing was hit. */
export function tapChop(round, x, y) {
  const reach = MINI.chop.hitRadius;
  let best = null;
  let bestDist = Infinity;
  for (const item of round.items) {
    const d = Math.hypot(item.x - x, item.y - y);
    if (d <= reach && d < bestDist) {
      best = item;
      bestDist = d;
    }
  }
  if (!best) return null;

  round.items = round.items.filter((item) => item !== best);
  round.hits += 1;
  return { id: best.id, itemType: best.type, value: best.value, x: best.x, y: best.y };
}

// ---------------------------------------------------------------- ice fish

/** Signed shortest difference a - b, in (-PI, PI]. */
export function angleDiff(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function createFish(night) {
  return {
    kind: 'fish',
    t: 0,
    angle: FISH.zone - FISH.startBack,
    speed: MINI.fish.speed(night),
    zoneHalf: MINI.fish.zone(night),
    cooldown: 0,
    catches: 0,
    misses: 0,
  };
}

/** True when a tap right now would hook the fish. */
export function fishInGate(round, night) {
  const zoneHalf = MINI.fish.zone(night);
  return round.cooldown <= 0 && Math.abs(angleDiff(round.angle, FISH.zone)) <= zoneHalf;
}

/** The fish swims clockwise around the hole while not on cooldown. */
export function updateFish(round, dt, night) {
  round.t += dt;
  round.speed = MINI.fish.speed(night);
  let move = dt;
  if (round.cooldown > 0) {
    const used = Math.min(round.cooldown, dt);
    round.cooldown -= used;
    move -= used;
  }
  if (move > 0) round.angle = (round.angle + round.speed * move) % TAU;
}

/**
 * A tap anywhere.
 * - In the gate: catch. The fish dives to the far side and comes around again.
 * - Outside the gate: the fish is spooked and swims back to the start of its run-up.
 * - During a cooldown: ignored.
 */
export function tapFish(round, night) {
  if (round.cooldown > 0) return { status: 'wait' };

  const zoneHalf = MINI.fish.zone(night);
  round.zoneHalf = zoneHalf;

  if (Math.abs(angleDiff(round.angle, FISH.zone)) <= zoneHalf) {
    round.catches += 1;
    round.cooldown = MINI.fish.catchCooldown;
    round.angle = (FISH.zone + Math.PI) % TAU;
    return { status: 'catch', value: CFG.warmthPerFish };
  }

  round.misses += 1;
  round.cooldown = MINI.fish.spookCooldown;
  round.angle = (FISH.zone - FISH.startBack + TAU) % TAU;
  return { status: 'spook' };
}

/** Where the fish is right now, in field units. */
export function fishPos(round) {
  return {
    x: FISH.cx + FISH.r * Math.cos(round.angle),
    y: FISH.cy + FISH.r * Math.sin(round.angle),
  };
}

// ---------------------------------------------------------------- rescue

export function createRescue() {
  return {
    kind: 'rescue',
    t: 0,
    spawnTimer: MINI.rescue.firstSpawn,
    buried: [],
    nextId: 1,
    spawned: 0,
    rescued: 0,
    lost: 0,
  };
}

function spawnSurvivor(round, night, rng) {
  const m = MINI.rescue;
  let x = 50;
  let y = 72;
  for (let tries = 0; tries < 10; tries++) {
    const cx = 17 + rng() * 66;
    const cy = 34 + rng() * 100;
    if (round.buried.every((b) => Math.hypot(b.x - cx, b.y - cy) > 26)) {
      x = cx;
      y = cy;
      break;
    }
  }
  const life = m.life(night);
  const survivor = {
    id: round.nextId++,
    x,
    y,
    digs: 0,
    need: m.taps,
    life,
    maxLife: life,
    lastTap: -99,
    hue: Math.floor(rng() * 4),
  };
  round.buried.push(survivor);
  round.spawned += 1;
  return survivor;
}

/**
 * Ticks freeze timers, removes survivors that froze and buries new ones
 * while fewer than maxBuried are in the snow.
 * Returns { spawned, lost } with the survivors that changed state this tick.
 */
export function updateRescue(round, dt, night, maxBuried, rng = Math.random) {
  round.t += dt;

  const lost = [];
  for (const b of round.buried) {
    b.life -= dt;
    if (b.life <= 0) lost.push(b);
  }
  if (lost.length) {
    round.buried = round.buried.filter((b) => b.life > 0);
    round.lost += lost.length;
  }

  const spawned = [];
  round.spawnTimer -= dt;
  if (round.spawnTimer <= 0) {
    if (round.buried.length < maxBuried) {
      spawned.push(spawnSurvivor(round, night, rng));
      round.spawnTimer = MINI.rescue.interval(night);
    } else {
      round.spawnTimer = 0.25; // snow is crowded, check again soon
    }
  }

  return { spawned, lost };
}

/**
 * A tap at (x, y). Each buried survivor needs `taps` taps, with a short cooldown
 * between taps so a single drag cannot dig someone out instantly.
 * Returns null, { status: 'dug', survivor } or { status: 'rescued', survivor }.
 */
export function tapRescue(round, x, y) {
  const m = MINI.rescue;
  let target = null;
  let bestDist = Infinity;
  for (const b of round.buried) {
    const d = Math.hypot(b.x - x, b.y - 4 - y);
    if (d <= m.tapRadius && d < bestDist) {
      target = b;
      bestDist = d;
    }
  }
  if (!target) return null;
  if (round.t - target.lastTap < m.tapCooldown) return null;

  target.lastTap = round.t;
  target.digs += 1;
  if (target.digs >= target.need) {
    round.buried = round.buried.filter((b) => b !== target);
    round.rescued += 1;
    return { status: 'rescued', survivor: target };
  }
  return { status: 'dug', survivor: target };
}
