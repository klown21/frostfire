import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CFG,
  addWarmth,
  checkGameOver,
  completeNight,
  createCamp,
  fireDecay,
  loseCrew,
  makeNightPlan,
  stepCamp,
  stokeFire,
  warmthDecay,
} from '../public/src/rules.js';
import { fixed } from './helpers.js';

const close = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be close to ${expected}`);

function campAt(patch) {
  return Object.assign(createCamp(), patch);
}

test('new camp starts with the documented values', () => {
  const camp = createCamp();
  assert.deepEqual(camp, { fire: 70, warmth: 100, crew: 3, night: 1, score: 0, over: null });
});

test('fire burns down at the night rate', () => {
  const camp = createCamp();
  stepCamp(camp, 10);
  close(camp.fire, 70 - fireDecay(1) * 10);
  assert.equal(camp.over, null);
});

test('fire never drops below zero and the run ends when the fire dies', () => {
  const camp = campAt({ fire: 2, warmth: 80 });
  stepCamp(camp, 1);
  assert.equal(camp.fire, 1);
  assert.equal(camp.over, null);

  stepCamp(camp, 5);
  assert.equal(camp.fire, 0);
  assert.equal(camp.over, 'fire');
});

test('a weak fire (below 60) drains warmth at the night rate', () => {
  const camp = campAt({ fire: 50, warmth: 50 });
  stepCamp(camp, 1);
  close(camp.fire, 49);
  close(camp.warmth, 50 - warmthDecay(1));
});

test('a freezing fire (below 30) drains warmth faster', () => {
  const camp = campAt({ fire: 20, warmth: 50 });
  stepCamp(camp, 1);
  close(camp.fire, 19);
  close(camp.warmth, 50 - warmthDecay(1) * CFG.coldPenalty);
  assert.ok(warmthDecay(1) * CFG.coldPenalty > warmthDecay(1));
});

test('a strong fire (60 or more) warms the crew, up to the cap', () => {
  const camp = campAt({ fire: 80, warmth: 50 });
  stepCamp(camp, 1);
  close(camp.warmth, 50 + CFG.warmthRegen);

  const warm = campAt({ fire: 90, warmth: 99.5 });
  stepCamp(warm, 1);
  assert.equal(warm.warmth, CFG.warmthMax);
});

test('fire exactly at the thresholds counts as weak / freezing', () => {
  const weak = campAt({ fire: 60, warmth: 50 });
  stepCamp(weak, 0.0001);
  assert.ok(weak.warmth < 50, 'fire just below 60 must drain warmth');

  const strong = campAt({ fire: 60.01, warmth: 50 });
  stepCamp(strong, 0.0001);
  assert.ok(strong.warmth > 50, 'fire at or above 60 must warm the crew');
});

test('warmth at zero freezes the camp even when the fire is still burning', () => {
  const camp = campAt({ fire: 50, warmth: 0.5, night: 1 });
  stepCamp(camp, 1);
  assert.equal(camp.warmth, 0);
  assert.ok(camp.fire > 0);
  assert.equal(camp.over, 'frozen');
});

test('losing the last crew member ends the run', () => {
  const camp = createCamp();
  assert.equal(loseCrew(camp, 1), 2);
  assert.equal(camp.over, null);
  assert.equal(loseCrew(camp, 1), 1);
  assert.equal(camp.over, null);
  assert.equal(loseCrew(camp, 1), 0);
  assert.equal(camp.over, 'frozen');
});

test('stoking the fire adds wood and the rest is wasted at 100', () => {
  const camp = campAt({ fire: 70 });
  assert.equal(stokeFire(camp, 5), 5);
  assert.equal(camp.fire, 75);
  assert.equal(stokeFire(camp, 50), 25);
  assert.equal(camp.fire, CFG.fireMax);
  assert.equal(stokeFire(camp, 5), 0);
  assert.equal(camp.fire, CFG.fireMax);
});

test('adding fish warmth raises warmth up to 100', () => {
  const camp = campAt({ warmth: 60 });
  assert.equal(addWarmth(camp, CFG.warmthPerFish), 7);
  assert.equal(camp.warmth, 67);
  assert.equal(addWarmth(camp, 50), 33);
  assert.equal(camp.warmth, CFG.warmthMax);
  assert.equal(addWarmth(camp, 7), 0);
});

test('nothing can be gained or lost after the run is over', () => {
  const camp = campAt({ fire: 0, over: 'fire', warmth: 50, crew: 2, score: 3, night: 4 });
  assert.equal(stokeFire(camp, 10), 0);
  assert.equal(addWarmth(camp, 10), 0);
  assert.equal(loseCrew(camp, 1), 2);
  assert.equal(completeNight(camp), false);
  stepCamp(camp, 10);
  assert.deepEqual(camp, { fire: 0, warmth: 50, crew: 2, score: 3, night: 4, over: 'fire' });
});

test('checkGameOver reports and keeps the first cause of failure', () => {
  const camp = campAt({ fire: 0, warmth: 0, crew: 0 });
  assert.equal(checkGameOver(camp), 'fire');
  assert.equal(camp.over, 'fire');
  assert.equal(checkGameOver(camp), 'fire');
});

test('difficulty ramps every night: fire and warmth drain faster', () => {
  for (let n = 1; n < 14; n++) {
    assert.ok(fireDecay(n + 1) > fireDecay(n), `fire decay must rise at night ${n + 1}`);
    assert.ok(warmthDecay(n + 1) > warmthDecay(n), `warmth decay must rise at night ${n + 1}`);
  }
  assert.ok(fireDecay(5) > fireDecay(1) * 2);
  close(fireDecay(1), CFG.fireDecayBase);
  close(warmthDecay(1), CFG.warmthDecayBase);
});

test('the same time step burns more fire on a later night', () => {
  const first = campAt({ night: 1, fire: 62, warmth: 50 });
  const later = campAt({ night: 4, fire: 62, warmth: 50 });
  stepCamp(first, 5);
  stepCamp(later, 5);
  assert.ok(later.fire < first.fire);
  assert.ok(first.fire < CFG.warmFire && first.warmth < 50, 'night 1 drops below the warm threshold');
  assert.ok(later.warmth < first.warmth, 'night 4 loses warmth faster');
});

test('a night is three tasks: chop first, then fish and rescue in either order', () => {
  assert.deepEqual(makeNightPlan(fixed(0.2)), ['chop', 'fish', 'rescue']);
  assert.deepEqual(makeNightPlan(fixed(0.8)), ['chop', 'rescue', 'fish']);
  assert.equal(makeNightPlan(fixed(0.5)).length, 3);
  assert.ok(makeNightPlan(fixed(0.5))[0] === 'chop');
  for (let i = 0; i < 20; i++) {
    const plan = makeNightPlan();
    assert.equal(plan.length, 3);
    assert.equal(plan[0], 'chop');
    assert.deepEqual([...plan].sort(), ['chop', 'fish', 'rescue']);
  }
});

test('completing a night adds one point and starts the next night', () => {
  const camp = createCamp();
  assert.equal(completeNight(camp), true);
  assert.equal(camp.score, 1);
  assert.equal(camp.night, 2);
  assert.equal(completeNight(camp), true);
  assert.equal(completeNight(camp), true);
  assert.equal(camp.score, 3);
  assert.equal(camp.night, 4);
});
