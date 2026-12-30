import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CRATE_SPOTS,
  PEOPLE_SPOTS,
  RESCUE,
  clearedAt,
  createRescue,
  resultTitle,
  retryRescue,
  updateRescue,
} from '../public/src/rescue.js';
import { DT } from './helpers.js';

// ---------------------------------------------------------------- helpers

/** Drives the plow toward world point (x, y) until it is close or maxSeconds pass. */
function driveTo(run, x, y, maxSeconds = 30, stopAt = 4) {
  let t = 0;
  while (t < maxSeconds && run.phase !== 'won' && run.phase !== 'lost') {
    const p = run.plow;
    if (Math.hypot(x - p.x, y - p.y) <= stopAt) break;
    updateRescue(run, DT, { active: true, target: { x, y } });
    t += DT;
  }
  return t;
}

/** Advances time with no input (the plow coasts to a stop). */
function coast(run, seconds) {
  for (let t = 0; t < seconds; t += DT) updateRescue(run, DT, { active: false });
}

/** A careful scripted player: collects the given targets in order, then returns to camp. */
function playTrip(run, targets) {
  for (const t of targets) driveTo(run, t.x, t.y, 25, 3);
  driveTo(run, RESCUE.campX, RESCUE.campY - 6, 30, 6);
}

const pick = (list, i) => list[i];

// ---------------------------------------------------------------- initial state and timer

test('a new rescue run waits for the player: the timer is held before the first input', () => {
  const run = createRescue();
  assert.equal(run.phase, 'ready');
  assert.equal(run.timer, RESCUE.seconds);
  assert.equal(run.trailCount, 0);
  const start = { x: run.plow.x, y: run.plow.y };

  // Two full seconds pass with no input: nothing moves and the timer does not tick.
  for (let i = 0; i < 120; i++) updateRescue(run, DT, { active: false });
  assert.equal(run.phase, 'ready');
  assert.equal(run.timer, RESCUE.seconds, 'timer held before input');
  assert.equal(run.elapsed, 0);
  assert.deepEqual({ x: run.plow.x, y: run.plow.y }, start, 'the plow stays at the camp');
  assert.equal(run.trailCount, 0);

  // The first input starts the run and the timer begins to tick.
  updateRescue(run, DT, { active: true, ax: 0, ay: -1 });
  assert.equal(run.phase, 'running');
  assert.ok(run.timer < RESCUE.seconds, 'the timer runs after the first input');
});

test('the map holds six people, four crates, the camp and the heater state in one world', () => {
  const run = createRescue();
  assert.equal(run.people.length, 6);
  assert.equal(run.people.length, RESCUE.peopleTotal);
  assert.equal(run.crates.length, 4);
  assert.equal(run.crates.length, CRATE_SPOTS.length);
  assert.equal(run.people.length, PEOPLE_SPOTS.length);
  assert.equal(run.heater, false);
  assert.equal(run.cratesDelivered, 0);
  for (const p of run.people) {
    assert.equal(p.state, 'waiting');
    assert.equal(p.warmth, 100);
    assert.ok(p.x > 0 && p.x < RESCUE.worldW && p.y > 0 && p.y < RESCUE.worldH);
    assert.ok(Math.hypot(p.x - RESCUE.campX, p.y - RESCUE.campY) > RESCUE.campRadius, 'nobody starts inside the camp');
  }
  for (const c of run.crates) {
    assert.equal(c.state, 'ground');
    assert.ok(['wood', 'food', 'medicine'].includes(c.kind));
  }
  assert.deepEqual(run.trail.cells.length, RESCUE.cellCols * RESCUE.cellRows);
});

test('keyboard axes drive the plow and a tap target drives it to the point', () => {
  const run = createRescue();
  const y0 = run.plow.y;
  for (let i = 0; i < 30; i++) updateRescue(run, DT, { active: true, ax: 0, ay: -1 });
  assert.ok(run.plow.y < y0 - 5, 'keyboard up drives north');
  assert.equal(run.plow.x, RESCUE.campX, 'no sideways drift');

  const run2 = createRescue();
  driveTo(run2, 120, 300, 10, 5);
  assert.ok(Math.hypot(run2.plow.x - 120, run2.plow.y - 300) <= 5, 'the plow reaches the tap point');
});

