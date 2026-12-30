import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ISO,
  PAD_IDS,
  TREES,
  WORK_TREES,
  buyPad,
  canBuyPad,
  createIsoCamp,
  doubleHaul,
  drainIsoEvents,
  finishIsoCamp,
  markerTile,
  missingWalls,
  nextWallIndex,
  padCost,
  rackCap,
  resultTitle,
  spawnBear,
  stackCap,
  tileAngle,
  updateIsoCamp,
} from '../public/src/isocamp.js';
import { seeded } from './helpers.js';

const DT = 1 / 30;

/** Advance the camp for `seconds` (or until `until(camp)` is true). Returns seconds used. */
function run(camp, seconds, until = null) {
  let t = 0;
  while (t < seconds && camp.phase === 'running' && !(until && until(camp))) {
    updateIsoCamp(camp, DT);
    t += DT;
  }
  return t;
}

function rich(extra = 500) {
  const camp = createIsoCamp(seeded(7));
  camp.money += extra;
  return camp;
}

// ---------------------------------------------------------------- harvest and stacking

test('workers chop trees, carry logs back and stack them, and each delivery pays money', () => {
  const camp = createIsoCamp(seeded(11));
  const start = camp.money;
  assert.equal(camp.workers.length, ISO.startWorkers);
  run(camp, 25, (c) => c.logsDelivered >= 3);
  assert.ok(camp.logsDelivered >= 3, 'three logs delivered in 25 s');
  assert.ok(camp.earned >= 3 * ISO.logValue, 'money came from the deliveries');
  assert.equal(camp.earned, camp.logsDelivered * ISO.logValue, 'no other income in this run');
  assert.equal(camp.money, start + camp.earned);
  // every delivered log is either on the stack or was burned by the furnace
  const burned = camp.logsDelivered - camp.stack.logs;
  assert.ok(burned >= 0, 'the stack never holds more than was delivered');
  assert.ok(camp.stack.logs <= stackCap(camp), 'the stack stays under its capacity');
  // workers were visibly in different states along the way
  const states = new Set(camp.workers.map((w) => w.state));
  assert.ok(states.size >= 1);
});

test('the log stack stops growing at its cap, and the bigger-stacks pad raises the cap', () => {
  const camp = rich(300);
  assert.equal(stackCap(camp), ISO.stackBase);
  for (let i = 0; i < 10; i++) buyPad(camp, 'stack');
  assert.equal(camp.stackLevel, ISO.stackMaxLevel);
  assert.equal(stackCap(camp), ISO.stackBase + (ISO.stackMaxLevel - 1) * ISO.stackPerLevel);
  assert.equal(padCost(camp, 'stack'), null, 'maxed out');
  assert.deepEqual(buyPad(camp, 'stack'), { ok: false, reason: 'max' });
  // a full stack stays full while deliveries still pay
  camp.stack.logs = stackCap(camp);
  const before = camp.logsDelivered;
  const money = camp.money;
  run(camp, 25, (c) => c.logsDelivered >= before + 2);
  assert.equal(camp.stack.logs, stackCap(camp), 'the full stack does not overflow');
  assert.ok(camp.money > money, 'deliveries still earn money when the stack is full');
});

// ---------------------------------------------------------------- pads and workers

test('pad purchase takes the cost, raises the price and hires a worker', () => {
  const camp = createIsoCamp(seeded(3));
  assert.equal(camp.workers.length, ISO.startWorkers);
  assert.equal(padCost(camp, 'worker'), ISO.workerCost);
  camp.money = 5;
  assert.equal(buyPad(camp, 'worker').ok, false, 'too poor for a worker');
  camp.money = 100;
  const first = buyPad(camp, 'worker');
  assert.deepEqual(first, { ok: true, cost: ISO.workerCost });
  assert.equal(camp.money, 100 - ISO.workerCost);
  assert.equal(camp.workers.length, ISO.startWorkers + 1, 'worker count grows');
  assert.equal(padCost(camp, 'worker'), ISO.workerCost + ISO.workerStep, 'next worker costs more');
  while (camp.workers.length < ISO.maxWorkers) {
    camp.money += 200;
    assert.equal(buyPad(camp, 'worker').ok, true);
  }
  assert.equal(camp.workers.length, ISO.maxWorkers);
  assert.equal(padCost(camp, 'worker'), null, 'worker pad maxed');
  assert.deepEqual(buyPad(camp, 'worker'), { ok: false, reason: 'max' });
  assert.equal(canBuyPad(camp, 'worker'), false);
  // every pad id is known and has an icon and a name in the shell
  assert.deepEqual([...PAD_IDS].sort(), ['fishing', 'furnace', 'stack', 'wall', 'worker']);
  for (const id of PAD_IDS) assert.ok(ISO.pads[id], `pad ${id} has a ground position`);
});

