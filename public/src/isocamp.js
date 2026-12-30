// isocamp.js - rules for the 3D snow camp (the default game). Pure: no DOM, no storage,
// no network, no timers. One hero the player moves by tapping (walks, chops, fishes, feeds
// the furnace, builds and repairs wall tiles), optional helper workers hired on a ground
// pad, money on ground pads, the palisade wall, polar bears, furnace heat and ice fishing.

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
    deliver: { x: -6.0, z: 0.0 },
    chop: { x: -3.2, z: 5.2 },
    tender: { x: 2.2, z: 5.4 },
    haul: { x: -4.8, z: -4.4 },
    foreman: { x: 1.4, z: -3.8 },
  },
  padR: 1.45,
  startMoney: 20,
  startWorkers: 0,
  maxWorkers: 8,
  logValue: 6,
  fishValue: 8,
  walkSpeed: 3.1,
  chopTime: 1.9,
  fishTime: 2.4,
  dropTime: 0.25,
  buildTime: 1.6,
  repairTime: 1.0,
  heroSpeed: 3.7,
  heroChopTime: 1.5,
  heroFishTime: 2.0,
  heroBuildTime: 1.3,
  heroRepairTime: 0.8,
  heroDropTime: 0.25,
  autoDeliverCost: 25,
  autoChopCost: 35,
  tenderCost: 45,
  haulCost: 55,
  foremanCost: 95,
  autoFeedBelow: 82,
  tenderEvery: 0.8,
  foremanBoost: 1.25,
  foremanBonus: 2,
  pileMax: 6,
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
  heatDecay: 1.5,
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

