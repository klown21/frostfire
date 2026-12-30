import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RESOURCE_KEYS,
  UPGRADES,
  UPGRADE_KEYS,
  addResources,
  awardRescue,
  buyUpgrade,
  cargoSlots,
  createProgress,
  normalizeProgress,
  rewardForRun,
  rewardText,
  survivorSlots,
  upgradeCost,
  warmFactor,
} from '../public/src/camp.js';

test('camp progress starts empty with exactly three upgrades', () => {
  const p = createProgress();
  assert.deepEqual(p, { wood: 0, food: 0, medicine: 0, rescued: 0, upgrades: { beds: 0, firepit: 0, storage: 0 } });
  assert.deepEqual([...UPGRADE_KEYS], ['beds', 'firepit', 'storage']);
  assert.equal(UPGRADE_KEYS.length, 3, 'three upgrades only');
});

test('normalizeProgress repairs broken or missing saved data', () => {
  assert.deepEqual(normalizeProgress(null), createProgress());
  assert.deepEqual(normalizeProgress('junk'), createProgress());
  const p = normalizeProgress({ wood: '4', food: -2, medicine: 1.9, upgrades: { beds: 99, firepit: 'x', storage: 1 } });
  assert.equal(p.wood, 4);
  assert.equal(p.food, 0);
  assert.equal(p.medicine, 1);
  assert.equal(p.upgrades.beds, UPGRADES.beds.max, 'clamped to the maximum');
  assert.equal(p.upgrades.firepit, 0);
  assert.equal(p.upgrades.storage, 1);
});

test('hauled resources are added and reported', () => {
  const p = createProgress();
  assert.deepEqual(addResources(p, { wood: 3, food: 2, medicine: 1 }), { wood: 3, food: 2, medicine: 1 });
  assert.equal(p.wood, 3);
  assert.equal(p.food, 2);
  assert.equal(p.medicine, 1);
  assert.equal(addResources(p, { wood: 1 }).wood, 1);
  assert.equal(awardRescue(p, 2), 2);
  assert.equal(rewardText({ wood: 3, food: 2, medicine: 0 }), '+3 🪵  +2 🍖');
  assert.equal(rewardText({}), 'no supplies this time');
});

test('an upgrade costs resources, gives its level and stops at the maximum', () => {
  const p = createProgress();
  const cost = upgradeCost(p, 'beds');
  assert.deepEqual(cost, { wood: 4, food: 2, medicine: 0 });
  assert.deepEqual(buyUpgrade(p, 'beds'), { ok: false, reason: 'resources', cost }, 'not enough resources yet');

  addResources(p, { wood: 40, food: 30, medicine: 20 });
  let total = { wood: 0, food: 0, medicine: 0 };
  for (let level = 1; level <= UPGRADES.beds.max; level++) {
    const before = upgradeCost(p, 'beds');
    for (const k of RESOURCE_KEYS) total[k] += before[k];
    const res = buyUpgrade(p, 'beds');
    assert.equal(res.ok, true);
    assert.equal(res.level, level);
    assert.deepEqual(res.cost, before);
  }
  assert.equal(p.upgrades.beds, UPGRADES.beds.max);
  assert.deepEqual(buyUpgrade(p, 'beds'), { ok: false, reason: 'max', level: UPGRADES.beds.max }, 'no level 4');
  assert.equal(p.wood, 40 - total.wood);
  assert.equal(p.food, 30 - total.food);
  assert.equal(p.medicine, 20 - total.medicine);
  assert.equal(upgradeCost(p, 'beds'), null);
  assert.deepEqual(buyUpgrade(p, 'tower'), { ok: false, reason: 'unknown' }, 'only the three upgrades exist');
});

test('each level costs more than the one before', () => {
  for (const key of UPGRADE_KEYS) {
    let prev = 0;
    for (let level = 0; level < UPGRADES[key].max; level++) {
      const cost = UPGRADES[key].cost(level);
      const sum = cost.wood + cost.food + cost.medicine;
      if (level > 0) assert.ok(sum > prev, `${key} level ${level + 1} costs more than level ${level}`);
      prev = sum;
    }
  }
});

test('upgrades only change trip numbers: beds, storage and the warming stations', () => {
  const p = createProgress();
  assert.equal(cargoSlots(p), 4);
  assert.equal(survivorSlots(p), 1);
  assert.equal(warmFactor(p), 1);

  addResources(p, { wood: 100, food: 100, medicine: 100 });
  buyUpgrade(p, 'beds');
  buyUpgrade(p, 'storage');
  buyUpgrade(p, 'firepit');
  assert.equal(survivorSlots(p), 2, 'beds carry one more survivor');
  assert.equal(cargoSlots(p), 6, 'storage carries two more crates');
  assert.equal(warmFactor(p), 1.25, 'the fire pit warms 25% faster per level');
});

test('a camp-emergency run earns resources from nights survived', () => {
  assert.deepEqual(rewardForRun(0), { wood: 0, food: 0, medicine: 0 });
  assert.deepEqual(rewardForRun(1), { wood: 1, food: 1, medicine: 0 });
  assert.deepEqual(rewardForRun(4), { wood: 4, food: 2, medicine: 2 });
  assert.deepEqual(rewardForRun(-3), { wood: 0, food: 0, medicine: 0 });
});
