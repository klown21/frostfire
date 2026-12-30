// isocamp.js - rules for the 3D snow camp (the default game). Pure: no DOM, no storage,
// no network, no timers. Workers chop wood and stack logs, money buys camp upgrades on
// ground pads, the palisade wall is built tile by tile, polar bears test the wall, the
// furnace keeps the camp warm, and ice fishing on the river brings food.

export const ISO = Object.freeze({
  yardR: 9.2,
  wallCount: 12,
  wallRadius: 9.6,
  tileHp: 3,
  wallStartBuilt: [1, 3, 5, 7, 9, 11],
  riverX0: 11.6,
  riverX1: 18.6,
  riverZ: 42,
  bankX: 11.0,
  bankZ: -2.6,
  furnacePos: { x: 0, z: 0 },
  stackPos: { x: -4.4, z: -2.3 },
  rackPos: { x: 4.4, z: -2.6 },
  pads: {
    worker: { x: -5.4, z: 3.0 },
    stack: { x: -2.0, z: -5.3 },
    furnace: { x: 5.2, z: 2.6 },
    fishing: { x: 5.6, z: -0.6 },
    wall: { x: 0, z: 6.9 },
  },
  padR: 1.45,
  startMoney: 20,
  startWorkers: 2,
  maxWorkers: 8,
  logValue: 6,
  fishValue: 8,
  walkSpeed: 3.1,
  chopTime: 1.9,
  fishTime: 2.4,
  dropTime: 0.25,
  buildTime: 1.6,
  repairTime: 1.0,
  stackBase: 12,
  stackPerLevel: 7,
  stackMaxLevel: 4,
  rackBase: 8,
  rackPerLevel: 4,
  workerCost: 15,
  workerStep: 15,
  stackCost: 30,
  stackStep: 25,
  furnaceCost: 40,
  furnaceStep: 35,
  furnaceMaxLevel: 4,
  fishingCost: 35,
  wallCost: 10,
  heatMax: 100,
  heatStart: 64,
  heatDecay: 1.8,
  burnEvery: 5.0,
  burnHeat: 11,
  missingWallDecay: 0.03,
  furnaceDecayPer: 0.13,
  furnaceBurnPer: 0.08,
  chillRate: 5,
  thawRate: 8,
  coldSlow: 0.6,
  bearFirst: 22,
  bearEvery: 26,
  bearEveryVar: 8,
  bearSpeed: 2.9,
  bearHitEvery: 1.7,
  bearHits: 3,
  bearSpawnR: 23,
  fishPerHeat: 3,
  fishHeat: 6,
  scoreBear: 25,
});

export const PAD_IDS = Object.freeze(['worker', 'stack', 'furnace', 'fishing', 'wall']);
export const PAD_INFO = Object.freeze({
  worker: { icon: '🧑', name: 'Hire worker' },
  stack: { icon: '🪵', name: 'Bigger log stack' },
  furnace: { icon: '🔥', name: 'Upgrade furnace' },
  fishing: { icon: '🐟', name: 'Ice fishing' },
  wall: { icon: '🧱', name: 'Build wall tile' },
});

/** Angle of wall tile i around the yard. Tile 0 is at the front (+z). */
export function tileAngle(i) {
  return Math.PI / 2 + (i / ISO.wallCount) * Math.PI * 2;
}

// ---- forest (generated once, deterministic, so tests and the renderer share it)
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const rr = lcg(20261230);
export const TREES = [];
for (let tries = 0; TREES.length < 62 && tries < 6000; tries++) {
  const a = rr() * Math.PI * 2;
  const r = 11.8 + rr() * 13.2;
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;
  if (x > 9.4 && x < 19.6) continue; // keep the river clear
  if (z > 6.5 && Math.abs(x) < 13) continue; // keep the view in front of the camp open
  if (TREES.some((t) => Math.hypot(t.x - x, t.z - z) < 2.15)) continue;
  TREES.push({ i: TREES.length, x, z, s: 0.72 + rr() * 0.5, kind: rr() < 0.35 ? 1 : 0 });
}
/** Trees near the wall that the woodcutters use. */
export const WORK_TREES = TREES.filter((t) => Math.hypot(t.x, t.z) < 16.6 && t.x < 9.2);
export const BEAR_IDLE = { x: -21, z: -7 };

