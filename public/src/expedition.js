// expedition.js - pure rules for the snow-road trip: camp -> rescue site -> warming station.
// No DOM, no storage, no timers. The shell sends time steps and a small input object
// ({ steer, boost, brake }) and draws what the state says.
//
// Road coordinates: `dist` runs 0 (camp) .. length (rescue site). `x` is lateral, 0..100.
// Outbound (`leg: 'out'`) the vehicle drives to the site and loads survivors and cargo.
// Return (`leg: 'back'`) the cargo adds weight (slower) and the freeze bars drain until
// the vehicle reaches a warming station on the road or the camp at dist 0.

import { clamp } from './rules.js';

export const EXP = Object.freeze({
  roadLeft: 14,
  roadRight: 86,
  length: 260,
  baseSpeed: 26,
  boostFactor: 1.45,
  brakeFactor: 0.5,
  accel: 70,
  steerSpeed: 60,
  // cargo weight: each cargo unit lowers the top speed
  weightPerCargo: 0.055,
  minWeightFactor: 0.55,
  siteCargo: Object.freeze({ wood: 3, food: 2, medicine: 1 }),
  siteStop: 1.2,
  freezeMax: 100,
  freezeDrain: 6.8,
  cargoChillMax: 100,
  cargoChillDrain: 4.5,
  warmRate: 40,
  stationRadius: 13,
  stormSeconds: 90,
  slowTime: 1.1,
  slowFactor: 0.45,
  skidTime: 0.8,
  skidPush: 46,
  penaltyDrift: 1.5,
  penaltySlide: 0.8,
  penaltyCar: 2.0,
  hazardRadius: Object.freeze({ drift: 7, slide: 9, car: 7 }),
  hazardSize: 4, // extra reach around a hazard when the vehicle passes it
});

export const HAZARD_KINDS = Object.freeze(['drift', 'slide', 'car']);
export const LEG_KEYS = Object.freeze(['wood', 'food', 'medicine']);

export const totalCargo = (cargo) => LEG_KEYS.reduce((sum, k) => sum + (cargo[k] || 0), 0);

/** Moves a distance `d` from camp; keeps stations away from the start, the site and each other. */
function placeHazards(rng, count, stations, from, to) {
  const kinds = ['drift', 'slide', 'car'];
  const out = [];
  let id = 1;
  for (let i = 0; i < count; i++) {
    const kind = kinds[(i + Math.floor(rng() * 2)) % kinds.length];
    let dist = from + ((i + 0.5) / count) * (to - from) + (rng() - 0.5) * 12;
    dist = clamp(dist, from + 8, to - 8);
    for (let tries = 0; tries < 6 && stations.some((s) => Math.abs(s.dist - dist) < 18); tries++) {
      dist = clamp(dist + 20, from + 8, to - 8);
    }
    out.push({
      id: id++,
      kind,
      dist,
      x: EXP.roadLeft + 10 + rng() * (EXP.roadRight - EXP.roadLeft - 20),
      r: EXP.hazardRadius[kind],
      skid: rng() < 0.5 ? -1 : 1,
      hit: false,
    });
  }
  return out;
}

/**
 * Creates one trip. Options: rng, cargoSlots, survivorSlots, warmFactor (all optional).
 * Returns the full trip state; `result` stays null until the trip ends.
 */
export function createTrip(opts = {}) {
  const rng = opts.rng || Math.random;
  const stations = [
    { dist: 90, x: 28 },
    { dist: 176, x: 72 },
  ];
  const hazardsOut = placeHazards(rng, 3, stations, 30, EXP.length - 25).map((h) => ({ ...h, kind: 'drift' }));
  const hazardsBack = placeHazards(rng, 5, stations, 25, EXP.length - 25);
  // make sure a stalled car is always on the way home
  if (!hazardsBack.some((h) => h.kind === 'car')) {
    const h = hazardsBack[Math.floor(rng() * hazardsBack.length)];
    h.kind = 'car';
    h.r = EXP.hazardRadius.car;
  }
  return {
    phase: 'drive', // 'drive' | 'site' | 'done'
    leg: 'out', // 'out' | 'back'
    dist: 0,
    elapsed: 0,
    timer: EXP.stormSeconds,
    vehicle: { x: 50, speed: EXP.baseSpeed * 0.5, slowT: 0, skidT: 0, skidDir: 0 },
    cargo: { wood: 0, food: 0, medicine: 0 },
    cargoChill: EXP.cargoChillMax,
    cargoLost: null,
    slots: opts.cargoSlots || 4,
    survivorSlots: opts.survivorSlots || 1,
    survivors: [],
    stations,
    warmFactor: opts.warmFactor || 1,
    hazardsOut,
    hazardsBack,
    siteT: 0,
    penaltySeconds: 0,
    hits: 0,
    result: null,
    fx: [],
  };
}