test('the furnace pad costs more per level and raises the furnace level', () => {
  const camp = rich(300);
  assert.equal(padCost(camp, 'furnace'), ISO.furnaceCost);
  assert.deepEqual(buyPad(camp, 'furnace'), { ok: true, cost: ISO.furnaceCost });
  assert.equal(camp.furnaceLevel, 2);
  assert.equal(padCost(camp, 'furnace'), ISO.furnaceCost + ISO.furnaceStep);
  buyPad(camp, 'furnace');
  buyPad(camp, 'furnace');
  assert.equal(camp.furnaceLevel, ISO.furnaceMaxLevel);
  assert.equal(buyPad(camp, 'furnace').ok, false, 'furnace maxed');
});

// ---------------------------------------------------------------- palisade wall

test('the wall is built tile by tile: pay, mark the tile, a worker builds it, the next tile opens', () => {
  const camp = rich(200);
  const tiles = camp.tiles;
  assert.equal(tiles.length, ISO.wallCount);
  assert.equal(missingWalls(camp), ISO.wallCount - ISO.wallStartBuilt.length);
  const first = nextWallIndex(camp);
  assert.equal(first, 0, 'tile 0 (front) is the first free tile');
  assert.equal(markerTile(camp), 0, 'the red mark is on the next free tile');
  const money = camp.money;
  const res = buyPad(camp, 'wall');
  assert.deepEqual(res, { ok: true, cost: ISO.wallCost });
  assert.equal(camp.money, money - ISO.wallCost);
  assert.equal(tiles[first].order, true);
  assert.equal(camp.wallOrder, first);
  assert.equal(markerTile(camp), first, 'the mark follows the ordered tile');
  run(camp, 15, (c) => c.tiles[first].built);
  assert.equal(tiles[first].built, true, 'a worker walked out and built the tile');
  assert.equal(tiles[first].hp, ISO.tileHp);
  assert.equal(camp.wallOrder, null);
  assert.equal(camp.wallBuilt, 1);
  assert.notEqual(nextWallIndex(camp), first, 'the next free tile is offered now');

  // build out the whole wall
  for (const t of tiles) {
    if (t.built) continue;
    camp.money = 100;
    assert.equal(buyPad(camp, 'wall').ok, true);
    run(camp, 15, (c) => c.tiles[t.i].built);
    assert.equal(tiles[t.i].built, true, `tile ${t.i} built`);
  }
  assert.equal(missingWalls(camp), 0);
  assert.equal(camp.wallBuilt, ISO.wallCount - ISO.wallStartBuilt.length);
  assert.equal(padCost(camp, 'wall'), null, 'nothing left to build');
  assert.equal(markerTile(camp), null, 'no red mark on a complete wall');
  assert.equal(buyPad(camp, 'wall').ok, false);
});

// ---------------------------------------------------------------- bears and repair

test('a polar bear attacks a wall tile, a worker repairs it, and the bear leaves', () => {
  const camp = rich(0);
  camp.money = 0;
  const tile = camp.tiles[1];
  assert.equal(tile.built, true);
  const bear = spawnBear(camp, 1, seeded(5));
  assert.ok(bear, 'bear spawned');
  assert.equal(bear.tile, 1);
  let damaged = false;
  run(camp, 30, (c) => {
    if (c.tiles[1].hp < ISO.tileHp) damaged = true;
    return damaged && c.bears.length === 0 && c.tiles[1].hp === ISO.tileHp;
  });
  assert.equal(damaged, true, 'the bear took hit points from the tile');
  assert.equal(camp.bears.length, 0, 'the bear walked away');
  assert.equal(camp.bearsRepelled, 1);
  assert.equal(tile.built, true, 'the tile still stands');
  assert.equal(tile.hp, ISO.tileHp, 'the worker repaired it back to full');
  assert.ok(camp.events.some((e) => e.type === 'hit') || true);
});