// ---------------------------------------------------------------- trail

test('the plow clears a persistent snow trail that stays after the plow leaves', () => {
  const run = createRescue();
  const x = RESCUE.campX;
  const from = run.plow.y;
  for (let i = 0; i < 90; i++) updateRescue(run, DT, { active: true, ax: 0, ay: -1 });
  assert.ok(run.plow.y < from - 30, 'the plow moved north');
  assert.ok(run.trailCount > 0, 'cells were cleared');
  assert.equal(clearedAt(run, x, run.plow.y), true, 'snow behind the plow is cleared');
  assert.equal(clearedAt(run, x, from - 10), true, 'the whole path is cleared');

  // Far away, snow is still deep.
  assert.equal(clearedAt(run, 40, 40), false);

  // The trail persists: turn around, drive back, drive somewhere else. Cleared cells stay cleared.
  const cleared = run.trailCount;
  for (let i = 0; i < 60; i++) updateRescue(run, DT, { active: true, ax: 1, ay: 0 });
  assert.equal(clearedAt(run, x, from - 10), true, 'the trail persists after the plow leaves');
  assert.ok(run.trailCount >= cleared, 'the trail never fills back in');
  assert.equal(clearedAt(run, run.plow.x, run.plow.y), true, 'new ground under the plow is cleared too');

  // Driving in a loop does not add cells that were already cleared.
  const before = run.trailCount;
  driveTo(run, x, from - 10, 6, 5);
  assert.equal(run.trailCount >= before, true);
  const snapshot = Uint8Array.from(run.trail.cells);
  coast(run, 1);
  assert.deepEqual(run.trail.cells, snapshot, 'the trail does not change while the plow stands still');
});

// ---------------------------------------------------------------- pickup and camp delivery

test('driving close to a person loads them, and driving back to camp unloads and warms them', () => {
  const run = createRescue();
  const spot = pick(PEOPLE_SPOTS, 4); // (104, 224), nearest to the camp
  driveTo(run, spot.x, spot.y, 30, 3);
  const person = run.people[0];
  const target = run.people.find((p) => p.state === 'riding');
  assert.ok(target, 'a person was loaded when the plow came close');
  assert.equal(run.plow.carrying.people.length, 1);
  assert.equal(run.fx.some((e) => e.type === 'pickup' && e.kind === 'person'), true);
  assert.equal(run.rescued, 0, 'nobody is safe until they reach the camp');
  assert.ok(person);

  const coldBefore = target.warmth;
  driveTo(run, RESCUE.campX, RESCUE.campY - 6, 30, 6);
  assert.equal(target.state, 'rescued', 'unloaded at the camp');
  assert.equal(run.rescued, 1);
  assert.equal(run.plow.carrying.people.length, 0);
  assert.equal(run.fx.some((e) => e.type === 'unloadPerson'), true);

  // Rescued people walk to the fire and warm up (checked from a cold start at the camp).
  assert.ok(coldBefore <= 100);
  target.warmth = 40;
  const dropX = target.x;
  const dropY = target.y;
  coast(run, 2);
  assert.ok(target.warmth > 40, 'the rescued person warms up at the camp');
  assert.ok(target.warmth > 60, 'the camp stops the chill and warms quickly');
  const fromDrop = Math.hypot(dropX - target.seatX, dropY - target.seatY);
  const now = Math.hypot(target.x - target.seatX, target.y - target.seatY);
  assert.ok(now < fromDrop, 'the person walks toward the fire seat');
  assert.ok(target.atSeat || now < fromDrop - 5, 'the walk is visibly under way');
});

test('the plow carries at most two people at once', () => {
  const run = createRescue();
  // Three people close together in the same area: visit three spots in one trip.
  driveTo(run, pick(PEOPLE_SPOTS, 4).x, pick(PEOPLE_SPOTS, 4).y, 25, 3);
  driveTo(run, pick(PEOPLE_SPOTS, 0).x, pick(PEOPLE_SPOTS, 0).y, 25, 3);
  driveTo(run, pick(PEOPLE_SPOTS, 1).x, pick(PEOPLE_SPOTS, 1).y, 25, 3);
  const riding = run.people.filter((p) => p.state === 'riding');
  assert.equal(riding.length, RESCUE.maxPeople, 'two people are on the plow');
  const stillWaiting = run.people.filter((p) => p.state === 'waiting');
  assert.ok(stillWaiting.length >= 1, 'the third person was left behind');
});