export const PAD_IDS = Object.freeze(['worker', 'stack', 'furnace', 'fishing', 'wall', 'deliver', 'chop', 'tender', 'haul', 'foreman']);
export const PAD_INFO = Object.freeze({
  worker: { icon: '🧑', name: 'Hire helper' },
  stack: { icon: '🪵', name: 'Bigger log stack' },
  furnace: { icon: '🔥', name: 'Upgrade furnace' },
  fishing: { icon: '🐟', name: 'Auto fish' },
  wall: { icon: '🧱', name: 'Build wall tile' },
  deliver: { icon: '🎒', name: 'Auto-deliver' },
  chop: { icon: '🪓', name: 'Auto-chop' },
  tender: { icon: '♨️', name: 'Furnace tender' },
  haul: { icon: '🛷', name: 'Auto-haul' },
  foreman: { icon: '🎩', name: 'Foreman' },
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
/** Trees near the wall that the helpers use. */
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
    deliver: false,
    chop: false,
    tender: false,
    haul: false,
    foreman: false,
    pile: { logs: 0, x: 0, z: 0 },
    autoT: 0,
    tenderT: 0,
    workers: [],
    hired: 0,
    nextWorkerId: 1,
    hero: { x: 1.0, z: 2.8, facing: Math.PI, state: 'idle', path: [], action: null, t: 0, carry: null, tree: null, bob: 0 },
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

function addWorker(camp, job = 'wood') {
  if (camp.workers.length >= ISO.maxWorkers) return null;
  const w = { id: camp.nextWorkerId++, x: -1.2 + (camp.workers.length % 3), z: 1.2, facing: 0, job, state: 'seek', t: 0, tx: 0, tz: 0, tree: null, carry: null, task: null, bob: 0 };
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
      return camp.workers.length >= ISO.maxWorkers ? null : ISO.workerCost + camp.hired * ISO.workerStep;
    case 'stack':
      return camp.stackLevel >= ISO.stackMaxLevel ? null : ISO.stackCost + (camp.stackLevel - 1) * ISO.stackStep;
    case 'furnace':
      return camp.furnaceLevel >= ISO.furnaceMaxLevel ? null : ISO.furnaceCost + (camp.furnaceLevel - 1) * ISO.furnaceStep;
    case 'fishing':
      return camp.fishing ? null : ISO.fishingCost;
    case 'wall':
      return nextWallIndex(camp) == null ? null : ISO.wallCost;
    case 'deliver':
      return camp.deliver ? null : ISO.autoDeliverCost;
    case 'chop':
      return camp.chop ? null : ISO.autoChopCost;
    case 'tender':
      return camp.tender ? null : ISO.tenderCost;
    case 'haul':
      return camp.haul ? null : ISO.haulCost;
    case 'foreman':
      return camp.foreman ? null : ISO.foremanCost;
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
      camp.hired += 1;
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
      } else if (!camp.workers.some((o) => o.job === 'fish')) {
        // the first fishing helper comes with the pad when no helper is hired yet
        if (!addWorker(camp, 'fish') && camp.workers[0]) camp.workers[0].job = 'fish';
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
    case 'deliver':
      camp.deliver = true;
      break;
    case 'chop':
      camp.chop = true;
      camp.autoT = 0;
      break;
    case 'tender':
      camp.tender = true;
      camp.tenderT = 0;
      break;
    case 'haul':
      camp.haul = true;
      addWorker(camp, 'haul');
      break;
    case 'foreman':
      camp.foreman = true;
      addWorker(camp, 'foreman');
      break;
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

// ---------------------------------------------------------------- walking and pathfinding

const NAV = Object.freeze({ min: -23.25, max: 23.25, cell: 0.75 });
const NAV_N = Math.round((NAV.max - NAV.min) / NAV.cell); // 62 cells across
const NC = NAV_N * NAV_N;
const TREE_BLOCK = TREES.map((t) => ({ x: t.x, z: t.z, r: 0.68 + 0.5 * t.s }));

const cn = (x) => Math.max(0, Math.min(NAV_N - 1, Math.floor((x - NAV.min) / NAV.cell)));
const cw = (i) => NAV.min + (i + 0.5) * NAV.cell;
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function tileAtAngle(camp, x, z) {
  let rel = Math.atan2(z, x) - Math.PI / 2;
  rel = ((rel % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return camp.tiles[Math.round((rel / (2 * Math.PI)) * ISO.wallCount) % ISO.wallCount];
}

/** True when a point cannot be walked on: the river, a tree trunk, the furnace, the log stack or a built wall tile. */
export function isBlocked(camp, x, z) {
  if (x > ISO.bankX + 0.2 || x > NAV.max - 0.4 || x < NAV.min + 0.4 || z > NAV.max - 0.4 || z < NAV.min + 0.4) return true;
  for (const t of TREE_BLOCK) {
    const dx = t.x - x;
    const dz = t.z - z;
    if (dx * dx + dz * dz < t.r * t.r) return true;
  }
  const fx = x - ISO.furnacePos.x;
  const fz = z - ISO.furnacePos.z;
  if (fx * fx + fz * fz < 4.0) return true;
  const sx = x - ISO.stackPos.x;
  const sz = z - ISO.stackPos.z;
  if (sx * sx + sz * sz < 1.35) return true;
  const r = Math.hypot(x, z);
  if (Math.abs(r - ISO.wallRadius) < 0.8) {
    const tile = tileAtAngle(camp, x, z);
    if (tile && tile.built) return true; // gaps where a tile is missing can be walked through
  }
  return false;
}

const navStamp = new Int32Array(NC);
const navCame = new Int32Array(NC);
const navG = new Float32Array(NC);
let navGen = 0;

function nearestFree(camp, ix, iz) {
  if (!isBlocked(camp, cw(ix), cw(iz))) return { ix, iz };
  for (let rad = 1; rad <= 8; rad++) {
    let best = null;
    let bd = 1e9;
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== rad) continue;
        const x = ix + dx;
        const z = iz + dz;
        if (x < 0 || z < 0 || x >= NAV_N || z >= NAV_N) continue;
        if (isBlocked(camp, cw(x), cw(z))) continue;
        const d = dx * dx + dz * dz;
        if (d < bd) {
          bd = d;
          best = { ix: x, iz: z };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/** A* route on a coarse grid. Returns { ok, points } from the walker to the target. */
export function findPath(camp, fromX, fromZ, toX, toZ) {
  const s = nearestFree(camp, cn(fromX), cn(fromZ));
  const g = nearestFree(camp, cn(toX), cn(toZ));
  if (!s || !g) return { ok: false, points: [] };
  navGen += 1;
  const gen = navGen;
  const heap = [];
  const pushH = (f, i) => {
    heap.push([f, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      const tmp = heap[p];
      heap[p] = heap[k];
      heap[k] = tmp;
      k = p;
    }
  };
  const popH = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        const tmp = heap[m];
        heap[m] = heap[k];
        heap[k] = tmp;
        k = m;
      }
    }
    return top;
  };
  const hcost = (ix, iz) => {
    const dx = Math.abs(ix - g.ix);
    const dz = Math.abs(iz - g.iz);
    return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
  };
  const start = s.iz * NAV_N + s.ix;
  const goal = g.iz * NAV_N + g.ix;
  navStamp[start] = gen;
  navCame[start] = -1;
  navG[start] = 0;
  pushH(hcost(s.ix, s.iz), start);
  let found = false;
  while (heap.length) {
    const cur = popH()[1];
    if (cur === goal) {
      found = true;
      break;
    }
    const cx = cur % NAV_N;
    const cz = (cur / NAV_N) | 0;
    const cg = navG[cur];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= NAV_N || nz >= NAV_N) continue;
        const wx = cw(nx);
        const wz = cw(nz);
        if (isBlocked(camp, wx, wz)) continue;
        if (dx && dz && (isBlocked(camp, wx, cw(cz)) || isBlocked(camp, cw(cx), wz))) continue; // no corner cutting
        const ni = nz * NAV_N + nx;
        const ng = cg + (dx && dz ? Math.SQRT2 : 1);
        if (navStamp[ni] !== gen || ng < navG[ni]) {
          navStamp[ni] = gen;
          navG[ni] = ng;
          navCame[ni] = cur;
          pushH(ng + hcost(nx, nz), ni);
        }
      }
    }
  }
  if (!found) return { ok: false, points: [] };
  const cells = [];
  for (let c = goal; c !== -1; c = navCame[c]) cells.push(c);
  cells.reverse();
  const pts = cells.map((c) => ({ x: cw(c % NAV_N), z: cw((c / NAV_N) | 0) }));
  const clearLine = (ax, az, bx, bz) => {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(d / 0.3));
    for (let k = 1; k < n; k++) if (isBlocked(camp, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
    return true;
  };
  // straighten the grid route: from each point jump to the furthest point still in sight
  const out = [];
  let i = Math.hypot(pts[0].x - fromX, pts[0].z - fromZ) < NAV.cell ? 1 : 0;
  let cx = fromX;
  let cz = fromZ;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !clearLine(cx, cz, pts[j].x, pts[j].z)) j -= 1;
    out.push(pts[j]);
    cx = pts[j].x;
    cz = pts[j].z;
    i = j + 1;
  }
  // finish at the exact requested point when it can be stood on
  const tx = clampN(toX, NAV.min + 0.5, ISO.bankX - 0.05);
  const tz = clampN(toZ, NAV.min + 0.5, NAV.max - 0.5);
  if (!isBlocked(camp, tx, tz)) {
    if (!out.length) {
      if (Math.hypot(tx - fromX, tz - fromZ) > 0.2) out.push({ x: tx, z: tz });
    } else if (clearLine(cx, cz, tx, tz)) {
      const last = out[out.length - 1];
      if (Math.hypot(last.x - tx, last.z - tz) < 1.6) out[out.length - 1] = { x: tx, z: tz };
      else out.push({ x: tx, z: tz });
    }
  }
  return { ok: true, points: out };
}

// ---------------------------------------------------------------- hero (the main character)

function tileStand(tile) {
  const r = ISO.wallRadius - 1.35;
  return { x: Math.cos(tile.angle) * r, z: Math.sin(tile.angle) * r };
}
function heroTreeSpot(t) {
  const d = Math.hypot(t.x, t.z) || 1;
  const r = 0.68 + 0.5 * t.s + 0.6;
  return { x: t.x - (t.x / d) * r, z: t.z - (t.z / d) * r };
}
function heroStackStand() {
  return { x: ISO.stackPos.x + 1.9, z: ISO.stackPos.z + 1.7 };
}
function heroRackStand() {
  return { x: ISO.rackPos.x + 1.9, z: ISO.rackPos.z + 1.7 };
}

const HERO_ACTIONS = new Set(['move', 'chop', 'stack', 'fish', 'furnace', 'tile']);

/**
 * Player command for the hero. Types: move {x, z}, chop {tree}, stack, fish {z},
 * furnace, tile {index}. Sets the walk route. Returns { ok, reason? }.
 */
export function commandHero(camp, cmd, quiet = false) {
  if (camp.phase !== 'running') return { ok: false, reason: 'over' };
  const h = camp.hero;
  if (!cmd || !HERO_ACTIONS.has(cmd.type)) return { ok: false, reason: 'bad' };
  let dest;
  let action;
  if (cmd.type === 'move') {
    dest = { x: cmd.x, z: cmd.z };
    action = { type: 'move' };
  } else if (cmd.type === 'chop') {
    const t = TREES[cmd.tree];
    if (!t) return { ok: false, reason: 'tree' };
    dest = heroTreeSpot(t);
    action = { type: 'chop', tree: t.i };
  } else if (cmd.type === 'stack') {
    dest = h.carry === 'fish' ? heroRackStand() : heroStackStand();
    action = { type: 'stack' };
  } else if (cmd.type === 'fish') {
    dest = { x: ISO.bankX - 0.05, z: clampN(cmd.z == null ? h.z : cmd.z, ISO.bankZ - 2.4, ISO.bankZ + 2.4) };
    action = { type: 'fish' };
  } else if (cmd.type === 'furnace') {
    dest = { x: ISO.furnacePos.x + 2.15, z: ISO.furnacePos.z + 0.6 };
    action = { type: 'furnace' };
  } else {
    const tile = camp.tiles[cmd.index];
    if (!tile) return { ok: false, reason: 'tile' };
    dest = tileStand(tile);
    action = { type: 'tile', index: tile.i };
  }
  const path = findPath(camp, h.x, h.z, dest.x, dest.z);
  if (!path.ok || !path.points.length) return { ok: false, reason: 'path' };
  h.path = path.points;
  h.action = action;
  h.state = 'walk';
  h.t = 0;
  if (!quiet) camp.events.push({ type: 'order', to: cmd.type });
  return { ok: true };
}

/** With auto-deliver: the hero walks the carried log or fish to the stack or rack by itself. */
function heroAutoDeliver(camp) {
  const h = camp.hero;
  if (!camp.deliver || !h.carry) return false;
  const dest = h.carry === 'fish' ? heroRackStand() : heroStackStand();
  const p = findPath(camp, h.x, h.z, dest.x, dest.z);
  if (!p.ok || !p.points.length) return false;
  h.path = p.points;
  h.action = { type: 'stack' };
  h.state = 'walk';
  h.t = 0;
  return true;
}

/** With auto-chop: an idle hero with empty hands walks to the nearest reachable tree and chops it. */
function autoChop(camp, dt) {
  if (!camp.chop) return;
  const h = camp.hero;
  if (h.state !== 'idle' || h.carry || h.action) return;
  if (camp.haul && camp.pile.logs >= ISO.pileMax) return; // the ground pile is full: wait for the haul helper
  camp.autoT -= dt;
  if (camp.autoT > 0) return;
  const sorted = WORK_TREES.slice().sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z));
  for (const t of sorted) {
    if (commandHero(camp, { type: 'chop', tree: t.i }, true).ok) return;
  }
  camp.autoT = 0.5;
}