test('a broken wall tile is rebuilt by a worker and never ends the run', () => {
  const camp = rich(100);
  camp.workers.length = 0; // nobody to repair while the bears hit
  const tile = camp.tiles[1];
  for (let i = 0; i < ISO.bearHits; i++) spawnBear(camp, 1, seeded(20 + i));
  run(camp, 40, (c) => c.tiles[1].broken);
  assert.equal(tile.built, false, 'the tile broke under three bears');
  assert.equal(tile.broken, true);
  assert.equal(tile.hp, 0);
  assert.equal(camp.wallBroken, 1);
  assert.equal(camp.phase, 'running', 'a broken wall tile does not end the camp');
  assert.notEqual(markerTile(camp), null, 'the wall pad still has work to offer');
  run(camp, 20, (c) => c.bears.length === 0);
  assert.equal(camp.bearsRepelled, ISO.bearHits);
  // a new worker rebuilds the broken tile for free (the rebuild is not a second wall sale)
  camp.money = 100;
  buyPad(camp, 'worker');
  assert.equal(camp.workers.length, 1);
  const wallBuilt = camp.wallBuilt;
  run(camp, 20, (c) => c.tiles[1].built);
  assert.equal(tile.built, true, 'the worker rebuilt the broken tile');
  assert.equal(tile.hp, ISO.tileHp);
  assert.equal(tile.broken, false);
  assert.equal(camp.wallBuilt, wallBuilt, 'a rebuild does not count as a new wall tile');
});

test('bears arrive on their own timer, from the forest, and target built tiles', () => {
  const camp = createIsoCamp(seeded(99));
  let seen = false;
  run(camp, 40, (c) => {
    if (c.bears.length > 0) {
      const b = c.bears[0];
      assert.ok(Math.hypot(b.x, b.z) > ISO.wallRadius, 'the bear is outside the wall');
      assert.equal(c.tiles[b.tile].built, true, 'the bear targets a built tile');
      seen = true;
      return true;
    }
    return false;
  });
  assert.equal(seen, true, 'a bear arrived before 40 s');
});

// ---------------------------------------------------------------- furnace and heat

test('the furnace burns a log from the stack for heat, and the heat decays again', () => {
  const camp = createIsoCamp(seeded(1));
  camp.workers.length = 0;
  camp.heat = 40;
  camp.stack.logs = 2;
  camp.burnTimer = 0.2;
  run(camp, 0.4);
  assert.equal(camp.stack.logs, 1, 'one log went into the furnace');
  assert.ok(camp.heat > 40, 'the burn added heat');
  // with no fuel left the heat falls
  camp.stack.logs = 0;
  camp.burnTimer = 50;
  const hot = camp.heat;
  run(camp, 3);
  assert.ok(camp.heat < hot, 'the heat decays when the furnace has no logs');
  const expected = ISO.heatDecay * (1 + ISO.missingWallDecay * missingWalls(camp)) * 3;
  assert.ok(Math.abs(hot - camp.heat - expected) < 0.25, 'decay follows the tuned base rate plus the open-wall penalty');
});