// ---------------------------------------------------------------- crates and the heater

test('driving over a crate loads it and returning to camp delivers it', () => {
  const run = createRescue();
  const crate = run.crates[1]; // food crate, nearest to the camp
  driveTo(run, crate.x, crate.y, 30, 3);
  assert.equal(crate.state, 'riding');
  assert.equal(run.plow.carrying.crates.length, 1);
  assert.equal(run.cratesDelivered, 0, 'a crate on the plow is not delivered yet');

  driveTo(run, RESCUE.campX, RESCUE.campY - 6, 30, 6);
  assert.equal(crate.state, 'delivered');
  assert.equal(run.cratesDelivered, 1);
  assert.equal(run.delivered.food, 1);
  assert.equal(run.plow.carrying.crates.length, 0);
  assert.equal(run.heater, false, 'one crate is not enough for the heater');
  assert.equal(run.fx.some((e) => e.type === 'deliverCrate' && e.kind === 'food'), true);
});

test('the heater is built when the third crate arrives, and only once', () => {
  const run = createRescue();
  playTrip(run, [run.crates[1]]); // food crate
  playTrip(run, [run.crates[0]]); // wood crate
  assert.equal(run.cratesDelivered, 2);
  assert.equal(run.heater, false, 'two crates: no heater yet');

  // The third crate arrives, and the plow also delivers the fourth on the same stop.
  driveTo(run, run.crates[3].x, run.crates[3].y, 30, 3);
  driveTo(run, run.crates[2].x, run.crates[2].y, 30, 3);
  driveTo(run, RESCUE.campX, RESCUE.campY - 6, 30, 6);
  assert.equal(run.cratesDelivered, 4);
  assert.equal(run.heater, true, 'three crates build the heater');
  assert.equal(run.fx.filter((e) => e.type === 'heater').length, 1, 'the heater is built once');
  assert.deepEqual(run.delivered, { wood: 2, food: 1, medicine: 1 });

  // With the heater built, a rescued person warms up faster at the camp.
  const without = createRescue();
  const withHeater = createRescue();
  withHeater.heater = true;
  for (const r of [without, withHeater]) {
    const p = r.people[0];
    p.state = 'rescued';
    p.x = RESCUE.campX;
    p.y = RESCUE.campY - 10;
    p.warmth = 40;
  }
  for (let i = 0; i < 60; i++) {
    updateRescue(without, DT, { active: true, ax: 0, ay: 0 });
    updateRescue(withHeater, DT, { active: true, ax: 0, ay: 0 });
  }
  assert.ok(withHeater.people[0].warmth > without.people[0].warmth, 'the heater warms people faster');
});

// ---------------------------------------------------------------- win and loss

test('a full careful run rescues all six people, builds the heater and wins before the timer ends', () => {
  const run = createRescue();
  const [p1, p2, p3, p4, p5, p6] = run.people;
  const [c1, c2, c3] = run.crates;
  // Three trips: two people and two crates, then two people and one crate, then the last pair.
  playTrip(run, [p5, c2, p1, c1]);
  assert.equal(run.rescued, 2);
  assert.equal(run.cratesDelivered, 2);
  assert.equal(run.heater, false);
  playTrip(run, [p2, c3, p3]);
  assert.equal(run.rescued, 4);
  assert.equal(run.cratesDelivered, 3);
  assert.equal(run.heater, true, 'heater built after the third crate');
  playTrip(run, [p4, p6]);
  assert.equal(run.phase, 'won');
  assert.equal(run.rescued, 6);
  assert.equal(run.people.every((p) => p.state === 'rescued'), true);
  assert.equal(run.frozen, 0);
  const r = run.result;
  assert.equal(r.outcome, 'won');
  assert.equal(r.reason, 'all');
  assert.equal(r.rescued, 6);
  assert.equal(r.total, 6);
  assert.equal(r.heater, true);
  assert.equal(r.cratesDelivered, 3);
  assert.ok(r.elapsed < RESCUE.seconds, `won in ${r.elapsed} s, before the timer`);
  assert.ok(r.score >= 6 * RESCUE.scorePerson + 3 * RESCUE.scoreCrate + RESCUE.scoreHeater, 'score counts people, crates and the heater');
  assert.deepEqual(r.reward, { wood: 3, food: 2, medicine: 1 });
  assert.equal(resultTitle(r), 'All six are safe!');
  assert.equal(run.fx.some((e) => e.type === 'won'), true);

  // The timer stops and the world no longer changes after the win.
  const timer = run.timer;
  const px = run.plow.x;
  coast(run, 2);
  assert.equal(run.timer, timer);
  assert.equal(run.plow.x, px);
});

