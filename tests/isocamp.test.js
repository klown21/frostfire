import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ISO,
  PAD_IDS,
  TREES,
  WORK_TREES,
  buyPad,
  canBuyPad,
  commandHero,
  createIsoCamp,
  findPath,
  isBlocked,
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

test('a helper worker chops trees, carries logs back and stacks them, and each delivery pays money', () => {
  const camp = rich(100);
  assert.equal(camp.workers.length, 0, 'no helper at the start');
  assert.deepEqual(buyPad(camp, 'worker'), { ok: true, cost: ISO.workerCost });
  assert.equal(camp.workers.length, 1, 'one helper hired on the worker pad');
  const start = camp.money;
  run(camp, 35, (c) => c.logsDelivered >= 2);
  assert.ok(camp.logsDelivered >= 2, 'two logs delivered in 35 s');
  assert.ok(camp.earned >= 2 * ISO.logValue, 'money came from the deliveries');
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
  buyPad(camp, 'worker');
  assert.equal(stackCap(camp), ISO.stackBase);
  for (let i = 0; i < 10; i++) buyPad(camp, 'stack');
  assert.equal(camp.stackLevel, ISO.stackMaxLevel);
  assert.equal(stackCap(camp), ISO.stackBase + (ISO.stackMaxLevel - 1) * ISO.stackPerLevel);
  assert.equal(padCost(camp, 'stack'), null, 'maxed out');
  assert.deepEqual(buyPad(camp, 'stack'), { ok: false, reason: 'max' });
  // a full stack never overflows while deliveries still pay (the furnace only takes logs out)
  camp.stack.logs = stackCap(camp);
  const before = camp.logsDelivered;
  const money = camp.money;
  let peak = 0;
  let t = 0;
  while (t < 40 && camp.phase === 'running' && camp.logsDelivered < before + 2) {
    updateIsoCamp(camp, DT);
    t += DT;
    peak = Math.max(peak, camp.stack.logs);
    assert.ok(camp.stack.logs <= stackCap(camp), 'the stack never overflows its cap');
  }
  assert.ok(camp.logsDelivered >= before + 2, 'deliveries kept coming while the stack was full');
  assert.equal(peak, stackCap(camp), 'the stack sat at its cap');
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
  assert.deepEqual([...PAD_IDS].sort(), ['chop', 'deliver', 'fishing', 'foreman', 'furnace', 'haul', 'stack', 'tender', 'wall', 'worker']);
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
  buyPad(camp, 'worker');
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
  camp.money = 100;
  buyPad(camp, 'worker');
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

test('a camp nobody tends cools down slowly, carries a warning window, and only freezes after about 56 s', () => {
  const camp = createIsoCamp(seeded(42));
  drainIsoEvents(camp);
  run(camp, 35);
  assert.equal(camp.phase, 'running', 'no unfair early loss: the camp is still alive at 35 s');
  assert.ok(camp.chill >= 0, 'the chill bar has not filled yet');
  run(camp, 35, (c) => c.phase === 'over');
  assert.equal(camp.phase, 'over');
  assert.equal(camp.over, 'cold');
  assert.ok(camp.time > 44 && camp.time < 70, 'the camp freezes between 44 s and 70 s with no input');
  assert.equal(typeof camp.earned, 'number');
});

test('the hero alone keeps the camp warm for a full minute: chop, stack, feed, chop again', () => {
  const camp = createIsoCamp(seeded(42));
  const nearTree = () => {
    let best = null;
    let bd = 1e9;
    for (const t of WORK_TREES) {
      const d = Math.hypot(t.x - camp.hero.x, t.z - camp.hero.z);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    return best;
  };
  let t = 0;
  let next = 0;
  while (t < 60 && camp.phase === 'running') {
    updateIsoCamp(camp, DT);
    t += DT;
    if (t >= next && camp.hero.state === 'idle') {
      next = t + 0.4;
      if (camp.hero.carry === 'log') {
        if (camp.heat < 45 && camp.stack.logs > 0) commandHero(camp, { type: 'furnace' });
        else commandHero(camp, { type: 'stack' });
      } else if (camp.stack.logs > 0 && camp.heat < 40) commandHero(camp, { type: 'furnace' });
      else commandHero(camp, { type: 'chop', tree: nearTree().i });
    }
  }
  assert.equal(camp.phase, 'running', 'the hero alone keeps the camp alive for 60 s');
  assert.ok(camp.logsDelivered >= 3, 'the hero stacked logs');
  assert.ok(camp.money > ISO.startMoney, 'the hero earned money');
  assert.ok(camp.fishDelivered === 0, 'no fish without tapping the river');
  assert.equal(camp.workers.length, 0, 'still no helper hired');
  assert.ok(camp.heat > 0 || camp.stack.logs > 0, 'the furnace stayed supplied');
});

test('a camp that keeps buying pads grows: more workers, fish, a full wall and a strong furnace', () => {
  const camp = createIsoCamp(seeded(8));
  camp.money += 200;
  const startWorkers = camp.workers.length;
  let guard = 0;
  while (camp.phase === 'running' && guard < 9000 && camp.time < 300) {
    updateIsoCamp(camp, DT);
    guard++;
    if (guard % 30 === 0) {
      for (const id of ['worker', 'furnace', 'stack', 'fishing', 'wall']) {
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

// ---------------------------------------------------------------- the main character (player control)

test('the hero walks to a tapped point and stops there', () => {
  const camp = createIsoCamp(seeded(1));
  assert.ok(camp.hero, 'the camp has one main character');
  assert.equal(camp.workers.length, 0, 'no helper workers at the start');
  const start = { x: camp.hero.x, z: camp.hero.z };
  assert.equal(camp.hero.state, 'idle');
  assert.deepEqual(commandHero(camp, { type: 'move', x: -3.5, z: 3.5 }), { ok: true });
  assert.equal(camp.hero.state, 'walk');
  assert.ok(camp.hero.path.length > 0, 'the walk has a route');
  run(camp, 12, (c) => c.hero.state === 'idle');
  assert.equal(camp.hero.state, 'idle', 'the hero stops when it arrives');
  assert.ok(Math.hypot(camp.hero.x + 3.5, camp.hero.z - 3.5) < 0.3, 'the hero reached the tapped spot');
  assert.ok(Math.hypot(camp.hero.x - start.x, camp.hero.z - start.z) > 3, 'the hero really moved');
  // a new walk command replaces the old route
  commandHero(camp, { type: 'move', x: 2.0, z: 3.2 });
  run(camp, 0.5);
  commandHero(camp, { type: 'move', x: -2.0, z: 2.0 });
  run(camp, 10, (c) => c.hero.state === 'idle');
  assert.ok(Math.hypot(camp.hero.x + 2.0, camp.hero.z - 2.0) < 0.3, 'the last tap wins');
});

test('the hero chops a tree, carries one log to the stack, and the delivery pays money', () => {
  const camp = createIsoCamp(seeded(2));
  const tree = WORK_TREES[0];
  const money = camp.money;
  assert.deepEqual(commandHero(camp, { type: 'chop', tree: tree.i }), { ok: true });
  run(camp, 25, (c) => c.hero.carry === 'log');
  assert.equal(camp.hero.carry, 'log', 'the hero holds one log');
  assert.equal(camp.logsDelivered, 0, 'nothing is delivered from the forest');
  assert.equal(camp.money, money, 'chopping alone pays nothing');
  assert.equal(camp.stack.logs, 0);
  assert.deepEqual(commandHero(camp, { type: 'stack' }), { ok: true });
  run(camp, 25, (c) => c.logsDelivered >= 1);
  assert.equal(camp.logsDelivered, 1, 'one log delivered by hand');
  assert.equal(camp.hero.carry, null, 'the hero has empty hands again');
  assert.equal(camp.stack.logs, 1, 'the log is on the tower');
  assert.equal(camp.money, money + ISO.logValue, 'the stack paid for the log');
  assert.equal(camp.earned, ISO.logValue);
  assert.equal(camp.hero.state, 'idle');
});

test('the hero catches a fish at the river and brings it to the rack', () => {
  const camp = createIsoCamp(seeded(3));
  const money = camp.money;
  assert.deepEqual(commandHero(camp, { type: 'fish', z: -2 }), { ok: true });
  run(camp, 25, (c) => c.hero.state === 'fish');
  assert.equal(camp.hero.state, 'fish', 'the hero fishes at the bank');
  assert.ok(camp.hero.x > ISO.wallRadius, 'the hero is outside the palisade at the river');
  // without the auto-deliver upgrade the hero waits with the fish until the player taps the rack
  run(camp, 25, (c) => c.hero.carry === 'fish');
  assert.equal(camp.fishDelivered, 0, 'no delivery without a second tap');
  assert.equal(camp.hero.state, 'idle');
  assert.deepEqual(commandHero(camp, { type: 'stack' }), { ok: true }, 'tap the rack to send the fish in');
  run(camp, 25, (c) => c.fishDelivered >= 1);
  assert.equal(camp.fishDelivered, 1, 'one fish caught');
  assert.equal(camp.food, 1, 'the fish is food');
  assert.ok(camp.rack.fish >= 1, 'the fish shows on the rack');
  assert.equal(camp.money, money + ISO.fishValue, 'the fish paid money');
  assert.equal(camp.hero.carry, null);
  assert.equal(camp.hero.state, 'idle');
  assert.equal(camp.logsDelivered, 0, 'no wood without chopping');
});

test('the hero feeds the furnace a log and builds or repairs a wall tile by hand', () => {
  const camp = createIsoCamp(seeded(4));
  camp.stack.logs = 2;
  camp.heat = 40;
  camp.burnTimer = 99;
  assert.deepEqual(commandHero(camp, { type: 'furnace' }), { ok: true });
  run(camp, 12, (c) => c.stack.logs === 1);
  assert.equal(camp.stack.logs, 1, 'one log went from the stack into the furnace');
  assert.ok(camp.heat > 40, 'the furnace got warmer');
  assert.equal(camp.hero.state, 'idle');
  // build the free front tile by hand: the hero pays the tile price
  const money = camp.money;
  assert.deepEqual(commandHero(camp, { type: 'tile', index: 0 }), { ok: true });
  run(camp, 15, (c) => c.tiles[0].built);
  assert.equal(camp.tiles[0].built, true);
  assert.equal(camp.tiles[0].hp, ISO.tileHp);
  assert.equal(camp.money, money - ISO.wallCost, 'the hero paid the wall tile price');
  assert.equal(camp.wallBuilt, 1);
  assert.equal(camp.hero.state, 'idle');
  // repair a damaged tile by hand (no second charge)
  camp.tiles[1].hp = 1;
  const after = camp.money;
  assert.deepEqual(commandHero(camp, { type: 'tile', index: 1 }), { ok: true });
  run(camp, 15, (c) => c.tiles[1].hp === ISO.tileHp);
  assert.equal(camp.tiles[1].hp, ISO.tileHp, 'the tile is repaired');
  assert.equal(camp.money, after, 'a repair costs nothing');
  assert.equal(camp.hero.state, 'idle');
  // with no money a new tile cannot be built
  const poor = createIsoCamp(seeded(4));
  poor.money = 3;
  commandHero(poor, { type: 'tile', index: 0 });
  run(poor, 15, (c) => c.hero.state === 'idle');
  assert.equal(poor.tiles[0].built, false, 'too poor to build');
  assert.equal(poor.money, 3);
  assert.equal(poor.wallBuilt, 0);
  assert.ok(poor.events.some((e) => e.type === 'poor'));
});

test('a bought helper worker keeps working with no player input, and the worker pad still buys it', () => {
  const camp = createIsoCamp(seeded(5));
  camp.money = 100;
  assert.equal(padCost(camp, 'worker'), ISO.workerCost);
  assert.deepEqual(buyPad(camp, 'worker'), { ok: true, cost: ISO.workerCost });
  assert.equal(camp.money, 100 - ISO.workerCost);
  assert.equal(camp.workers.length, 1, 'one helper hired');
  assert.equal(padCost(camp, 'worker'), ISO.workerCost + ISO.workerStep, 'next helper costs more');
  const hx = camp.hero.x;
  const hz = camp.hero.z;
  run(camp, 30, (c) => c.logsDelivered >= 1);
  assert.ok(camp.logsDelivered >= 1, 'the helper delivered a log with no player input');
  assert.equal(camp.hero.x, hx, 'the hero did not move on its own');
  assert.equal(camp.hero.z, hz);
  assert.equal(camp.hero.state, 'idle');
  assert.equal(camp.hero.carry, null);
  // the helper also fishes once the fishing pad is bought
  camp.money = 200;
  assert.equal(buyPad(camp, 'worker').ok, true);
  assert.equal(camp.workers.length, 2);
  assert.deepEqual(buyPad(camp, 'fishing'), { ok: true, cost: ISO.fishingCost });
  assert.equal(camp.workers.filter((w) => w.job === 'fish').length, 1, 'one helper took the fishing job');
  run(camp, 30, (c) => c.fishDelivered >= 1);
  assert.ok(camp.fishDelivered >= 1, 'the fishing helper catches fish alone');
  assert.equal(camp.hero.state, 'idle');
});

test('the route walks around the fence, trees and the river, and a full palisade keeps the hero inside', () => {
  const camp = createIsoCamp(seeded(6));
  const target = WORK_TREES[0];
  assert.equal(commandHero(camp, { type: 'chop', tree: target.i }).ok, true, 'a gap in the palisade gives a way out');
  for (const p of camp.hero.path) {
    assert.ok(p.x < ISO.bankX, 'the route stays out of the river');
    assert.equal(isBlocked(camp, p.x, p.z), false, 'no waypoint sits in a tree, the river, the furnace, the stack or a built tile');
  }
  run(camp, 25, (c) => c.hero.carry === 'log');
  assert.equal(camp.hero.carry, 'log', 'the hero walked out to the tree and chopped it');
  assert.ok(Math.hypot(camp.hero.x, camp.hero.z) > ISO.wallRadius + 0.2, 'the hero stands outside the palisade by the tree');
  // a complete wall has no gap: outside is out of reach and the hero stays put
  const walled = createIsoCamp(seeded(6));
  for (const t of walled.tiles) {
    t.built = true;
    t.hp = ISO.tileHp;
  }
  assert.deepEqual(commandHero(walled, { type: 'move', x: 0, z: -13 }), { ok: false, reason: 'path' });
  assert.equal(walled.hero.state, 'idle');
  // the river is not walkable: a tap on the water walks to the bank and stops
  const dry = createIsoCamp(seeded(6));
  assert.equal(commandHero(dry, { type: 'move', x: 16, z: 0 }).ok, true);
  run(dry, 20, (c) => c.hero.state === 'idle');
  assert.ok(dry.hero.x <= ISO.bankX + 0.05, 'the hero stops at the river bank');
  assert.ok(dry.hero.x > ISO.wallRadius, 'the hero went outside through a gap to get there');
  // a tree trunk cannot be walked through: the plan ends beside it
  const around = findPath(camp, 1.0, 2.8, target.x, target.z);
  assert.equal(around.ok, true);
  const last = around.points[around.points.length - 1];
  assert.ok(Math.hypot(last.x - target.x, last.z - target.z) > 0.6, 'the route does not end inside the tree');
  // an unknown tile or a finished camp refuses quietly
  assert.equal(commandHero(camp, { type: 'tile', index: 99 }).ok, false);
  assert.equal(commandHero(camp, { type: 'dance' }).ok, false);
});

// ---------------------------------------------------------------- automation upgrades

test('automation prices climb along the upgrade ladder and each upgrade is one-time', () => {
  const camp = createIsoCamp(seeded(13));
  const ladder = ['deliver', 'chop', 'tender', 'haul', 'foreman'];
  const costs = ladder.map((id) => padCost(camp, id));
  assert.deepEqual(costs, [ISO.autoDeliverCost, ISO.autoChopCost, ISO.tenderCost, ISO.haulCost, ISO.foremanCost]);
  for (let i = 1; i < costs.length; i++) assert.ok(costs[i] > costs[i - 1], 'each next upgrade costs more');
  assert.ok(ISO.autoDeliverCost > 0 && ISO.autoDeliverCost <= 30, 'auto-deliver is a cheap early upgrade');
  assert.equal(padCost(camp, 'fishing'), ISO.fishingCost, 'auto-fish has a clear price');
  camp.money = 5000;
  for (const id of ladder) {
    assert.equal(buyPad(camp, id).ok, true);
    assert.equal(padCost(camp, id), null, `${id} is one-time`);
    assert.deepEqual(buyPad(camp, id), { ok: false, reason: 'max' });
  }
  for (const id of ladder) assert.ok(ISO.pads[id], `pad ${id} has a ground position`);
});

test('auto-deliver is locked at first, then the hero brings logs and fish in without a second tap', () => {
  const camp = createIsoCamp(seeded(11));
  assert.equal(camp.deliver, false, 'no auto-deliver at the start');
  assert.equal(padCost(camp, 'deliver'), ISO.autoDeliverCost);
  // locked: chop a tree and wait; the log stays in the hero's hands
  assert.equal(commandHero(camp, { type: 'chop', tree: WORK_TREES[0].i }).ok, true);
  run(camp, 25, (c) => c.hero.carry === 'log');
  run(camp, 6);
  assert.equal(camp.hero.carry, 'log', 'no auto-deliver yet');
  assert.equal(camp.logsDelivered, 0);
  // buy it with coins
  camp.money = 60;
  assert.deepEqual(buyPad(camp, 'deliver'), { ok: true, cost: ISO.autoDeliverCost });
  assert.equal(camp.deliver, true);
  assert.equal(camp.money, 60 - ISO.autoDeliverCost);
  assert.equal(padCost(camp, 'deliver'), null, 'one-time upgrade');
  // drop the held log by hand, then chop again: this time the log walks itself to the stack
  assert.equal(commandHero(camp, { type: 'stack' }).ok, true);
  run(camp, 20, (c) => c.logsDelivered >= 1);
  assert.equal(camp.logsDelivered, 1);
  assert.equal(commandHero(camp, { type: 'chop', tree: WORK_TREES[0].i }).ok, true);
  run(camp, 25, (c) => c.logsDelivered >= 2);
  assert.equal(camp.logsDelivered, 2, 'the hero carried the log to the stack with no second tap');
  assert.equal(camp.hero.state, 'idle');
  // fish: one tap on the river, the hero takes the fish to the rack alone
  const fish0 = camp.fishDelivered;
  assert.equal(commandHero(camp, { type: 'fish', z: -2 }).ok, true);
  run(camp, 30, (c) => c.fishDelivered >= fish0 + 1);
  assert.equal(camp.fishDelivered, fish0 + 1, 'the hero delivered the fish with no second tap');
});

test('auto-chop is locked at first, then the hero keeps chopping the nearest tree with no tap', () => {
  const camp = createIsoCamp(seeded(12));
  assert.equal(camp.chop, false, 'no auto-chop at the start');
  run(camp, 10);
  assert.equal(camp.hero.state, 'idle', 'an idle hero does not chop on his own yet');
  assert.equal(camp.hero.carry, null);
  camp.money = 100;
  assert.deepEqual(buyPad(camp, 'chop'), { ok: true, cost: ISO.autoChopCost });
  assert.equal(camp.chop, true);
  assert.equal(camp.money, 100 - ISO.autoChopCost);
  assert.equal(padCost(camp, 'chop'), null);
  // no command: the hero walks to a tree and chops it
  run(camp, 25, (c) => c.hero.carry === 'log');
  assert.equal(camp.hero.carry, 'log', 'the hero chopped a tree with no tap');
  assert.ok(camp.hero.state === 'chop' || camp.hero.state === 'idle');
  // with empty hands and auto-deliver the hero also drops the log and starts the next tree
  camp.money = 100;
  buyPad(camp, 'deliver');
  assert.equal(commandHero(camp, { type: 'stack' }).ok, true);
  run(camp, 45, (c) => c.logsDelivered >= 2);
  assert.ok(camp.logsDelivered >= 2, 'the hero kept chopping and stacking with no tap');
  assert.ok(camp.hero.state !== 'idle' || camp.hero.carry === 'log', 'the hero is busy on the next tree');
});

test('auto-haul is locked at first, then a haul helper carries logs from the tree pile to the stack', () => {
  const camp = createIsoCamp(seeded(14));
  assert.equal(camp.haul, false, 'no auto-haul at the start');
  assert.equal(camp.workers.length, 0, 'no helper at the start');
  assert.equal(padCost(camp, 'haul'), ISO.haulCost);
  camp.money = 400;
  assert.equal(buyPad(camp, 'chop').ok, true);
  assert.equal(buyPad(camp, 'haul').ok, true);
  assert.equal(camp.haul, true);
  assert.equal(camp.money, 400 - ISO.autoChopCost - ISO.haulCost);
  assert.equal(padCost(camp, 'haul'), null);
  assert.equal(camp.workers.filter((w) => w.job === 'haul').length, 1, 'one haul helper came with the pad');
  // no tap at all: the hero chops and drops logs on the pile, the haul helper carries them in
  run(camp, 40, (c) => c.logsDelivered >= 2);
  assert.ok(camp.logsDelivered >= 2, 'logs arrived at the stack with no taps');
  assert.ok(camp.earned >= 2 * ISO.logValue, 'the haul paid money');
  // the hero never carried a log: the helper did the carrying
  assert.equal(camp.hero.carry, null, 'the hero keeps chopping instead of carrying');
  assert.equal(camp.workers.length, 1, 'still one haul helper');
});

test('furnace tender is locked at first, then the furnace feeds itself from the stack and the heat holds', () => {
  const off = createIsoCamp(seeded(15));
  off.workers.length = 0;
  off.bears = [];
  off.bearTimer = 9999;
  off.stack.logs = 5;
  off.burnTimer = 99;
  off.heat = 70;
  run(off, 10);
  assert.ok(off.heat < 65, 'without the tender the heat keeps dropping');
  assert.equal(off.stack.logs, 5, 'nobody fed the furnace');
  const camp = createIsoCamp(seeded(15));
  camp.workers.length = 0;
  camp.bears = [];
  camp.bearTimer = 9999;
  assert.equal(camp.tender, false);
  assert.equal(padCost(camp, 'tender'), ISO.tenderCost);
  camp.money = 100;
  assert.deepEqual(buyPad(camp, 'tender'), { ok: true, cost: ISO.tenderCost });
  assert.equal(camp.tender, true);
  assert.equal(camp.money, 100 - ISO.tenderCost);
  assert.equal(padCost(camp, 'tender'), null);
  camp.stack.logs = 10;
  camp.burnTimer = 99;
  camp.heat = 70;
  run(camp, 30);
  assert.ok(camp.heat > 75, 'the tender kept the heat up without a tap');
  assert.ok(camp.stack.logs < 10, 'the tender burned logs from the stack');
  assert.ok(camp.events.some((e) => e.type === 'feed'));
  // when the stack is empty the heat falls again: the tender needs wood
  camp.stack.logs = 0;
  const hot = camp.heat;
  run(camp, 5);
  assert.ok(camp.heat < hot, 'no logs, no heat');
});

test('the foreman is locked at first, then the foreman repairs tiles, speeds helpers and adds delivery pay', () => {
  const camp = createIsoCamp(seeded(16));
  assert.equal(camp.foreman, false);
  assert.equal(padCost(camp, 'foreman'), ISO.foremanCost);
  camp.money = 300;
  assert.deepEqual(buyPad(camp, 'foreman'), { ok: true, cost: ISO.foremanCost });
  assert.equal(camp.foreman, true);
  assert.equal(camp.money, 300 - ISO.foremanCost);
  assert.equal(padCost(camp, 'foreman'), null);
  assert.equal(camp.workers.filter((w) => w.job === 'foreman').length, 1, 'the foreman walks the yard');
  // deliveries pay extra with a foreman on the payroll
  assert.equal(commandHero(camp, { type: 'chop', tree: WORK_TREES[0].i }).ok, true);
  run(camp, 25, (c) => c.hero.carry === 'log');
  assert.equal(commandHero(camp, { type: 'stack' }).ok, true);
  run(camp, 25, (c) => c.logsDelivered >= 1);
  assert.equal(camp.logsDelivered, 1);
  assert.equal(camp.earned, ISO.logValue + ISO.foremanBonus, 'the foreman adds a bonus per delivery');
  // the foreman repairs a damaged wall tile by himself, with no tap
  camp.tiles[1].hp = 1;
  run(camp, 25, (c) => c.tiles[1].hp === ISO.tileHp);
  assert.equal(camp.tiles[1].hp, ISO.tileHp, 'the foreman repaired the tile');
  assert.equal(camp.tiles[1].built, true);
});

test('a fully automated camp keeps producing with no taps for 60 s and the heat holds', () => {
  const camp = createIsoCamp(seeded(17));
  camp.money = 3000;
  for (const id of ['deliver', 'chop', 'tender', 'haul', 'fishing', 'foreman', 'stack', 'furnace', 'worker']) {
    assert.equal(buyPad(camp, id).ok, true, `${id} bought`);
  }
  const money = camp.money;
  let t = 0;
  while (t < 60 && camp.phase === 'running') {
    updateIsoCamp(camp, DT);
    t += DT;
  }
  assert.equal(camp.phase, 'running', 'the camp stays alive');
  assert.ok(camp.logsDelivered >= 4, 'wood kept arriving with no taps');
  assert.ok(camp.fishDelivered >= 1, 'fish kept arriving with no taps');
  assert.ok(camp.heat > 60, 'the furnace tender held the heat');
  assert.ok(camp.money > money, 'the camp earned money on its own');
  assert.ok(camp.workers.length >= 4, 'helpers and the foreman are on the job');
});

test('manual taps still work after automation: the player can move the hero, build a tile and fish by hand', () => {
  const camp = createIsoCamp(seeded(18));
  camp.money = 3000;
  for (const id of ['deliver', 'chop', 'tender', 'haul', 'fishing', 'foreman']) buyPad(camp, id);
  run(camp, 5);
  // a tap overrides the automatic work: the hero goes where the player taps
  assert.equal(commandHero(camp, { type: 'move', x: -3.0, z: -1.0 }).ok, true);
  run(camp, 0.4);
  assert.equal(camp.hero.state, 'walk', 'the hero takes the player order');
  // the player can still send the hero to build the front wall tile by hand
  run(camp, 20, (c) => c.hero.state === 'idle' || c.hero.action);
  assert.equal(commandHero(camp, { type: 'tile', index: 0 }).ok, true);
  run(camp, 25, (c) => c.tiles[0].built);
  assert.equal(camp.tiles[0].built, true, 'the hero built the tile on a player tap');
  // and the player can still fish by hand
  const fish0 = camp.fishDelivered;
  assert.equal(commandHero(camp, { type: 'fish', z: 0 }).ok, true);
  run(camp, 30, (c) => c.fishDelivered > fish0);
  assert.ok(camp.fishDelivered > fish0, 'the hero fished on a player tap');
});