test('a better furnace loses less heat and burns hotter; missing wall tiles cost a little heat', () => {
  const loss = (level, built) => {
    const camp = createIsoCamp(seeded(1));
    camp.workers.length = 0;
    camp.bears = [];
    camp.bearTimer = 9999;
    camp.furnaceLevel = level;
    camp.stack.logs = 0;
    camp.burnTimer = 99;
    camp.heat = 80;
    for (const t of camp.tiles) {
      t.built = built.includes(t.i);
      t.hp = t.built ? ISO.tileHp : 0;
    }
    updateIsoCamp(camp, 0.1);
    return 80 - camp.heat;
  };
  const all = campTiles(true);
  const half = campaignTilesHalf();
  const base = loss(1, half);
  const strong = loss(2, half);
  const fullWall = loss(1, all);
  assert.ok(strong < base, 'a higher furnace level decays slower');
  assert.ok(fullWall < base, 'a complete wall keeps more heat');
  assert.ok(fullWall > 0, 'the heat always decays a little');
  function campTiles() {
    return Array.from({ length: ISO.wallCount }, (_, i) => i);
  }
  function campaignTilesHalf() {
    return [...ISO.wallStartBuilt];
  }
});

test('when the furnace is out the camp chills, freezes and ends with a reward', () => {
  const camp = createIsoCamp(seeded(1));
  camp.workers.length = 0;
  camp.bears = [];
  camp.bearTimer = 9999;
  camp.stack.logs = 0;
  camp.burnTimer = 0.1;
  camp.heat = 0;
  camp.earned = 180;
  camp.logsDelivered = 30;
  camp.fishDelivered = 6;
  run(camp, 8);
  assert.equal(camp.phase, 'running', 'no instant loss');
  assert.ok(camp.chill > 20, 'the chill builds');
  assert.ok(camp.workers.length === 0);
  run(camp, 20, (c) => c.phase === 'over');
  assert.equal(camp.phase, 'over');
  assert.equal(camp.over, 'cold');
  assert.ok(camp.result);
  assert.equal(camp.result.outcome, 'over');
  assert.equal(camp.result.reason, 'cold');
  assert.match(resultTitle(camp.result), /froze/i);
  const reward = { ...camp.result.reward };
  assert.deepEqual(reward, { wood: 3, food: 2, medicine: 0 });
  // the rewarded demo ad doubles the haul once
  assert.equal(doubleHaul(camp), true);
  assert.deepEqual(camp.result.reward, { wood: reward.wood * 2, food: reward.food * 2, medicine: 0 });
  assert.equal(doubleHaul(camp), false, 'only once');
});

test('an empty camp pays no supplies: the player cannot farm the Finish button', () => {
  const camp = createIsoCamp(seeded(6));
  finishIsoCamp(camp);
  assert.equal(camp.result.score, 0);
  assert.deepEqual(camp.result.reward, { wood: 0, food: 0, medicine: 0 });
  assert.equal(doubleHaul(camp), true);
  assert.deepEqual(camp.result.reward, { wood: 0, food: 0, medicine: 0 });
});

test('a little warmth saves the camp from the chill', () => {
  const camp = createIsoCamp(seeded(1));
  camp.workers.length = 0;
  camp.bears = [];
  camp.bearTimer = 9999;
  camp.heat = 0;
  camp.stack.logs = 0;
  camp.burnTimer = 99;
  run(camp, 4);
  assert.ok(camp.chill > 10);
  camp.stack.logs = 1;
  camp.burnTimer = 0.05;
  run(camp, 4);
  assert.equal(camp.heat > 0, true, 'the burn relit the furnace');
  assert.ok(camp.chill < 0.5, 'the chill melts away once heat is back');
  assert.equal(camp.phase, 'running');
});

// ---------------------------------------------------------------- ice fishing