export function createIsoCamp(rng = Math.random) {
  const tiles = [];
  for (let i = 0; i < ISO.wallCount; i++) {
    const a = tileAngle(i);
    const built = ISO.wallStartBuilt.includes(i);
    tiles.push({ i, angle: a, x: Math.cos(a) * ISO.wallRadius, z: Math.sin(a) * ISO.wallRadius, built, hp: built ? ISO.tileHp : 0, order: false, broken: false, hit: 0 });
  }
  const camp = {
    phase: 'running',
    time: 0,
    money: ISO.startMoney,
    earned: 0,
    heat: ISO.heatStart,
    chill: 0,
    furnaceLevel: 1,
    stackLevel: 1,
    fishing: false,
    stack: { logs: 0 },
    rack: { fish: 0 },
    food: 0,
    fishDelivered: 0,
    fishHeatCount: 0,
    logsDelivered: 0,
    wallBuilt: 0,
    wallBroken: 0,
    bearsRepelled: 0,
    tiles,
    wallOrder: null,
    workers: [],
    nextWorkerId: 1,
    bears: [],
    nextBearId: 1,
    bearTimer: ISO.bearFirst,
    burnTimer: ISO.burnEvery,
    burnFlash: 0,
    rng,
    events: [],
    over: null,
    result: null,
  };
  addWorker(camp);
  addWorker(camp);
  return camp;
}

export function stackCap(camp) {
  return ISO.stackBase + (camp.stackLevel - 1) * ISO.stackPerLevel;
}
export function rackCap(camp) {
  return ISO.rackBase + (camp.stackLevel - 1) * ISO.rackPerLevel;
}
export function missingWalls(camp) {
  return camp.tiles.filter((t) => !t.built).length;
}

function addWorker(camp) {
  if (camp.workers.length >= ISO.maxWorkers) return null;
  const w = { id: camp.nextWorkerId++, x: -1.2 + (camp.workers.length % 3), z: 1.2, facing: 0, job: 'wood', state: 'seek', t: 0, tx: 0, tz: 0, tree: null, carry: null, task: null, bob: 0 };
  camp.workers.push(w);
  if (camp.fishing && w.job === 'wood' && camp.workers.filter((o) => o.job === 'fish').length === 0) w.job = 'fish';
  return w;
}

// ---------------------------------------------------------------- pads and purchases

export function nextWallIndex(camp) {
  const t = camp.tiles.find((x) => !x.built && !x.broken && !x.order);
  return t ? t.i : null;
}

/** Cost of a pad right now, or null when it is maxed out or not offered. */
export function padCost(camp, id) {
  switch (id) {
    case 'worker':
      return camp.workers.length >= ISO.maxWorkers ? null : ISO.workerCost + Math.max(0, camp.workers.length - ISO.startWorkers) * ISO.workerStep;
    case 'stack':
      return camp.stackLevel >= ISO.stackMaxLevel ? null : ISO.stackCost + (camp.stackLevel - 1) * ISO.stackStep;
    case 'furnace':
      return camp.furnaceLevel >= ISO.furnaceMaxLevel ? null : ISO.furnaceCost + (camp.furnaceLevel - 1) * ISO.furnaceStep;
    case 'fishing':
      return camp.fishing ? null : ISO.fishingCost;
    case 'wall':
      return nextWallIndex(camp) == null ? null : ISO.wallCost;
    default:
      return null;
  }
}

export function canBuyPad(camp, id) {
  const cost = padCost(camp, id);
  return camp.phase === 'running' && cost != null && camp.money >= cost;
}