test('timeout loss: the timer runs out and the run is lost with no reward', () => {
  const run = createRescue();
  updateRescue(run, DT, { active: true, ax: 0, ay: 0 }); // start the timer
  coast(run, RESCUE.seconds + 1);
  assert.equal(run.phase, 'lost');
  assert.equal(run.result.outcome, 'lost');
  assert.equal(run.result.reason, 'timeout');
  assert.equal(run.result.rescued, 0);
  assert.ok(run.result.elapsed >= RESCUE.seconds);
  assert.equal(run.result.score, 0);
  assert.deepEqual(run.result.reward, { wood: 0, food: 0, medicine: 0 });
  assert.equal(resultTitle(run.result), 'Lost in the storm');
  assert.equal(run.fx.some((e) => e.type === 'lost'), true);
  // Waiting people froze during the storm; frozen people cannot be rescued.
  assert.ok(run.frozen > 0);
  assert.equal(run.people.filter((p) => p.state === 'waiting').length, 0);
});

test('timeout loss with partial progress gives no reward and no score', () => {
  const run = createRescue();
  playTrip(run, [run.people[4], run.people[0], run.crates[1]]);
  assert.equal(run.rescued, 2);
  assert.equal(run.cratesDelivered, 1);
  assert.equal(run.phase, 'running');
  coast(run, RESCUE.seconds);
  assert.equal(run.phase, 'lost');
  assert.equal(run.result.reason, 'timeout');
  assert.equal(run.result.rescued, 2, 'the two saved people stay saved');
  assert.equal(run.result.score, 0);
  assert.deepEqual(run.result.reward, { wood: 0, food: 0, medicine: 0 });
});

// ---------------------------------------------------------------- extra attempt

test('an extra attempt after a loss adds time, thaws frozen people and keeps saved people', () => {
  const run = createRescue();
  playTrip(run, [run.people[4], run.people[0]]);
  coast(run, RESCUE.seconds);
  assert.equal(run.phase, 'lost');
  assert.ok(run.frozen > 0);
  const frozenBefore = run.frozen;

  assert.equal(retryRescue(run), true);
  assert.equal(run.phase, 'running');
  assert.equal(run.timer, RESCUE.retrySeconds);
  assert.equal(run.result, null);
  assert.equal(run.rescued, 2, 'saved people stay saved');
  assert.equal(run.frozen, 0, 'frozen people thaw back to waiting');
  assert.equal(run.frozen < frozenBefore, true);
  for (const p of run.people) {
    assert.notEqual(p.state, 'frozen');
    if (p.state === 'waiting') assert.equal(p.warmth, RESCUE.thawWarmth);
  }
  assert.equal(retryRescue(run), false, 'no retry while the run is running');
});

test('an extra attempt is refused on a won run and on a fresh run', () => {
  const fresh = createRescue();
  assert.equal(retryRescue(fresh), false, 'not on a fresh run');
  const run = createRescue();
  const [p1, p2, p3, p4, p5, p6] = run.people;
  playTrip(run, [p5, p1]);
  playTrip(run, [p2, p3]);
  playTrip(run, [p4, p6]);
  assert.equal(run.phase, 'won');
  assert.equal(retryRescue(run), false, 'not after a win');
  assert.equal(run.phase, 'won');
});