export const activeHazards = (trip) => (trip.leg === 'out' ? trip.hazardsOut : trip.hazardsBack);

/** True when the vehicle is inside a warming station zone. */
export function atWarmingStation(trip) {
  const v = trip.vehicle;
  return trip.stations.some((s) => Math.abs(s.dist - trip.dist) <= EXP.stationRadius && Math.abs(s.x - v.x) <= EXP.stationRadius + 4);
}

function loadAtSite(trip) {
  // scarce supplies first
  let room = trip.slots;
  for (const key of ['medicine', 'food', 'wood']) {
    const take = Math.min(room, EXP.siteCargo[key]);
    trip.cargo[key] += take;
    room -= take;
  }
  trip.survivors = [];
  for (let i = 0; i < trip.survivorSlots; i++) trip.survivors.push({ id: i + 1, freeze: EXP.freezeMax });
  trip.cargoChill = EXP.cargoChillMax;
  trip.fx.push({ type: 'loaded', survivors: trip.survivors.length, cargo: totalCargo(trip.cargo) });
}

function finish(trip, outcome, reason) {
  trip.phase = 'done';
  const rescued = trip.survivors.filter((s) => s.freeze > 0).length;
  const frozen = trip.survivors.length - rescued;
  let finalOutcome = outcome;
  let finalReason = reason;
  if (outcome === 'home') {
    if (rescued > 0) {
      finalOutcome = 'rescue';
      finalReason = frozen > 0 ? 'someFrozen' : 'home';
    } else {
      finalOutcome = 'lost';
      finalReason = 'frozen';
    }
  }
  const delivered = finalOutcome === 'rescue' ? { ...trip.cargo } : { wood: 0, food: 0, medicine: 0 };
  const deliveredCount = totalCargo(delivered);
  const elapsed = Math.round(trip.elapsed);
  const penalty = Math.round(trip.penaltySeconds * 10) / 10;
  let score = 0;
  if (finalOutcome === 'rescue') {
    score = Math.max(0, 120 + rescued * 40 + deliveredCount * 10 + Math.max(0, 60 - elapsed) - Math.round(trip.penaltySeconds * 2));
  }
  trip.result = {
    outcome: finalOutcome,
    reason: finalReason,
    survivorsTotal: trip.survivors.length,
    survivorsRescued: rescued,
    survivorsFrozen: frozen,
    cargo: delivered,
    cargoLost: trip.cargoLost ? { ...trip.cargoLost } : null,
    elapsed,
    penaltySeconds: penalty,
    hits: trip.hits,
    score,
    reward: { ...delivered },
  };
  trip.fx.push({ type: finalOutcome === 'rescue' ? 'rescued' : 'failed', reason: finalReason });
  return trip.result;
}

function hitHazard(trip, hazard) {
  hazard.hit = true;
  trip.hits += 1;
  const v = trip.vehicle;
  const fx = { type: 'bump', kind: hazard.kind, x: hazard.x, dist: hazard.dist };
  if (hazard.kind === 'drift') {
    v.slowT = EXP.slowTime;
    trip.penaltySeconds += EXP.penaltyDrift;
  } else if (hazard.kind === 'slide') {
    v.skidT = EXP.skidTime;
    v.skidDir = hazard.skid;
    v.slowT = Math.max(v.slowT, 0.4);
    trip.penaltySeconds += EXP.penaltySlide;
  } else {
    // stalled car: lose one cargo unit; with no cargo it only costs time
    const key = LEG_KEYS.find((k) => trip.cargo[k] > 0);
    if (key) {
      trip.cargo[key] -= 1;
      if (!trip.cargoLost) trip.cargoLost = { wood: 0, food: 0, medicine: 0 };
      trip.cargoLost[key] += 1;
      fx.lost = key;
    } else {
      trip.penaltySeconds += EXP.penaltyCar;
    }
    v.slowT = Math.max(v.slowT, 0.8);
  }
  trip.fx.push(fx);
}

/**
 * Advances the trip by dt seconds with input { steer: -1..1, boost: bool, brake: bool }.
 * Returns trip.fx (events for sound and effects); the caller drains it.
 */