/** Buys a pad upgrade. Returns { ok, cost?, reason? }. */
export function buyPad(camp, id) {
  if (camp.phase !== 'running') return { ok: false, reason: 'over' };
  const cost = padCost(camp, id);
  if (cost == null) return { ok: false, reason: 'max' };
  if (camp.money < cost) return { ok: false, reason: 'money' };
  camp.money -= cost;
  switch (id) {
    case 'worker':
      addWorker(camp);
      break;
    case 'stack':
      camp.stackLevel += 1;
      break;
    case 'furnace':
      camp.furnaceLevel += 1;
      break;
    case 'fishing': {
      camp.fishing = true;
      const wood = camp.workers.filter((w) => w.job === 'wood');
      const w = wood[wood.length - 1];
      if (w) {
        w.job = 'fish';
        w.tree = null;
        w.carry = null;
        w.task = null;
        w.state = 'seek';
      }
      break;
    }
    case 'wall': {
      const i = nextWallIndex(camp);
      if (i == null) return { ok: false, reason: 'max' };
      camp.tiles[i].order = true;
      camp.wallOrder = i;
      break;
    }
    default:
      return { ok: false, reason: 'unknown' };
  }
  camp.events.push({ type: 'pad', id, cost });
  return { ok: true, cost };
}

/** Tile that shows the red build mark: the ordered tile, else the next free tile, else a broken one. */
export function markerTile(camp) {
  if (camp.wallOrder != null) return camp.wallOrder;
  const n = nextWallIndex(camp);
  if (n != null) return n;
  const b = camp.tiles.find((t) => t.broken);
  return b ? b.i : null;
}

// ---------------------------------------------------------------- workers

function setGo(w, state, x, z) {
  w.state = state;
  w.tx = x;
  w.tz = z;
}

function moveTo(w, dt, speed) {
  const dx = w.tx - w.x;
  const dz = w.tz - w.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.08) return true;
  const step = Math.min(d, speed * dt);
  w.x += (dx / d) * step;
  w.z += (dz / d) * step;
  w.facing = Math.atan2(dx, dz);
  return step >= d - 1e-6;
}

function stackStand(w) {
  return { x: ISO.stackPos.x + 1.35 + (w.id % 2) * 0.4, z: ISO.stackPos.z + 1.35 };
}
function rackStand(w) {
  return { x: ISO.rackPos.x + 1.3, z: ISO.rackPos.z + 1.4 + (w.id % 2) * 0.35 };
}
function treeSpot(t, w) {
  return { x: t.x + (w.id % 2 ? 0.75 : -0.75), z: t.z + 0.75 };
}

