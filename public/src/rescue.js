// rescue.js - pure rules for the "ad-first rescue slice": one continuous snow map.
// No DOM, no storage, no timers. The shell sends time steps and one small input object:
//   { active: bool, target: { x, y } | null, ax, ay }
// `target` is a world point (tap or drag to drive there); `ax`, `ay` are keyboard axes.
// The plow clears a persistent trail in the snow grid, loads people and crates when it
// drives close, and unloads them (and warms the people) at the camp. Three delivered
// crates build the camp heater. All six people must reach safety before the timer ends.
//
// The timer is held until the first input. A run can end only two ways:
//   phase 'won'  - all six people are unloaded at the camp before the timer ends
//   phase 'lost' - the timer ran out (reason 'timeout')
// Waiting people get colder over time; a person who freezes cannot be rescued, so the
// run can no longer be won, but it still ends when the timer runs out.

import { clamp } from './rules.js';

export const RESCUE = Object.freeze({
  worldW: 420,
  worldH: 420,
  cell: 7, // snow grid cell size (world units)
  cellCols: 60,
  cellRows: 60,
  trailRadius: 12, // the plow clears snow in this radius
  trailSpeedBonus: 0.12, // a cleared trail is this much faster
  seconds: 150, // storm timer for one run
  retrySeconds: 45, // extra time from the "one extra rescue attempt" demo ad
  timeBonusSeconds: 60, // full score bonus when the run ends within this time
  speed: 38, // plow top speed (world units per second)
  accel: 190, // how fast the plow reaches top speed
  settle: 3, // stop when the target point is this close
  campX: 210,
  campY: 374,
  campRadius: 26,
  fireX: 210,
  fireY: 366,
  pickupRadius: 13,
  maxPeople: 2, // people the plow can carry at once
  maxCrates: 2, // crates the plow can carry at once
  peopleTotal: 6,
  heaterCrates: 3, // delivered crates needed to build the camp heater
  chill: 0.75, // waiting person's warmth loss per second
  thawWarmth: 35, // warmth of a frozen person after an extra attempt
  warmAtCamp: 14, // warmth gain per second for a rescued person at the camp
  heaterWarm: 1.5, // the heater makes camp warming this much faster
  walkSpeed: 16, // rescued people walk to the fire at this speed
  walkRadius: 7, // arrived at a fire seat when this close
  scorePerson: 100,
  scoreCrate: 25,
  scoreHeater: 150,
  winReward: Object.freeze({ wood: 2, food: 1, medicine: 0 }),
});

// Fixed map layout (world units). The camp is at the bottom centre.
export const PEOPLE_SPOTS = Object.freeze([
  Object.freeze({ x: 70, y: 120 }),
  Object.freeze({ x: 176, y: 64 }),
  Object.freeze({ x: 300, y: 84 }),
  Object.freeze({ x: 372, y: 160 }),
  Object.freeze({ x: 104, y: 224 }),
  Object.freeze({ x: 346, y: 290 }),
]);

export const CRATE_SPOTS = Object.freeze([
  Object.freeze({ kind: 'wood', x: 246, y: 150 }),
  Object.freeze({ kind: 'food', x: 74, y: 300 }),
  Object.freeze({ kind: 'medicine', x: 384, y: 92 }),
  Object.freeze({ kind: 'wood', x: 160, y: 170 }),
]);

/** Fire seats for the six rescued people: a half circle in front of the campfire. */
function seatFor(i) {
  const a = Math.PI * (1.1 + (i * 0.8) / (RESCUE.peopleTotal - 1));
  return { x: RESCUE.fireX + Math.cos(a) * 22, y: RESCUE.fireY + Math.sin(a) * 10 + 8 };
}

export function createRescue(opts = {}) {
  const rng = opts.rng || Math.random; // kept for future use; the map layout is fixed
  void rng;
  const cells = new Uint8Array(RESCUE.cellCols * RESCUE.cellRows);
  return {
    phase: 'ready', // 'ready' | 'running' | 'won' | 'lost'
    timer: RESCUE.seconds,
    elapsed: 0,
    plow: {
      x: RESCUE.campX,
      y: RESCUE.campY - 64,
      vx: 0,
      vy: 0,
      speed: 0,
      heading: -Math.PI / 2,
      dist: 0,
      carrying: { people: [], crates: [] },
    },
    trail: { cols: RESCUE.cellCols, rows: RESCUE.cellRows, cell: RESCUE.cell, cells },
    trailCount: 0,
    people: PEOPLE_SPOTS.map((p, i) => {
      const seat = seatFor(i);
      return {
        id: i + 1,
        x: p.x,
        y: p.y,
        seatX: seat.x,
        seatY: seat.y,
        atSeat: false,
        state: 'waiting', // 'waiting' | 'riding' | 'rescued' | 'frozen'
        warmth: 100,
      };
    }),
    crates: CRATE_SPOTS.map((c, i) => ({
      id: i + 1,
      kind: c.kind,
      x: c.x,
      y: c.y,
      state: 'ground', // 'ground' | 'riding' | 'delivered'
    })),
    rescued: 0,
    frozen: 0,
    cratesDelivered: 0,
    delivered: { wood: 0, food: 0, medicine: 0 },
    heater: false,
    result: null,
    fx: [],
  };
}