function heroArrive(camp) {
  const h = camp.hero;
  const a = h.action;
  if (!a || a.type === 'move') {
    h.action = null;
    h.state = 'idle';
    return;
  }
  if (a.type === 'chop') {
    h.state = 'chop';
    h.t = ISO.heroChopTime;
    camp.events.push({ type: 'chop', x: h.x, z: h.z });
    return;
  }
  if (a.type === 'stack') {
    if (!h.carry) {
      h.action = null;
      h.state = 'idle';
      return;
    }
    h.state = 'drop';
    h.t = ISO.heroDropTime;
    return;
  }
  if (a.type === 'fish') {
    h.state = 'fish';
    h.t = ISO.heroFishTime;
    camp.events.push({ type: 'cast', x: h.x, z: h.z });
    return;
  }
  if (a.type === 'furnace') {
    h.action = null;
    h.state = 'idle';
    const lvl = camp.furnaceLevel;
    if (camp.stack.logs > 0) {
      camp.stack.logs -= 1;
      camp.heat = Math.min(ISO.heatMax, camp.heat + ISO.burnHeat + 2 * (lvl - 1));
      camp.burnFlash = 1;
      camp.events.push({ type: 'feed', x: ISO.furnacePos.x, z: ISO.furnacePos.z });
    } else {
      camp.events.push({ type: 'empty', x: ISO.furnacePos.x, z: ISO.furnacePos.z });
    }
    return;
  }
  // tile: build a free tile or a broken one, repair a damaged built tile
  const tile = camp.tiles[a.index];
  h.action = null;
  h.state = 'idle';
  if (!tile) return;
  if (!tile.built) {
    if (!tile.order) {
      if (camp.money < ISO.wallCost) {
        camp.events.push({ type: 'poor' });
        return;
      }
      camp.money -= ISO.wallCost;
      tile.order = true;
      camp.wallOrder = tile.i;
      camp.events.push({ type: 'pad', id: 'wall', cost: ISO.wallCost });
    }
    a.countsNew = !tile.broken;
    h.action = a;
    h.state = 'build';
    h.t = ISO.heroBuildTime;
    camp.events.push({ type: 'work', x: tile.x, z: tile.z });
    return;
  }
  if (tile.hp < ISO.tileHp) {
    h.action = a;
    h.state = 'repair';
    h.t = ISO.heroRepairTime;
    camp.events.push({ type: 'work', x: tile.x, z: tile.z });
  }
}