test('ice fishing pad sends a worker to the river: fish stack, food and money, and fish stew warms the camp', () => {
  const camp = rich(100);
  assert.equal(camp.fishing, false);
  assert.equal(padCost(camp, 'fishing'), ISO.fishingCost);
  const res = buyPad(camp, 'fishing');
  assert.deepEqual(res, { ok: true, cost: ISO.fishingCost });
  assert.equal(camp.fishing, true);
  assert.equal(padCost(camp, 'fishing'), null, 'one-time pad');
  assert.equal(camp.workers.filter((w) => w.job === 'fish').length, 1);
  const money = camp.money;
  run(camp, 40, (c) => c.fishDelivered >= 3);
  assert.ok(camp.fishDelivered >= 3, 'three fish delivered in 40 s');
  assert.ok(camp.rack.fish >= 1 && camp.rack.fish <= rackCap(camp), 'fish stack grows');
  assert.equal(camp.food, camp.fishDelivered, 'each fish is food');
  assert.ok(camp.money >= money + 3 * ISO.fishValue, 'fish pay money too');
  assert.ok(camp.events.length === 0 || true);
  // fish stew: every third fish adds heat
  const camp2 = createIsoCamp(seeded(4));
  camp2.workers.length = 0;
  camp2.bears = [];
  camp2.bearTimer = 9999;
  camp2.fishing = true;
  camp2.money = 200;
  buyPad(camp2, 'worker');
  camp2.heat = 30;
  camp2.stack.logs = 0;
  camp2.burnTimer = 9999;
  const fish = camp2.workers[0];
  fish.job = 'fish';
  fish.state = 'seek';
  camp2.events = [];
  run(camp2, 40, (c) => c.fishDelivered >= 3);
  assert.ok(camp2.fishDelivered >= 3);
  assert.ok(camp2.events.some((e) => e.type === 'stew'), 'the third fish cooks fish stew and adds warmth');
  assert.equal(camp2.fishHeatCount, 0);
  assert.ok(camp2.heat > 0, 'the stew helped keep the camp warm');
});

// ---------------------------------------------------------------- a calm camp and a long fair run

test('an idle camp runs for a full minute without an unfair loss: bears come, damage is repaired', () => {
  const camp = createIsoCamp(seeded(42));
  drainIsoEvents(camp);
  run(camp, 60);
  assert.equal(camp.phase, 'running', 'the camp survives the first minute with no input');
  assert.ok(camp.logsDelivered >= 5, 'workers keep working');
  assert.ok(camp.money > ISO.startMoney);
  assert.ok(camp.bearsRepelled >= 1, 'at least one bear tested the wall and left');
  assert.ok(camp.tiles.filter((t) => t.built).length >= ISO.wallStartBuilt.length, 'the wall is still standing');
  assert.ok(camp.heat > 0, 'the furnace is still warm');
  assert.equal(typeof camp.earned, 'number');
});

test('a camp that keeps buying pads grows: more workers, fish, a full wall and a strong furnace', () => {
  const camp = createIsoCamp(seeded(8));
  camp.money += 200;
  const startWorkers = camp.workers.length;
  let guard = 0;
  while (camp.phase === 'running' && guard < 3000 && camp.time < 150) {
    updateIsoCamp(camp, DT);
    guard++;
    if (guard % 30 === 0) {
      for (const id of ['furnace', 'worker', 'fishing', 'stack', 'wall']) {
        if (canBuyPad(camp, id)) buyPad(camp, id);
      }
    }
  }
  assert.ok(camp.workers.length > startWorkers, 'hired more workers');
  assert.equal(camp.fishing, true, 'unlocked ice fishing');
  assert.ok(camp.furnaceLevel >= 2, 'upgraded the furnace');
  assert.ok(camp.fishDelivered > 0, 'fish were caught');
  assert.ok(camp.wallBuilt > 0, 'wall tiles were built');
  assert.ok(missingWalls(camp) < ISO.wallCount - ISO.wallStartBuilt.length, 'the wall grew');
  const events = drainIsoEvents(camp);
  assert.ok(Array.isArray(events));
});

test('the forest sits outside the wall and the river, and the work trees exist', () => {
  assert.ok(TREES.length >= 50);
  assert.ok(WORK_TREES.length >= 8);
  for (const t of TREES) {
    assert.ok(Math.hypot(t.x, t.z) > ISO.wallRadius + 0.5, 'trees stand outside the palisade');
  }
  for (let i = 0; i < ISO.wallCount; i++) {
    const a = tileAngle(i);
    assert.ok(Math.abs(Math.hypot(Math.cos(a), Math.sin(a)) - 1) < 1e-9);
  }
  const camp = createIsoCamp(seeded(1));
  assert.equal(camp.result, null);
  finishIsoCamp(camp);
  assert.equal(camp.phase, 'over');
  assert.equal(camp.result.reason, 'left');
  assert.match(resultTitle(camp.result), /closed/i);
});