function pickTree(camp, w) {
  const taken = new Set(camp.workers.map((o) => o.tree).filter((v) => v != null));
  let best = null;
  let bd = 1e9;
  for (const t of WORK_TREES) {
    if (taken.has(t.i)) continue;
    const d = Math.hypot(t.x - w.x, t.z - w.z);
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  if (!best) best = WORK_TREES[Math.abs(Math.round(w.x * 7 + w.z * 13)) % WORK_TREES.length] || TREES[0];
  w.tree = best.i;
  const p = treeSpot(best, w);
  setGo(w, 'toTree', p.x, p.z);
}

function deliverLog(camp, w) {
  w.carry = null;
  w.tree = null;
  w.state = 'seek';
  camp.stack.logs = Math.min(stackCap(camp), camp.stack.logs + 1);
  camp.logsDelivered += 1;
  camp.money += ISO.logValue;
  camp.earned += ISO.logValue;
  camp.events.push({ type: 'log', x: ISO.stackPos.x, z: ISO.stackPos.z });
}

function deliverFish(camp, w) {
  w.carry = null;
  w.state = 'seek';
  camp.rack.fish = Math.min(rackCap(camp), camp.rack.fish + 1);
  camp.fishDelivered += 1;
  camp.food += 1;
  camp.money += ISO.fishValue;
  camp.earned += ISO.fishValue;
  camp.fishHeatCount += 1;
  if (camp.fishHeatCount >= ISO.fishPerHeat) {
    camp.fishHeatCount = 0;
    camp.heat = Math.min(ISO.heatMax, camp.heat + ISO.fishHeat);
    camp.events.push({ type: 'stew', x: ISO.furnacePos.x, z: ISO.furnacePos.z });
  }
  camp.events.push({ type: 'fish', x: ISO.rackPos.x, z: ISO.rackPos.z });
}

function needBuild(camp) {
  if (camp.wallOrder != null) {
    const t = camp.tiles[camp.wallOrder];
    if (t && !t.built && !t.broken) return { index: t.i, kind: 'build' };
    camp.wallOrder = null;
  }
  const broken = camp.tiles.find((t) => t.broken);
  if (broken) return { index: broken.i, kind: 'rebuild' };
  let worst = null;
  for (const t of camp.tiles) {
    if (t.built && t.hp < ISO.tileHp && (!worst || t.hp < worst.hp)) worst = t;
  }
  if (worst) return { index: worst.i, kind: 'repair' };
  return null;
}

function assignBuilder(camp) {
  if (camp.workers.some((w) => w.task)) return;
  const need = needBuild(camp);
  if (!need) return;
  const tile = camp.tiles[need.index];
  let best = null;
  let bd = 1e9;
  for (const w of camp.workers) {
    if (w.carry || w.job !== 'wood') continue;
    if (w.state !== 'seek' && w.state !== 'toTree') continue;
    const d = Math.hypot(tile.x - w.x, tile.z - w.z);
    if (d < bd) {
      bd = d;
      best = w;
    }
  }
  if (!best) return;
  best.tree = null;
  best.task = { index: tile.i, kind: need.kind, phase: 'go', t: 0 };
  const p = tileStand(tile);
  setGo(best, 'task', p.x, p.z);
}

function tileStand(tile) {
  const r = ISO.wallRadius - 1.35;
  return { x: Math.cos(tile.angle) * r, z: Math.sin(tile.angle) * r };
}

function updateWorker(camp, w, dt, speed) {
  w.bob += dt;
  if (w.task) {
    const tile = camp.tiles[w.task.index];
    if (!tile || (w.task.kind === 'repair' && (!tile.built || tile.hp >= ISO.tileHp)) || (w.task.kind === 'rebuild' && !tile.broken) || (w.task.kind === 'build' && (tile.built || tile.broken))) {
      w.task = null;
      w.state = 'seek';
      return;
    }
    if (w.task.phase === 'go') {
      if (moveTo(w, dt, speed)) {
        w.task.phase = 'work';
        w.task.t = w.task.kind === 'repair' ? ISO.repairTime : ISO.buildTime;
      }
      return;
    }
    w.task.t -= dt;
    if (w.task.t > 0) return;
    if (w.task.kind === 'repair') {
      tile.hp = Math.min(ISO.tileHp, tile.hp + 1);
      camp.events.push({ type: 'repair', x: tile.x, z: tile.z });
    } else {
      tile.built = true;
      tile.broken = false;
      tile.order = false;
      tile.hp = ISO.tileHp;
      if (w.task.kind === 'build') camp.wallBuilt += 1;
      if (camp.wallOrder === tile.i) camp.wallOrder = null;
      camp.events.push({ type: 'wall', x: tile.x, z: tile.z });
    }
    w.task = null;
    w.state = 'seek';
    return;
  }

  if (w.job === 'fish') {
    switch (w.state) {
      case 'seek':
        setGo(w, 'toRiver', ISO.bankX + (w.id % 2) * 0.35, ISO.bankZ + (w.id % 3) * 0.5);
        break;
      case 'toRiver':
        if (moveTo(w, dt, speed)) {
          w.state = 'fish';
          w.t = ISO.fishTime;
        }
        break;
      case 'fish':
        w.t -= dt;
        if (w.t <= 0) {
          w.carry = 'fish';
          const p = rackStand(w);
          setGo(w, 'toRack', p.x, p.z);
        }
        break;
      case 'toRack':
        if (moveTo(w, dt, speed)) deliverFish(camp, w);
        break;
      default:
        w.state = 'seek';
    }
    return;
  }

  switch (w.state) {
    case 'seek':
      pickTree(camp, w);
      break;
    case 'toTree':
      if (moveTo(w, dt, speed)) {
        w.state = 'chop';
        w.t = ISO.chopTime;
      }
      break;
    case 'chop':
      w.t -= dt;
      if (w.t <= 0) {
        w.carry = 'log';
        const p = stackStand(w);
        setGo(w, 'toStack', p.x, p.z);
      }
      break;
    case 'toStack':
      if (moveTo(w, dt, speed)) {
        w.state = 'drop';
        w.t = ISO.dropTime;
      }
      break;
    case 'drop':
      w.t -= dt;
      if (w.t <= 0) deliverLog(camp, w);
      break;
    default:
      w.state = 'seek';
  }
}

// ---------------------------------------------------------------- bears

/** Sends a polar bear to a wall tile (or the weakest built tile when tileIndex is null). */
export function spawnBear(camp, tileIndex = null, rng = camp.rng) {
  let tile = tileIndex == null ? null : camp.tiles[tileIndex];
  if (!tile || !tile.built) {
    const busy = new Set(camp.bears.map((b) => b.tile));
    let best = null;
    for (const t of camp.tiles) {
      if (!t.built || t.hp <= 0 || busy.has(t.i)) continue;
      if (!best || t.hp < best.hp || (t.hp === best.hp && rng() < 0.4)) best = t;
    }
    tile = best;
  }
  if (!tile || !tile.built) return null;
  const a = Math.PI + (rng() - 0.5) * 2.2; // out of the western forest, away from the river
  const sx = Math.cos(a) * ISO.bearSpawnR;
  const sz = Math.sin(a) * ISO.bearSpawnR;
  const bear = { id: camp.nextBearId++, x: sx, z: sz, facing: 0, state: 'toWall', t: 0.5, hits: 0, tile: tile.i, sx, sz, bob: 0 };
  camp.bears.push(bear);
  camp.events.push({ type: 'bear', x: sx, z: sz });
  return bear;
}

function bearTarget(tile, off) {
  const r = ISO.wallRadius + off;
  return { x: Math.cos(tile.angle) * r, z: Math.sin(tile.angle) * r };
}

function updateBear(camp, bear, dt) {
  bear.bob += dt;
  const tile = camp.tiles[bear.tile];
  if (bear.state === 'toWall') {
    const p = bearTarget(tile, 1.15);
    bear.tx = p.x;
    bear.tz = p.z;
    if (moveTo(bear, dt, ISO.bearSpeed)) {
      bear.state = 'attack';
      bear.t = 0.7;
    }
  } else if (bear.state === 'attack') {
    bear.t -= dt;
    if (bear.t <= 0) {
      bear.t = ISO.bearHitEvery;
      bear.hits += 1;
      if (tile.built && tile.hp > 0) {
        tile.hp = Math.max(0, tile.hp - 1);
        tile.hit = 1;
        camp.events.push({ type: 'hit', x: tile.x, z: tile.z });
        if (tile.hp <= 0) {
          tile.built = false;
          tile.broken = true;
          camp.wallBroken += 1;
          if (camp.wallOrder === tile.i) camp.wallOrder = null;
          camp.events.push({ type: 'break', x: tile.x, z: tile.z });
          bear.state = 'leave';
        }
      }
      if (bear.hits >= ISO.bearHits) bear.state = 'leave';
    }
  } else {
    bear.tx = bear.sx;
    bear.tz = bear.sz;
    const d = Math.hypot(bear.x - bear.tx, bear.z - bear.tz);
    if (moveTo(bear, dt, ISO.bearSpeed) || d > ISO.bearSpawnR - 0.6) bear.done = true;
  }
}

// ---------------------------------------------------------------- furnace, chill, result

export function updateIsoCamp(camp, dt) {
  if (camp.phase !== 'running' || !(dt > 0)) return camp;
  dt = Math.min(dt, 0.1);
  camp.time += dt;
  for (const t of camp.tiles) t.hit = Math.max(0, t.hit - dt * 2.2);
  camp.burnFlash = Math.max(0, camp.burnFlash - dt * 2);

  // furnace: burns one log from the stack to make heat
  const lvl = camp.furnaceLevel;
  const decay = (ISO.heatDecay * (1 + ISO.missingWallDecay * missingWalls(camp))) / (1 + ISO.furnaceDecayPer * (lvl - 1));
  camp.heat = Math.max(0, camp.heat - decay * dt);
  camp.burnTimer -= dt;
  if (camp.burnTimer <= 0) {
    if (camp.heat < ISO.heatMax - 4) {
      camp.burnTimer = ISO.burnEvery / (1 + ISO.furnaceBurnPer * (lvl - 1));
      if (camp.stack.logs > 0) {
        camp.stack.logs -= 1;
        camp.heat = Math.min(ISO.heatMax, camp.heat + ISO.burnHeat + 2 * (lvl - 1));
        camp.burnFlash = 1;
      }
    } else {
      camp.burnTimer = 1;
    }
  }

  // chill builds while the furnace is out; the camp freezes when it is full
  if (camp.heat <= 0) camp.chill = Math.min(100, camp.chill + ISO.chillRate * dt);
  else camp.chill = Math.max(0, camp.chill - ISO.thawRate * dt);

  // bears arrive from the forest and test the wall
  camp.bearTimer -= dt;
  if (camp.bearTimer <= 0) {
    const bear = spawnBear(camp);
    camp.bearTimer = bear ? ISO.bearEvery + camp.rng() * ISO.bearEveryVar : 5;
  }

  assignBuilder(camp);
  const speed = ISO.walkSpeed * (camp.heat < 15 ? ISO.coldSlow : 1);
  for (const w of camp.workers) updateWorker(camp, w, dt, speed);
  for (const b of camp.bears) updateBear(camp, b, dt);
  for (let i = camp.bears.length - 1; i >= 0; i--) {
    if (camp.bears[i].done) {
      camp.bears.splice(i, 1);
      camp.bearsRepelled += 1;
      camp.events.push({ type: 'repelled' });
    }
  }

  if (camp.chill >= 100) endCamp(camp, 'cold');
  return camp;
}

function endCamp(camp, reason) {
  camp.phase = 'over';
  camp.over = reason;
  const score = camp.earned + camp.bearsRepelled * ISO.scoreBear;
  const reward = {
    wood: Math.min(4, Math.floor(camp.earned / 60)),
    food: Math.min(3, Math.floor(camp.fishDelivered / 3)),
    medicine: 0,
  };
  camp.result = {
    outcome: 'over',
    reason,
    score,
    reward,
    doubled: false,
    earned: camp.earned,
    logs: camp.logsDelivered,
    fish: camp.fishDelivered,
    wallBuilt: camp.wallBuilt,
    bears: camp.bearsRepelled,
    survived: Math.round(camp.time),
  };
  camp.events.push({ type: 'over' });
  return camp.result;
}

/** Ends a camp run on purpose (the shell calls this from "Finish camp"). */
export function finishIsoCamp(camp) {
  if (camp.phase === 'running') endCamp(camp, 'left');
  return camp.result;
}

/** Result-screen reward: one demo ad doubles the haul of supplies. */
export function doubleHaul(camp) {
  const r = camp.result;
  if (!r || r.doubled) return false;
  r.doubled = true;
  r.reward = { wood: r.reward.wood * 2, food: r.reward.food * 2, medicine: r.reward.medicine * 2 };
  return true;
}

/** Takes the queued events (for sounds and popups) and empties the queue. */
export function drainIsoEvents(camp) {
  if (!camp.events.length) return [];
  const out = camp.events;
  camp.events = [];
  return out;
}

export function resultTitle(r) {
  if (!r) return 'The camp went cold';
  if (r.reason === 'left') return 'Camp closed for now';
  return 'The camp froze';
}