export function updateTrip(trip, dt, input = {}) {
  if (!(dt > 0) || trip.phase === 'done') return trip.fx;

  const v = trip.vehicle;
  trip.elapsed += dt;
  trip.timer -= dt;

  if (trip.phase === 'site') {
    trip.siteT -= dt;
    v.speed = 0;
    if (trip.siteT <= 0) {
      loadAtSite(trip);
      trip.phase = 'drive';
      trip.leg = 'back';
    }
    return trip.fx;
  }

  const cargoCount = totalCargo(trip.cargo);
  const weight = trip.leg === 'back' ? Math.max(EXP.minWeightFactor, 1 - EXP.weightPerCargo * cargoCount) : 1;
  let target = EXP.baseSpeed * weight;
  if (input.boost) target *= EXP.boostFactor;
  if (input.brake) target *= EXP.brakeFactor;
  if (v.slowT > 0) target *= EXP.slowFactor;
  const dv = clamp(target - v.speed, -EXP.accel * dt, EXP.accel * dt);
  v.speed = Math.max(0, v.speed + dv);

  let steer = clamp(Number(input.steer) || 0, -1, 1);
  if (v.skidT > 0) {
    v.skidT -= dt;
    v.x += v.skidDir * EXP.skidPush * dt;
    steer = 0;
  } else {
    const grip = 0.45 + 0.55 * Math.min(1, v.speed / EXP.baseSpeed);
    v.x += steer * EXP.steerSpeed * grip * dt;
  }
  if (v.slowT > 0) v.slowT -= dt;
  v.x = clamp(v.x, EXP.roadLeft + 5, EXP.roadRight - 5);

  const dir = trip.leg === 'out' ? 1 : -1;
  trip.dist = clamp(trip.dist + dir * v.speed * dt, 0, EXP.length);

  // hazards on this leg
  for (const h of activeHazards(trip)) {
    if (h.hit) continue;
    if (Math.hypot(h.dist - trip.dist, h.x - v.x) <= h.r + EXP.hazardSize) hitHazard(trip, h);
  }

  // freeze bars only tick once the survivors and cargo are on board
  if (trip.leg === 'back') {
    const warm = atWarmingStation(trip);
    const delta = warm ? EXP.warmRate * trip.warmFactor : -EXP.freezeDrain;
    for (const s of trip.survivors) s.freeze = clamp(s.freeze + delta * dt, 0, EXP.freezeMax);
    const chillDelta = warm ? EXP.warmRate * trip.warmFactor : -EXP.cargoChillDrain;
    trip.cargoChill = clamp(trip.cargoChill + chillDelta * dt, 0, EXP.cargoChillMax);
    if (warm && (trip.survivors.some((s) => s.freeze > 0 && s.freeze < EXP.freezeMax) || trip.cargoChill < EXP.cargoChillMax)) {
      trip.fx.push({ type: 'warm', dist: trip.dist, x: v.x });
    }
    if (trip.cargoChill <= 0 && cargoCount > 0 && !trip.cargoLost) {
      trip.cargoLost = { ...trip.cargo };
      for (const k of LEG_KEYS) trip.cargo[k] = 0;
      trip.fx.push({ type: 'cargoLost' });
    }
  }

  // arrival and loss checks
  if (trip.leg === 'out' && trip.dist >= EXP.length) {
    trip.dist = EXP.length;
    v.speed = 0;
    trip.phase = 'site';
    trip.siteT = EXP.siteStop;
    trip.fx.push({ type: 'site' });
  } else if (trip.leg === 'back' && trip.dist <= 0) {
    finish(trip, 'home', 'home');
  } else if (trip.timer <= 0) {
    finish(trip, 'lost', 'storm');
  } else if (trip.leg === 'back' && trip.survivors.length > 0 && trip.survivors.every((s) => s.freeze <= 0)) {
    finish(trip, 'lost', 'frozen');
  }
  return trip.fx;
}

/** Keyboard keys -> input. Arrow keys or WASD; boost = up, brake = down. */
export function inputFromKeys(keys) {
  const has = (k) => keys.has(k);
  let steer = 0;
  if (has('ArrowLeft') || has('a') || has('A')) steer -= 1;
  if (has('ArrowRight') || has('d') || has('D')) steer += 1;
  return {
    steer,
    boost: has('ArrowUp') || has('w') || has('W'),
    brake: has('ArrowDown') || has('s') || has('S'),
  };
}

/** Short text for a trip result: "Rescue!" or "Lost: the survivors froze". */
export function resultTitle(result) {
  if (!result) return '';
  if (result.outcome === 'rescue') {
    if (result.reason === 'someFrozen') return 'Rescued, but some froze';
    return 'Rescued!';
  }
  if (result.reason === 'storm') return 'Lost in the storm';
  if (result.reason === 'aborted') return 'Turned back';
  return 'Lost: the survivors froze';
}