function heroFinish(camp) {
  const h = camp.hero;
  const a = h.action;
  const st = h.state;
  h.t = 0;
  if (st === 'chop') {
    camp.events.push({ type: 'chopDone', x: h.x, z: h.z });
    h.state = 'idle';
    h.action = null;
    if (camp.chop && camp.haul) {
      // the auto-chop hero drops the log on a pile at the tree; the haul helper carries it in
      const p = camp.pile;
      if (p.logs < ISO.pileMax) {
        p.logs += 1;
        p.x = h.x;
        p.z = h.z;
      }
      h.carry = null;
      camp.autoT = 0.2;
      return;
    }
    h.carry = 'log';
    heroAutoDeliver(camp);
    return;
  }
  if (st === 'drop') {
    const what = h.carry;
    h.carry = null;
    h.action = null;
    h.state = 'idle';
    if (what === 'log') addLog(camp);
    else if (what === 'fish') addFish(camp);
    else camp.events.push({ type: 'empty' });
    return;
  }
  if (st === 'fish') {
    h.carry = 'fish';
    h.action = null;
    h.state = 'idle';
    camp.events.push({ type: 'catch', x: h.x, z: h.z });
    heroAutoDeliver(camp);
    return;
  }
  if (st === 'build' || st === 'repair') {
    const tile = a && camp.tiles[a.index];
    h.action = null;
    h.state = 'idle';
    if (!tile) return;
    if (st === 'repair') {
      tile.hp = Math.min(ISO.tileHp, tile.hp + 1);
      camp.events.push({ type: 'repair', x: tile.x, z: tile.z });
      if (tile.hp < ISO.tileHp && tile.built) {
        // keep working on the same tile until it is whole again
        h.action = a;
        h.state = 'repair';
        h.t = ISO.heroRepairTime;
      }
    } else {
      tile.built = true;
      tile.broken = false;
      tile.order = false;
      tile.hp = ISO.tileHp;
      if (a.countsNew) camp.wallBuilt += 1;
      if (camp.wallOrder === tile.i) camp.wallOrder = null;
      camp.events.push({ type: 'wall', x: tile.x, z: tile.z });
    }
  }
}