/** True when the snow at world point (x, y) has been cleared by the plow. */
export function clearedAt(run, x, y) {
  const t = run.trail;
  const col = Math.floor(x / t.cell);
  const row = Math.floor(y / t.cell);
  if (col < 0 || row < 0 || col >= t.cols || row >= t.rows) return false;
  return t.cells[row * t.cols + col] === 1;
}

/** Clears the snow around the plow. Returns how many new cells were cleared. */
function clearSnow(run) {
  const t = run.trail;
  const p = run.plow;
  const r = RESCUE.trailRadius;
  const c0 = Math.max(0, Math.floor((p.x - r) / t.cell));
  const c1 = Math.min(t.cols - 1, Math.floor((p.x + r) / t.cell));
  const r0 = Math.max(0, Math.floor((p.y - r) / t.cell));
  const r1 = Math.min(t.rows - 1, Math.floor((p.y + r) / t.cell));
  let added = 0;
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const idx = row * t.cols + col;
      if (t.cells[idx]) continue;
      const cx = (col + 0.5) * t.cell;
      const cy = (row + 0.5) * t.cell;
      if (Math.hypot(cx - p.x, cy - p.y) <= r) {
        t.cells[idx] = 1;
        added += 1;
      }
    }
  }
  run.trailCount += added;
  return added;
}

const personById = (run, id) => run.people.find((p) => p.id === id);
const crateById = (run, id) => run.crates.find((c) => c.id === id);

function finish(run, outcome, reason) {
  run.phase = outcome;
  const elapsed = Math.round(run.elapsed);
  let score = 0;
  let reward = { wood: 0, food: 0, medicine: 0 };
  if (outcome === 'won') {
    const timeBonus = Math.max(0, RESCUE.timeBonusSeconds - elapsed);
    score =
      run.rescued * RESCUE.scorePerson +
      run.cratesDelivered * RESCUE.scoreCrate +
      (run.heater ? RESCUE.scoreHeater : 0) +
      timeBonus;
    reward = {
      wood: run.delivered.wood + RESCUE.winReward.wood,
      food: run.delivered.food + RESCUE.winReward.food,
      medicine: run.delivered.medicine + RESCUE.winReward.medicine,
    };
  }
  run.result = {
    outcome,
    reason,
    rescued: run.rescued,
    frozen: run.frozen,
    total: RESCUE.peopleTotal,
    cratesDelivered: run.cratesDelivered,
    heater: run.heater,
    elapsed,
    score,
    reward,
  };
  run.fx.push({ type: outcome === 'won' ? 'won' : 'lost', reason });
  return run.result;
}

/**
 * Advances the run by dt seconds with one input object.
 * Returns run.fx (events for sound and effects); the caller drains it.
 */
