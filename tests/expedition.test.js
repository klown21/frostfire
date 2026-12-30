import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EXP,
  HAZARD_KINDS,
  activeHazards,
  atWarmingStation,
  createTrip,
  inputFromKeys,
  resultTitle,
  totalCargo,
  updateTrip,
} from '../public/src/expedition.js';
import { seeded } from './helpers.js';

const DT = 1 / 60;
const idle = { steer: 0, boost: false, brake: false };

/** Runs the trip for `seconds` with a fixed input. */
function run(trip, seconds, input = idle) {
  let t = 0;
  while (t < seconds && trip.phase !== 'done') {
    updateTrip(trip, DT, input);
    t += DT;
  }
  return trip;
}

/** Runs a trip and sends it straight to the site stop, so the return leg can be tested. */
function tripOnTheWayHome(rng, opts = {}) {
  const trip = createTrip({ rng, ...opts });
  trip.leg = 'back';
  trip.dist = 200;
  trip.vehicle.speed = EXP.baseSpeed;
  trip.survivors = [{ id: 1, freeze: EXP.freezeMax }];
  trip.cargo = { wood: 1, food: 2, medicine: 1 };
  trip.cargoChill = EXP.cargoChillMax;
  trip.hazardsBack = []; // isolate the test from hazards unless it places one
  trip.hazardsOut = [];
  return trip;
}

/** Careful driver: steers to the middle, and on the way home aims for the warming stations. */
function botInput(trip) {
  let targetX = 50;
  if (trip.leg === 'back') {
    const station = trip.stations.filter((s) => s.dist <= trip.dist + 4).sort((a, b) => b.dist - a.dist)[0];
    if (station && trip.dist - station.dist < 55) targetX = station.x;
  }
  const dx = targetX - trip.vehicle.x;
  const steer = dx > 2 ? 1 : dx < -2 ? -1 : 0;
  return { steer, boost: false, brake: false };
}

test('a trip has two warming stations and drifts, slides and stalled cars on the road', () => {
  const trip = createTrip({ rng: seeded(7) });
  assert.equal(trip.phase, 'drive');
  assert.equal(trip.leg, 'out');
  assert.equal(trip.dist, 0);
  assert.equal(trip.result, null);
  assert.deepEqual(trip.cargo, { wood: 0, food: 0, medicine: 0 });
  assert.equal(trip.survivors.length, 0);
  assert.equal(trip.stations.length, 2);
  const back = trip.hazardsBack.map((h) => h.kind);
  for (const kind of HAZARD_KINDS) assert.ok(back.includes(kind), `a ${kind} is on the way home`);
  for (const h of [...trip.hazardsOut, ...trip.hazardsBack]) {
    assert.ok(h.dist > 0 && h.dist < EXP.length, 'hazard is on the road');
    assert.ok(h.x > EXP.roadLeft && h.x < EXP.roadRight, 'hazard is inside the road edges');
  }
  for (const s of trip.stations) {
    for (const h of trip.hazardsBack) assert.ok(Math.abs(h.dist - s.dist) >= 18 - 0.001, 'no hazard sits on a station');
  }
});

test('steering moves the vehicle left and right and stops at the road edge', () => {
  const trip = createTrip({ rng: seeded(1) });
  trip.hazardsOut = [];
  const x0 = trip.vehicle.x;
  run(trip, 0.5, { ...idle, steer: 1 });
  assert.ok(trip.vehicle.x > x0, 'steer right moves right');
  run(trip, 2.5, { ...idle, steer: 1 });
  assert.equal(trip.vehicle.x, EXP.roadRight - 5, 'clamped at the right edge');
  run(trip, 3, { ...idle, steer: -1 });
  assert.equal(trip.vehicle.x, EXP.roadLeft + 5, 'clamped at the left edge');
});

test('speed control: boost is faster than cruise, brake is slower', () => {
  const measure = (input) => {
    const trip = createTrip({ rng: seeded(2) });
    trip.hazardsOut = [];
    run(trip, 2, input);
    return trip.dist;
  };
  const cruise = measure(idle);
  const boosted = measure({ ...idle, boost: true });
  const braked = measure({ ...idle, brake: true });
  assert.ok(boosted > cruise * 1.2, 'boost covers more road');
  assert.ok(braked < cruise * 0.75, 'brake covers less road');
});

test('cargo adds weight and slows the vehicle', () => {
  const travel = (cargo) => {
    const trip = tripOnTheWayHome(seeded(3));
    trip.cargo = cargo;
    trip.dist = 250;
    run(trip, 2);
    return 250 - trip.dist;
  };
  const empty = travel({ wood: 0, food: 0, medicine: 0 });
  const light = travel({ wood: 1, food: 0, medicine: 0 });
  const full = travel({ wood: 3, food: 2, medicine: 1 });
  assert.ok(light < empty, 'one crate slows the vehicle');
  assert.ok(full < light, 'six crates slow it more');
  assert.ok(full > empty * 0.55, 'the weight has a floor so the ride stays possible');
});