function updateHero(camp, dt, speed) {
  const h = camp.hero;
  h.bob += dt;
  if (h.state === 'idle') return;
  if (h.state === 'walk') {
    let move = speed * dt;
    while (move > 0 && h.path.length) {
      const p = h.path[0];
      const dx = p.x - h.x;
      const dz = p.z - h.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) {
        h.path.shift();
        continue;
      }
      h.facing = Math.atan2(dx, dz);
      const s = Math.min(d, move);
      h.x += (dx / d) * s;
      h.z += (dz / d) * s;
      move -= s;
      if (s >= d - 1e-6) h.path.shift();
    }
    if (!h.path.length) heroArrive(camp);
    return;
  }
  h.t -= dt;
  if (h.t > 0) return;
  heroFinish(camp);
}

// ---------------------------------------------------------------- helpers and delivery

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

function addLog(camp) {
  const pay = ISO.logValue + (camp.foreman ? ISO.foremanBonus : 0);
  camp.stack.logs = Math.min(stackCap(camp), camp.stack.logs + 1);
  camp.logsDelivered += 1;
  camp.money += pay;
  camp.earned += pay;
  camp.events.push({ type: 'log', x: ISO.stackPos.x, z: ISO.stackPos.z });
}

function deliverLog(camp, w) {
  w.carry = null;
  w.tree = null;
  w.state = 'seek';
  addLog(camp);
}

