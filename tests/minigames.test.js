import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FIELD,
  FISH,
  MINI,
  angleDiff,
  createChop,
  createFish,
  createRescue,
  fishInGate,
  fishPos,
  tapChop,
  tapFish,
  tapRescue,
  updateChop,
  updateFish,
  updateRescue,
} from '../public/src/minigames.js';
import { CFG } from '../public/src/rules.js';
import { fixed, seq } from './helpers.js';

const close = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be close to ${expected}`);

// ---------------------------------------------------------------- chop

test('chop: logs spawn, fall down and gold logs are rarer than normal logs', () => {
  const round = createChop();
  const rng = fixed(0.5); // above goldChance: always a normal log
  updateChop(round, 0.5, 1, rng);
  assert.equal(round.items.length, 1);
  const [log] = round.items;
  assert.equal(log.type, 'log');
  assert.equal(log.value, CFG.firePerLog);
  assert.ok(log.x >= 13 && log.x <= FIELD.w - 13, 'log stays inside the field');
  close(log.y, -MINI.chop.radius - 1 + MINI.chop.speed(1) * 0.5);

  const gold = createChop();
  updateChop(gold, 0.5, 1, fixed(0.01)); // below goldChance: a gold log
  assert.equal(gold.items[0].type, 'gold');
  assert.equal(gold.items[0].value, CFG.firePerLog * 2);
});

test('chop: tapping a log gathers it, empty taps do nothing', () => {
  const round = createChop();
  updateChop(round, 0.5, 1, fixed(0.5));
  const log = round.items[0];

  assert.equal(tapChop(round, log.x + 30, log.y + 30), null, 'tap far away hits nothing');
  assert.equal(round.items.length, 1);
  assert.equal(round.hits, 0);

  const hit = tapChop(round, log.x, log.y);
  assert.equal(hit.value, CFG.firePerLog);
  assert.equal(hit.itemType, 'log');
  assert.equal(round.items.length, 0);
  assert.equal(round.hits, 1);
});

test('chop: the tap area is generous around the log but not unlimited', () => {
  const round = createChop();
  updateChop(round, 0.5, 1, fixed(0.5));
  const log = round.items[0];
  assert.ok(MINI.chop.hitRadius > MINI.chop.radius, 'tap radius is larger than the log');
  assert.ok(tapChop(round, log.x + MINI.chop.hitRadius - 0.5, log.y), 'a tap just inside the reach hits');
  assert.equal(round.hits, 1);
  assert.equal(tapChop(round, log.x + MINI.chop.hitRadius - 0.5, log.y), null, 'already gathered');

  const round2 = createChop();
  updateChop(round2, 0.5, 1, fixed(0.5));
  const log2 = round2.items[0];
  assert.equal(tapChop(round2, log2.x + MINI.chop.hitRadius + 0.5, log2.y), null, 'a tap just outside the reach misses');
});

test('chop: logs that fall off the bottom are counted as missed', () => {
  const round = createChop();
  updateChop(round, 0.21, 1, fixed(0.5)); // spawns one log near the top
  const log = round.items[0];
  const fallTime = (FIELD.h + log.r + 5 - log.y) / MINI.chop.speed(1);
  updateChop(round, fallTime, 1, fixed(0.5));
  assert.equal(round.items.some((it) => it.id === log.id), false);
  assert.ok(round.misses >= 1);
});

test('chop: later nights spawn faster and logs fall faster', () => {
  for (let n = 1; n < 10; n++) {
    assert.ok(MINI.chop.interval(n + 1) <= MINI.chop.interval(n));
    assert.ok(MINI.chop.speed(n + 1) > MINI.chop.speed(n));
  }
  assert.ok(MINI.chop.interval(8) < MINI.chop.interval(1));
  assert.ok(MINI.chop.interval(20) >= 0.42, 'spawn rate has a floor');

  const night1 = createChop();
  const night5 = createChop();
  for (let i = 0; i < 300; i++) {
    updateChop(night1, 0.05, 1, fixed(0.5));
    updateChop(night5, 0.05, 5, fixed(0.5));
  }
  assert.ok(night5.misses > night1.misses, 'faster logs are missed sooner when nobody taps');
});

// ---------------------------------------------------------------- ice fish

test('fish: swims around the hole and passes the gate', () => {
  const round = createFish(1);
  close(round.angle, FISH.zone - FISH.startBack);
  assert.equal(fishInGate(round, 1), false);

  updateFish(round, 1, 1);
  close(round.angle, FISH.zone - FISH.startBack + MINI.fish.speed(1));

  // after startBack / speed seconds the fish is in the gate
  const round2 = createFish(1);
  updateFish(round2, FISH.startBack / MINI.fish.speed(1), 1);
  assert.equal(fishInGate(round2, 1), true);
});

test('fish: the fish stays on its ring around the hole', () => {
  const round = createFish(2);
  for (let i = 0; i < 100; i++) updateFish(round, 0.1, 2);
  const p = fishPos(round);
  close(Math.hypot(p.x - FISH.cx, p.y - FISH.cy), FISH.r, 1e-9);
});

test('fish: tapping in the gate hooks a fish; tapping too early spooks it', () => {
  const round = createFish(1);

  const early = tapFish(round, 1);
  assert.equal(early.status, 'spook');
  assert.equal(round.catches, 0);
  assert.equal(round.misses, 1);
  close(round.angle, FISH.zone - FISH.startBack);
  assert.ok(round.cooldown > 0);

  // wait out the spook cooldown and swim into the gate
  updateFish(round, MINI.fish.spookCooldown + 0.01, 1);
  round.angle = FISH.zone;
  const caught = tapFish(round, 1);
  assert.equal(caught.status, 'catch');
  assert.equal(caught.value, CFG.warmthPerFish);
  assert.equal(round.catches, 1);
  assert.ok(round.cooldown > 0);
});

test('fish: the gate edge counts as a catch, just outside does not', () => {
  const inside = createFish(3);
  inside.angle = FISH.zone - MINI.fish.zone(3) + 1e-6;
  assert.equal(tapFish(inside, 3).status, 'catch');

  const outside = createFish(3);
  outside.angle = FISH.zone - MINI.fish.zone(3) - 0.02;
  assert.equal(tapFish(outside, 3).status, 'spook');
});

test('fish: the fish dives to the far side after a catch and must come around again', () => {
  const round = createFish(1);
  round.angle = FISH.zone;
  assert.equal(tapFish(round, 1).status, 'catch');
  assert.ok(Math.abs(angleDiff(round.angle, FISH.zone)) > Math.PI - 1e-9, 'fish is on the far side');

  assert.deepEqual(tapFish(round, 1), { status: 'wait' }, 'ignored during the cooldown');

  const halfTurn = (Math.PI - MINI.fish.zone(1)) / MINI.fish.speed(1) + MINI.fish.catchCooldown + 0.03;
  updateFish(round, halfTurn, 1);
  assert.equal(fishInGate(round, 1), true);
  assert.equal(tapFish(round, 1).status, 'catch');
  assert.equal(round.catches, 2);
});

test('fish: spamming taps never catches anything', () => {
  const round = createFish(1);
  for (let i = 0; i < 300; i++) {
    updateFish(round, 1 / 30, 1);
    const res = tapFish(round, 1);
    assert.notEqual(res.status, 'catch', 'a spam tap must never hook a fish');
  }
  assert.equal(round.catches, 0);
  assert.ok(round.misses > 0);
});

test('fish: later nights are faster with a narrower gate, down to a fair floor', () => {
  for (let n = 1; n < 12; n++) {
    assert.ok(MINI.fish.speed(n + 1) > MINI.fish.speed(n));
    assert.ok(MINI.fish.zone(n + 1) <= MINI.fish.zone(n));
  }
  assert.ok(MINI.fish.zone(9) < MINI.fish.zone(1));
  assert.ok(MINI.fish.zone(30) >= 0.32, 'gate width has a floor');
  assert.ok(MINI.fish.zone(30) > 0, 'gate always has a usable window');
});

// ---------------------------------------------------------------- rescue

test('rescue: a survivor is buried after a short delay and starts with full freeze time', () => {
  const round = createRescue();
  const { spawned } = updateRescue(round, MINI.rescue.firstSpawn + 0.01, 1, 3, fixed(0.5));
  assert.equal(spawned.length, 1);
  assert.equal(round.buried.length, 1);
  const b = spawned[0];
  assert.equal(b.need, 2);
  assert.equal(b.digs, 0);
  close(b.life, MINI.rescue.life(1));
  assert.ok(b.x >= 17 && b.x <= 83);
  assert.ok(b.y >= 32 && b.y <= 114);
});

test('rescue: two taps pull a survivor out; taps far away do nothing', () => {
  const round = createRescue();
  updateRescue(round, 0.5, 1, 3, fixed(0.5));
  const b = round.buried[0];

  assert.equal(tapRescue(round, 2, 2), null, 'far tap misses');
  assert.equal(b.digs, 0);

  const first = tapRescue(round, b.x, b.y - 4);
  assert.equal(first.status, 'dug');
  assert.equal(b.digs, 1);
  assert.equal(round.buried.length, 1);

  updateRescue(round, MINI.rescue.tapCooldown + 0.01, 1, 3, fixed(0.5));
  const second = tapRescue(round, b.x, b.y - 4);
  assert.equal(second.status, 'rescued');
  assert.equal(round.buried.length, 0);
  assert.equal(round.rescued, 1);
  assert.equal(round.lost, 0);
});

test('rescue: rapid taps inside the cooldown do not dig twice', () => {
  const round = createRescue();
  updateRescue(round, 0.5, 1, 3, fixed(0.5));
  const b = round.buried[0];
  assert.equal(tapRescue(round, b.x, b.y - 4).status, 'dug');
  assert.equal(tapRescue(round, b.x, b.y - 4), null, 'same moment: blocked by cooldown');
  assert.equal(b.digs, 1);
  assert.equal(round.rescued, 0);
});

test('rescue: a survivor left in the snow freezes and is reported as lost', () => {
  const round = createRescue();
  updateRescue(round, 0.5, 1, 3, fixed(0.5));
  const b = round.buried[0];
  const { lost } = updateRescue(round, MINI.rescue.life(1), 1, 0, fixed(0.5));
  assert.equal(lost.length, 1);
  assert.equal(lost[0].id, b.id);
  assert.equal(round.buried.length, 0);
  assert.equal(round.lost, 1);
  assert.equal(round.rescued, 0);
});

test('rescue: no more than the allowed number of survivors are buried at once', () => {
  const round = createRescue();
  for (let i = 0; i < 200; i++) updateRescue(round, 0.05, 1, 2, fixed(0.5));
  assert.equal(round.buried.length, 2);
  assert.ok(round.spawned >= 2);

  const solo = createRescue();
  for (let i = 0; i < 200; i++) updateRescue(solo, 0.05, 1, 1, fixed(0.5));
  assert.equal(solo.buried.length, 1);
});

test('rescue: later nights give less time and bury survivors faster, with a floor', () => {
  for (let n = 1; n < 10; n++) {
    assert.ok(MINI.rescue.life(n + 1) <= MINI.rescue.life(n));
    assert.ok(MINI.rescue.interval(n + 1) <= MINI.rescue.interval(n));
  }
  assert.ok(MINI.rescue.life(7) < MINI.rescue.life(1));
  assert.ok(MINI.rescue.interval(9) < MINI.rescue.interval(1));
  assert.ok(MINI.rescue.life(40) >= 2.6, 'freeze time has a floor');
  assert.ok(MINI.rescue.interval(40) >= 1.0, 'spawn interval has a floor');
});

test('rescue: the first tap on a survivor always works, even at round time zero', () => {
  const round = createRescue();
  round.t = 5;
  updateRescue(round, MINI.rescue.firstSpawn + 0.01, 1, 3, fixed(0.5));
  const b = round.buried[0];
  assert.ok(b, 'a survivor is buried');
  assert.equal(tapRescue(round, b.x, b.y).status, 'dug');
});

test('rescue: spawn placement keeps survivors apart when there is room', () => {
  const round = createRescue();
  // rng alternates two values to produce attempts until a free spot is found
  const rng = seq(0.5, 0.5, 0.5, 0.5, 0.1, 0.1, 0.1, 0.1, 0.9, 0.9, 0.9, 0.9);
  for (let i = 0; i < 3; i++) updateRescue(round, 1.3, 1, 3, rng);
  for (let i = 0; i < round.buried.length; i++) {
    for (let j = i + 1; j < round.buried.length; j++) {
      const a = round.buried[i];
      const b = round.buried[j];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0, 'two survivors never share the same spot');
    }
  }
});