test('a drift costs time and speed, not the trip', () => {
  const trip = createTrip({ rng: seeded(4) });
  trip.hazardsOut = [{ id: 1, kind: 'drift', dist: trip.dist + 3, x: 50, r: EXP.hazardRadius.drift, skid: 1, hit: false }];
  run(trip, 0.2);
  assert.equal(trip.result, null, 'not an instant loss');
  assert.equal(trip.hits, 1);
  assert.ok(trip.penaltySeconds > 0, 'costs time');
  assert.ok(trip.vehicle.slowT > 0, 'slows the vehicle');
  run(trip, 1.5);
  assert.equal(trip.hits, 1, 'the same drift only hits once');
});

test('a slide pushes the vehicle sideways', () => {
  const trip = createTrip({ rng: seeded(5) });
  trip.hazardsOut = [{ id: 1, kind: 'slide', dist: trip.dist + 3, x: 50, r: EXP.hazardRadius.slide, skid: -1, hit: false }];
  const x0 = trip.vehicle.x;
  run(trip, 0.3);
  assert.equal(trip.hits, 1);
  assert.ok(trip.vehicle.x < x0, 'the slide moves the vehicle without steering');
  assert.equal(trip.result, null);
});

test('a stalled car costs one cargo unit, or time when the vehicle is empty', () => {
  const loaded = createTrip({ rng: seeded(6) });
  loaded.cargo = { wood: 2, food: 1, medicine: 1 };
  loaded.hazardsOut = [{ id: 1, kind: 'car', dist: loaded.dist + 3, x: 50, r: EXP.hazardRadius.car, skid: 1, hit: false }];
  run(loaded, 0.2);
  assert.equal(totalCargo(loaded.cargo), 3, 'one crate was lost');
  assert.equal(totalCargo(loaded.cargoLost), 1);
  assert.equal(loaded.result, null, 'not an instant loss');

  const empty = createTrip({ rng: seeded(6) });
  empty.hazardsOut = [{ id: 1, kind: 'car', dist: empty.dist + 3, x: 50, r: EXP.hazardRadius.car, skid: 1, hit: false }];
  run(empty, 0.2);
  assert.equal(empty.hits, 1);
  assert.ok(empty.penaltySeconds >= EXP.penaltyCar);
  assert.equal(empty.result, null);
});

test('the site loads survivors and cargo up to the slot limits, then the vehicle turns home', () => {
  const trip = createTrip({ rng: seeded(8) });
  trip.hazardsOut = [];
  trip.dist = EXP.length - 1;
  trip.stations = [];
  let guard = 0;
  while (trip.phase === 'drive' && guard++ < 600) updateTrip(trip, DT, idle);
  assert.equal(trip.phase, 'site');
  assert.equal(trip.leg, 'out');
  assert.equal(trip.vehicle.speed, 0, 'the vehicle stops at the site');
  run(trip, EXP.siteStop + 0.1);
  assert.equal(trip.phase, 'drive');
  assert.equal(trip.leg, 'back');
  assert.equal(trip.survivors.length, 1, 'base beds carry one survivor');
  assert.deepEqual(trip.cargo, { wood: 1, food: 2, medicine: 1 }, 'four slots: medicine, food, then wood');
  assert.ok(trip.cargoChill > EXP.cargoChillMax - 2, 'the cargo starts warm at the site');
  assert.ok(trip.survivors[0].freeze > EXP.freezeMax - 2, 'the survivor starts warm at the site');

  const big = createTrip({ rng: seeded(8), cargoSlots: 6, survivorSlots: 3 });
  big.hazardsOut = [];
  big.dist = EXP.length - 1;
  big.stations = [];
  guard = 0;
  while (big.phase === 'drive' && guard++ < 600) updateTrip(big, DT, idle);
  run(big, EXP.siteStop + 0.1);
  assert.equal(big.survivors.length, 3, 'beds carry more survivors');
  assert.equal(totalCargo(big.cargo), 6, 'storage carries all six crates');
});

test('freeze bars drain on the way home and a warming station refills them', () => {
  const trip = tripOnTheWayHome(seeded(9));
  trip.dist = 150; // between the two stations, away from both
  trip.vehicle.x = 50;
  run(trip, 3);
  assert.ok(trip.survivors[0].freeze < EXP.freezeMax, 'survivor freeze bar drains');
  assert.ok(trip.cargoChill < EXP.cargoChillMax, 'cargo chill bar drains');
  const before = { freeze: trip.survivors[0].freeze, chill: trip.cargoChill };

  // park on the first station (dist 90, x 28)
  trip.dist = 90;
  trip.vehicle.x = 28;
  assert.equal(atWarmingStation(trip), true);
  trip.vehicle.speed = 0;
  run(trip, 0.5);
  assert.ok(trip.survivors[0].freeze > before.freeze, 'standing at the station warms the survivor');
  assert.ok(trip.cargoChill > before.chill, 'and the cargo');
});