function addFish(camp) {
  const pay = ISO.fishValue + (camp.foreman ? ISO.foremanBonus : 0);
  camp.rack.fish = Math.min(rackCap(camp), camp.rack.fish + 1);
  camp.fishDelivered += 1;
  camp.food += 1;
  camp.money += pay;
  camp.earned += pay;
  camp.fishHeatCount += 1;
  if (camp.fishHeatCount >= ISO.fishPerHeat) {
    camp.fishHeatCount = 0;
    camp.heat = Math.min(ISO.heatMax, camp.heat + ISO.fishHeat);
    camp.events.push({ type: 'stew', x: ISO.furnacePos.x, z: ISO.furnacePos.z });
  }
  camp.events.push({ type: 'fish', x: ISO.rackPos.x, z: ISO.rackPos.z });
}

function deliverFish(camp, w) {
  w.carry = null;
  w.state = 'seek';
  addFish(camp);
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
    if (w.job === 'haul') continue;
    if (w.carry || (w.job !== 'wood' && w.job !== 'foreman')) continue;
    if (w.job === 'wood' && w.state !== 'seek' && w.state !== 'toTree') continue;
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

function updateWorker(camp, w, dt, speed) {
  w.bob += dt;
  if (w.job === 'haul' && !w.task) {
    // the haul helper carries logs that the auto-chop hero leaves at the trees
    const p = camp.pile;
    if (w.state === 'seek') {
      if (p.logs > 0) {
        const ox = (w.id % 2 ? 0.4 : -0.4);
        setGo(w, 'toPile', p.x + ox, p.z + ox);
      } else {
        const s = stackStand(w);
        setGo(w, 'wait', s.x + 0.6 * (w.id % 3), s.z + 0.9);
      }
      return;
    }
    if (w.state === 'wait') {
      moveTo(w, dt, speed);
      if (p.logs > 0) w.state = 'seek';
      return;
    }
    if (w.state === 'toPile') {
      if (moveTo(w, dt, speed)) {
        if (p.logs > 0) {
          p.logs -= 1;
          w.carry = 'log';
          w.facing = 0;
          const s = stackStand(w);
          setGo(w, 'toStack', s.x, s.z);
        } else {
          w.state = 'seek';
        }
      }
      return;
    }
    if (w.state === 'toStack') {
      if (moveTo(w, dt, speed)) {
        w.state = 'drop';
        w.t = ISO.dropTime;
      }
      return;
    }
    if (w.state === 'drop') {
      w.t -= dt;
      if (w.t <= 0) {
        w.carry = null;
        w.state = 'seek';
        addLog(camp);
      }
      return;
    }
    w.state = 'seek';
    return;
  }
  if (w.job === 'foreman' && !w.task) {
    // the foreman stays near the furnace until a wall tile needs him
    const hx = ISO.furnacePos.x - 2.3;
    const hz = ISO.furnacePos.z + 1.9;
    if (Math.hypot(hx - w.x, hz - w.z) > 0.15) {
      w.tx = hx;
      w.tz = hz;
      moveTo(w, dt, speed * 0.8);
    }
    return;
  }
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

  // furnace tender: keeps the fire topped up from the stack, so the heat holds on its own
  if (camp.tender) {
    camp.tenderT -= dt;
    if (camp.tenderT <= 0) {
      camp.tenderT = ISO.tenderEvery;
      if (camp.heat < ISO.autoFeedBelow && camp.stack.logs > 0) {
        camp.stack.logs -= 1;
        camp.heat = Math.min(ISO.heatMax, camp.heat + ISO.burnHeat + 2 * (lvl - 1));
        camp.burnFlash = 1;
        camp.events.push({ type: 'feed', x: ISO.furnacePos.x, z: ISO.furnacePos.z });
      }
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
  const cold = camp.heat < 15 ? ISO.coldSlow : 1;
  const speed = ISO.walkSpeed * cold * (camp.foreman ? ISO.foremanBoost : 1);
  for (const w of camp.workers) updateWorker(camp, w, dt, speed);
  updateHero(camp, dt, ISO.heroSpeed * cold);
  autoChop(camp, dt);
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