export function updateRescue(run, dt, input = {}) {
  if (!(dt > 0) || run.phase === 'won' || run.phase === 'lost') return run.fx;
  const active = Boolean(input && input.active);
  // The timer is held before the first input: the world waits for the player.
  if (run.phase === 'ready') {
    if (!active) return run.fx;
    run.phase = 'running';
    run.fx.push({ type: 'go' });
  }

  run.elapsed += dt;
  run.timer = Math.max(0, run.timer - dt);

  const p = run.plow;

  // Desired direction from the pointer target or the keyboard axes.
  let dx = 0;
  let dy = 0;
  if (input.target && Number.isFinite(input.target.x) && Number.isFinite(input.target.y)) {
    const tx = input.target.x - p.x;
    const ty = input.target.y - p.y;
    const d = Math.hypot(tx, ty);
    if (d > RESCUE.settle) {
      dx = tx / d;
      dy = ty / d;
    }
  } else if (Number.isFinite(input.ax) || Number.isFinite(input.ay)) {
    const ax = Number(input.ax) || 0;
    const ay = Number(input.ay) || 0;
    const m = Math.hypot(ax, ay);
    if (m > 0) {
      dx = ax / m;
      dy = ay / m;
    }
  }

  const surface = clearedAt(run, p.x, p.y) ? 1 + RESCUE.trailSpeedBonus : 1;
  const wantVx = dx * RESCUE.speed * surface;
  const wantVy = dy * RESCUE.speed * surface;
  const maxDv = RESCUE.accel * dt;
  p.vx += clamp(wantVx - p.vx, -maxDv, maxDv);
  p.vy += clamp(wantVy - p.vy, -maxDv, maxDv);

  p.x = clamp(p.x + p.vx * dt, 8, RESCUE.worldW - 8);
  p.y = clamp(p.y + p.vy * dt, 8, RESCUE.worldH - 8);
  p.speed = Math.hypot(p.vx, p.vy);
  if (p.speed > 0.5) p.heading = Math.atan2(p.vy, p.vx);
  p.dist += p.speed * dt;

  clearSnow(run);

  // Pick up people and crates when the plow drives close enough.
  for (const person of run.people) {
    if (p.carrying.people.length >= RESCUE.maxPeople) break;
    if (person.state !== 'waiting') continue;
    if (Math.hypot(person.x - p.x, person.y - p.y) <= RESCUE.pickupRadius) {
      person.state = 'riding';
      p.carrying.people.push(person.id);
      run.fx.push({ type: 'pickup', kind: 'person', id: person.id, x: person.x, y: person.y });
    }
  }
  for (const crate of run.crates) {
    if (p.carrying.crates.length >= RESCUE.maxCrates) break;
    if (crate.state !== 'ground') continue;
    if (Math.hypot(crate.x - p.x, crate.y - p.y) <= RESCUE.pickupRadius) {
      crate.state = 'riding';
      p.carrying.crates.push(crate.id);
      run.fx.push({ type: 'pickup', kind: 'crate', id: crate.id, x: crate.x, y: crate.y });
    }
  }

  // Unload at the camp: people are saved and start to warm up; crates are delivered.
  if (Math.hypot(p.x - RESCUE.campX, p.y - RESCUE.campY) <= RESCUE.campRadius) {
    for (const id of p.carrying.people) {
      const person = personById(run, id);
      person.state = 'rescued';
      person.x = p.x;
      person.y = p.y - 8;
      person.atSeat = false;
      run.rescued += 1;
      run.fx.push({ type: 'unloadPerson', id, x: person.x, y: person.y });
    }
    p.carrying.people = [];
    for (const id of p.carrying.crates) {
      const crate = crateById(run, id);
      crate.state = 'delivered';
      run.cratesDelivered += 1;
      run.delivered[crate.kind] = (run.delivered[crate.kind] || 0) + 1;
      run.fx.push({ type: 'deliverCrate', id, kind: crate.kind, x: p.x, y: p.y });
    }
    p.carrying.crates = [];
    if (!run.heater && run.cratesDelivered >= RESCUE.heaterCrates) {
      run.heater = true;
      run.fx.push({ type: 'heater' });
    }
  }

  // Rescued people walk to their seat by the fire and warm up.
  for (const person of run.people) {
    if (person.state !== 'rescued') continue;
    if (!person.atSeat) {
      const tx = person.seatX - person.x;
      const ty = person.seatY - person.y;
      const d = Math.hypot(tx, ty);
      const step = RESCUE.walkSpeed * dt;
      if (d <= Math.max(RESCUE.walkRadius, step)) {
        person.x = person.seatX;
        person.y = person.seatY;
        person.atSeat = true;
      } else {
        person.x += (tx / d) * step;
        person.y += (ty / d) * step;
      }
    }
    const rate = RESCUE.warmAtCamp * (run.heater ? RESCUE.heaterWarm : 1);
    person.warmth = clamp(person.warmth + rate * dt, 0, 100);
  }

  // Waiting people get colder. At zero warmth they freeze and cannot be rescued.
  for (const person of run.people) {
    if (person.state !== 'waiting') continue;
    person.warmth = clamp(person.warmth - RESCUE.chill * dt, 0, 100);
    if (person.warmth <= 0) {
      person.state = 'frozen';
      run.frozen += 1;
      run.fx.push({ type: 'freeze', id: person.id, x: person.x, y: person.y });
    }
  }

  // Win first: the last person unloaded at the camp on the same step wins.
  if (run.rescued >= RESCUE.peopleTotal) {
    finish(run, 'won', 'all');
  } else if (run.timer <= 0) {
    finish(run, 'lost', 'timeout');
  }
  return run.fx;
}

/**
 * One extra rescue attempt (rewarded by an optional demo ad on the result screen).
 * Only works after a lost run. The timer is refilled and frozen people thaw enough to
 * be picked up again; everyone already safe stays safe. Returns false otherwise.
 */
export function retryRescue(run, seconds = RESCUE.retrySeconds) {
  if (!run || run.phase !== 'lost') return false;
  const add = Math.max(1, Number(seconds) || RESCUE.retrySeconds);
  run.timer = add;
  run.phase = 'running';
  run.result = null;
  for (const person of run.people) {
    if (person.state === 'frozen') {
      person.state = 'waiting';
      person.warmth = RESCUE.thawWarmth;
    }
  }
  run.frozen = run.people.filter((p) => p.state === 'frozen').length;
  run.fx.push({ type: 'retry' });
  return true;
}

/** Short text for the result screen. */
export function resultTitle(result) {
  if (!result) return '';
  if (result.outcome === 'won') return 'All six are safe!';
  return 'Lost in the storm';
}