test('the fire pit upgrade warms faster', () => {
  const warm = (factor) => {
    const trip = tripOnTheWayHome(seeded(10), { warmFactor: factor });
    trip.dist = 90;
    trip.vehicle.x = 28;
    trip.survivors[0].freeze = 20;
    trip.cargoChill = 20;
    run(trip, 0.5);
    return trip.survivors[0].freeze;
  };
  assert.ok(warm(1.75) > warm(1), 'a higher fire pit level adds more warmth');
});

test('if every survivor freezes the trip is lost and nothing is delivered', () => {
  const trip = tripOnTheWayHome(seeded(11));
  trip.dist = 230;
  trip.vehicle.x = 50;
  trip.survivors[0].freeze = 25; // already very cold after a hard drive
  for (const s of trip.stations) s.x = 90; // out of reach
  run(trip, 25);
  assert.equal(trip.phase, 'done');
  assert.equal(trip.result.outcome, 'lost');
  assert.equal(trip.result.reason, 'frozen');
  assert.equal(trip.result.score, 0);
  assert.deepEqual(trip.result.reward, { wood: 0, food: 0, medicine: 0 });
  assert.equal(resultTitle(trip.result), 'Lost: the survivors froze');
});

test('if the storm timer runs out the trip is lost', () => {
  const trip = createTrip({ rng: seeded(12) });
  trip.hazardsOut = [];
  trip.timer = 0.5;
  run(trip, 1);
  assert.equal(trip.phase, 'done');
  assert.equal(trip.result.outcome, 'lost');
  assert.equal(trip.result.reason, 'storm');
  assert.equal(resultTitle(trip.result), 'Lost in the storm');
});

test('cargo that freezes on the road is lost, but the survivors can still make it home', () => {
  const trip = tripOnTheWayHome(seeded(13));
  trip.dist = 230;
  trip.vehicle.x = 50;
  trip.cargoChill = 2;
  trip.survivors[0].freeze = 100;
  for (const s of trip.stations) s.x = 90;
  run(trip, 0.7);
  assert.equal(totalCargo(trip.cargo), 0, 'the cargo froze');
  assert.equal(totalCargo(trip.cargoLost), 4);
  assert.equal(trip.result, null, 'the trip goes on');
});

test('a careful drive from camp to the site and back ends in a rescue with a score and a reward', () => {
  const trip = createTrip({ rng: seeded(21) });
  let t = 0;
  while (trip.phase !== 'done' && t < 120) {
    updateTrip(trip, DT, trip.phase === 'drive' ? botInput(trip) : idle);
    t += DT;
  }
  assert.equal(trip.phase, 'done');
  assert.equal(trip.result.outcome, 'rescue');
  assert.ok(trip.result.survivorsRescued >= 1, 'a survivor reached the camp');
  assert.equal(trip.result.survivorsFrozen, 0);
  assert.ok(totalCargo(trip.result.cargo) >= 1, 'cargo was delivered');
  assert.deepEqual(trip.result.reward, trip.result.cargo);
  assert.ok(trip.result.score > 100, 'a rescue scores');
  assert.equal(resultTitle(trip.result), 'Rescued!');
  assert.ok(trip.result.elapsed < EXP.stormSeconds, 'the storm did not catch the vehicle');
});

test('the trip rules are stable across seeds: a careful driver rescues on every road', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const trip = createTrip({ rng: seeded(seed) });
    let t = 0;
    while (trip.phase !== 'done' && t < 120) {
      updateTrip(trip, DT, trip.phase === 'drive' ? botInput(trip) : idle);
      t += DT;
    }
    assert.equal(trip.result.outcome, 'rescue', `seed ${seed} ends in a rescue`);
  }
});

test('keyboard input: arrows or WASD steer, boost and brake', () => {
  assert.deepEqual(inputFromKeys(new Set(['ArrowLeft'])), { steer: -1, boost: false, brake: false });
  assert.deepEqual(inputFromKeys(new Set(['ArrowRight'])), { steer: 1, boost: false, brake: false });
  assert.deepEqual(inputFromKeys(new Set(['a'])), { steer: -1, boost: false, brake: false });
  assert.deepEqual(inputFromKeys(new Set(['D'])), { steer: 1, boost: false, brake: false });
  assert.deepEqual(inputFromKeys(new Set(['ArrowUp'])), { steer: 0, boost: true, brake: false });
  assert.deepEqual(inputFromKeys(new Set(['s'])), { steer: 0, boost: false, brake: true });
  assert.deepEqual(inputFromKeys(new Set(['ArrowLeft', 'ArrowRight'])), { steer: 0, boost: false, brake: false });
  assert.deepEqual(inputFromKeys(new Set()), { steer: 0, boost: false, brake: false });
});

test('active hazards follow the leg', () => {
  const trip = createTrip({ rng: seeded(14) });
  assert.equal(activeHazards(trip), trip.hazardsOut);
  trip.leg = 'back';
  assert.equal(activeHazards(trip), trip.hazardsBack);
});
